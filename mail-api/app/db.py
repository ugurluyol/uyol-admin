import secrets
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Dict, List, Optional, Tuple

import bcrypt
import psycopg2
from psycopg2.extras import RealDictCursor

from .config import (
    DB_HOST,
    DB_NAME,
    DB_PASSWORD,
    DB_PORT,
    DB_USER,
    DEFAULT_ACCOUNT_PROFILES,
    DEFAULT_SUPER_ADMIN_EMAILS,
    MAIL_DOMAIN,
)
from .dms import list_dms_accounts, normalize_email


def make_bcrypt_hash(password: str) -> str:
    """Generate a $2a$10$ BCrypt hash compatible with Java Spring Security BCryptPasswordEncoder."""
    salt = bcrypt.gensalt(rounds=10, prefix=b"2a")
    return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")


@contextmanager
def get_conn():
    conn = psycopg2.connect(
        host=DB_HOST,
        port=DB_PORT,
        dbname=DB_NAME,
        user=DB_USER,
        password=DB_PASSWORD,
        connect_timeout=10,
    )
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def _get_role_ids(cur) -> Dict[str, int]:
    cur.execute("SELECT id, name FROM roles WHERE name IN ('ADMIN', 'SUPER_ADMIN')")
    return {row["name"]: row["id"] for row in cur.fetchall()}


def _set_user_admin_roles(cur, user_id: int, role: str) -> None:
    role_ids = _get_role_ids(cur)
    admin_id = role_ids.get("ADMIN")
    super_admin_id = role_ids.get("SUPER_ADMIN")
    if not admin_id or not super_admin_id:
        raise RuntimeError("ADMIN və ya SUPER_ADMIN rolu verilənlər bazasında tapılmadı")

    # Clear existing ADMIN / SUPER_ADMIN roles for this user
    cur.execute(
        "DELETE FROM users_roles WHERE user_id = %s AND role_id IN (%s, %s)",
        (user_id, admin_id, super_admin_id),
    )

    # Always grant ADMIN, and also SUPER_ADMIN if requested (matches existing superadmins in uyol_db)
    cur.execute(
        "INSERT INTO users_roles (user_id, role_id) VALUES (%s, %s) ON CONFLICT DO NOTHING",
        (user_id, admin_id),
    )
    if role == "SUPER_ADMIN":
        cur.execute(
            "INSERT INTO users_roles (user_id, role_id) VALUES (%s, %s) ON CONFLICT DO NOTHING",
            (user_id, super_admin_id),
        )


def _default_profile_for_email(email: str) -> Tuple[str, str, str]:
    email_norm = normalize_email(email)
    if email_norm in DEFAULT_ACCOUNT_PROFILES:
        return DEFAULT_ACCOUNT_PROFILES[email_norm]
    local = email_norm.split("@", 1)[0]
    pretty = local.replace(".", " ").replace("_", " ").replace("-", " ").title()
    parts = pretty.split(" ", 1)
    first = parts[0] if parts else "UYOL"
    last = parts[1] if len(parts) > 1 else "Admin"
    role = "SUPER_ADMIN" if email_norm in DEFAULT_SUPER_ADMIN_EMAILS else "ADMIN"
    return (first, last, role)


def bootstrap_initial_accounts() -> None:
    """
    Ensure every existing @uyol.app account in postfix-accounts.cf has a corresponding
    admin/superadmin user row in uyol_db with the required roles.
    Does not overwrite passwords or profiles of already-created accounts.
    """
    dms_emails = list_dms_accounts()
    if not dms_emails:
        return

    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            for email in dms_emails:
                email_norm = normalize_email(email)
                if not email_norm.endswith(f"@{MAIL_DOMAIN}"):
                    continue
                first_name, last_name, default_role = _default_profile_for_email(email_norm)

                cur.execute(
                    """
                    SELECT id, is_active FROM users
                    WHERE lower(email) = %s AND deleted = false
                    ORDER BY id ASC LIMIT 1
                    """,
                    (email_norm,),
                )
                existing = cur.fetchone()
                if existing:
                    user_id = existing["id"]
                    # Ensure required default roles exist if user has no admin roles yet
                    cur.execute(
                        """
                        SELECT r.name FROM users_roles ur
                        JOIN roles r ON r.id = ur.role_id
                        WHERE ur.user_id = %s
                        """,
                        (user_id,),
                    )
                    current_roles = {r["name"] for r in cur.fetchall()}
                    if not ({"ADMIN", "SUPER_ADMIN"} & current_roles):
                        _set_user_admin_roles(cur, user_id, default_role)
                else:
                    now = datetime.now(timezone.utc).replace(tzinfo=None)
                    # Random initial bcrypt password; will be synced automatically on first login
                    placeholder_pw = make_bcrypt_hash(secrets.token_urlsafe(24))
                    cur.execute(
                        """
                        INSERT INTO users (
                            uid, email, password, first_name, last_name,
                            is_driver, is_account_non_expired, is_account_non_locked,
                            is_credentials_non_expired, deleted, is_active,
                            created_at, updated_at, language, app_source, has_reviewed_app
                        ) VALUES (
                            %s, %s, %s, %s, %s,
                            false, true, true,
                            true, false, true,
                            %s, %s, 'AZ', 'USER', false
                        ) RETURNING id
                        """,
                        (
                            str(uuid.uuid4()),
                            email_norm,
                            placeholder_pw,
                            first_name,
                            last_name,
                            now,
                            now,
                        ),
                    )
                    user_id = cur.fetchone()["id"]
                    _set_user_admin_roles(cur, user_id, default_role)


def sync_user_on_login(email: str, plaintext_password: str) -> Dict:
    """
    Called AFTER postfix-accounts.cf password verification succeeds.
    Ensures the user exists in uyol_db, is active (raises PermissionError if explicitly deactivated),
    has proper admin role, and has their BCrypt password synced so Spring Boot login succeeds.
    """
    email_norm = normalize_email(email)
    pw_hash = make_bcrypt_hash(plaintext_password)
    now = datetime.now(timezone.utc).replace(tzinfo=None)

    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                """
                SELECT id, uid, email, first_name, last_name, is_active, is_account_non_locked
                FROM users
                WHERE lower(email) = %s AND deleted = false
                ORDER BY id ASC LIMIT 1
                """,
                (email_norm,),
            )
            row = cur.fetchone()
            if row:
                if row["is_active"] is False or row["is_account_non_locked"] is False:
                    raise PermissionError("Bu admin hesabı deaktiv edilib")
                user_id = row["id"]
                cur.execute(
                    "UPDATE users SET password = %s, updated_at = %s WHERE id = %s",
                    (pw_hash, now, user_id),
                )
                cur.execute(
                    """
                    SELECT r.name FROM users_roles ur
                    JOIN roles r ON r.id = ur.role_id
                    WHERE ur.user_id = %s
                    """,
                    (user_id,),
                )
                roles = [r["name"] for r in cur.fetchall()]
                if not ({"ADMIN", "SUPER_ADMIN"} & set(roles)):
                    _, _, default_role = _default_profile_for_email(email_norm)
                    _set_user_admin_roles(cur, user_id, default_role)
                    roles = ["ADMIN", "SUPER_ADMIN"] if default_role == "SUPER_ADMIN" else ["ADMIN"]
                return {"id": user_id, "uid": str(row["uid"]), "email": email_norm, "roles": roles}
            else:
                first_name, last_name, default_role = _default_profile_for_email(email_norm)
                uid = str(uuid.uuid4())
                cur.execute(
                    """
                    INSERT INTO users (
                        uid, email, password, first_name, last_name,
                        is_driver, is_account_non_expired, is_account_non_locked,
                        is_credentials_non_expired, deleted, is_active,
                        created_at, updated_at, language, app_source, has_reviewed_app
                    ) VALUES (
                        %s, %s, %s, %s, %s,
                        false, true, true,
                        true, false, true,
                        %s, %s, 'AZ', 'USER', false
                    ) RETURNING id
                    """,
                    (uid, email_norm, pw_hash, first_name, last_name, now, now),
                )
                user_id = cur.fetchone()["id"]
                _set_user_admin_roles(cur, user_id, default_role)
                roles = ["ADMIN", "SUPER_ADMIN"] if default_role == "SUPER_ADMIN" else ["ADMIN"]
                return {"id": user_id, "uid": uid, "email": email_norm, "roles": roles}


def sync_user_from_accounts(
    email: str,
    plaintext_password: str,
    first_name: str = "",
    last_name: str = "",
    role: str = "ADMIN",
    avatar_url: Optional[str] = None,
) -> Dict:
    """
    Mirrors an accounts.uyol.app-verified admin user into uyol_db so Spring Boot APIs
    (bookings, drivers, support WebSocket) remain bridged seamlessly.
    """
    email_norm = normalize_email(email)
    if not email_norm:
        raise ValueError("E-poçt ünvanı boşdur")
    pw_hash = make_bcrypt_hash(plaintext_password)
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    safe_role = "SUPER_ADMIN" if role == "SUPER_ADMIN" else "ADMIN"

    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                """
                SELECT id, uid, first_name, last_name
                FROM users
                WHERE lower(email) = %s AND deleted = false
                ORDER BY id ASC LIMIT 1
                """,
                (email_norm,),
            )
            row = cur.fetchone()
            if row:
                user_id = row["id"]
                uid = str(row["uid"])
                cur.execute(
                    """
                    UPDATE users
                    SET password = %s,
                        first_name = COALESCE(NULLIF(%s, ''), first_name),
                        last_name = COALESCE(NULLIF(%s, ''), last_name),
                        is_active = true,
                        is_account_non_locked = true,
                        updated_at = %s
                    WHERE id = %s
                    """,
                    (pw_hash, first_name.strip(), last_name.strip(), now, user_id),
                )
            else:
                uid = str(uuid.uuid4())
                fn = first_name.strip() or email_norm.split("@", 1)[0]
                ln = last_name.strip() or ""
                cur.execute(
                    """
                    INSERT INTO users (
                        uid, email, password, first_name, last_name,
                        is_driver, is_account_non_expired, is_account_non_locked,
                        is_credentials_non_expired, deleted, is_active,
                        created_at, updated_at, language, app_source, has_reviewed_app
                    ) VALUES (
                        %s, %s, %s, %s, %s,
                        false, true, true,
                        true, false, true,
                        %s, %s, 'AZ', 'USER', false
                    ) RETURNING id
                    """,
                    (uid, email_norm, pw_hash, fn, ln, now, now),
                )
                user_id = cur.fetchone()["id"]

            _set_user_admin_roles(cur, user_id, safe_role)
            if avatar_url:
                cur.execute(
                    "UPDATE user_details SET profile_picture_url = %s WHERE user_id = %s",
                    (avatar_url, user_id),
                )
            roles = ["ADMIN", "SUPER_ADMIN"] if safe_role == "SUPER_ADMIN" else ["ADMIN"]
            return {"id": user_id, "uid": uid, "email": email_norm, "roles": roles}


def get_mail_users_meta(emails: List[str]) -> Dict[str, Dict]:
    if not emails:
        return {}
    lowered = [normalize_email(e) for e in emails]
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                """
                SELECT
                    u.id, u.uid, lower(u.email) AS email,
                    u.first_name, u.last_name, u.is_active,
                    u.is_account_non_locked, u.created_at,
                    ud.profile_picture_url,
                    COALESCE(array_agg(r.name) FILTER (WHERE r.name IS NOT NULL), '{}') AS roles
                FROM users u
                LEFT JOIN users_roles ur ON u.id = ur.user_id
                LEFT JOIN roles r ON r.id = ur.role_id
                LEFT JOIN user_details ud ON ud.user_id = u.id
                WHERE lower(u.email) = ANY(%s) AND u.deleted = false
                GROUP BY u.id, ud.profile_picture_url
                """,
                (lowered,),
            )
            result = {}
            for row in cur.fetchall():
                roles = list(row["roles"] or [])
                if "SUPER_ADMIN" in roles:
                    admin_role = "SUPER_ADMIN"
                elif "ADMIN" in roles:
                    admin_role = "ADMIN"
                else:
                    admin_role = "NONE"
                first = (row["first_name"] or "").strip()
                last = (row["last_name"] or "").strip()
                full_name = f"{first} {last}".strip() or row["email"]
                result[row["email"]] = {
                    "uid": str(row["uid"]),
                    "firstName": first,
                    "lastName": last,
                    "fullName": full_name,
                    "roles": roles,
                    "adminRole": admin_role,
                    "isActive": bool(row["is_active"]) and bool(row["is_account_non_locked"]),
                    "hasAdminAccount": True,
                    "profilePictureUrl": row["profile_picture_url"],
                    "createdAt": row["created_at"].isoformat() if row["created_at"] else None,
                }
            return result


def create_or_update_admin_user(
    email: str, password: str, first_name: Optional[str], last_name: Optional[str], role: str
) -> Dict:
    email_norm = normalize_email(email)
    pw_hash = make_bcrypt_hash(password)
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    fn = (first_name or "").strip()
    ln = (last_name or "").strip()

    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                "SELECT id, uid FROM users WHERE lower(email) = %s AND deleted = false LIMIT 1",
                (email_norm,),
            )
            existing = cur.fetchone()
            if existing:
                user_id = existing["id"]
                uid = str(existing["uid"])
                cur.execute(
                    """
                    UPDATE users
                    SET password = %s, first_name = %s, last_name = %s,
                        is_active = true, is_account_non_locked = true, updated_at = %s
                    WHERE id = %s
                    """,
                    (pw_hash, fn, ln, now, user_id),
                )
            else:
                uid = str(uuid.uuid4())
                cur.execute(
                    """
                    INSERT INTO users (
                        uid, email, password, first_name, last_name,
                        is_driver, is_account_non_expired, is_account_non_locked,
                        is_credentials_non_expired, deleted, is_active,
                        created_at, updated_at, language, app_source, has_reviewed_app
                    ) VALUES (
                        %s, %s, %s, %s, %s,
                        false, true, true,
                        true, false, true,
                        %s, %s, 'AZ', 'USER', false
                    ) RETURNING id
                    """,
                    (uid, email_norm, pw_hash, fn, ln, now, now),
                )
                user_id = cur.fetchone()["id"]
            _set_user_admin_roles(cur, user_id, role)
            return {"id": user_id, "uid": uid, "email": email_norm, "role": role}


def update_admin_role(email: str, role: str) -> None:
    email_norm = normalize_email(email)
    if role not in ("ADMIN", "SUPER_ADMIN"):
        raise ValueError("Rol yalnız ADMIN və ya SUPER_ADMIN ola bilər")
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                "SELECT id FROM users WHERE lower(email) = %s AND deleted = false LIMIT 1",
                (email_norm,),
            )
            row = cur.fetchone()
            if not row:
                first, last, _ = _default_profile_for_email(email_norm)
                now = datetime.now(timezone.utc).replace(tzinfo=None)
                cur.execute(
                    """
                    INSERT INTO users (
                        uid, email, password, first_name, last_name,
                        is_driver, is_account_non_expired, is_account_non_locked,
                        is_credentials_non_expired, deleted, is_active,
                        created_at, updated_at, language, app_source, has_reviewed_app
                    ) VALUES (
                        %s, %s, %s, %s, %s,
                        false, true, true,
                        true, false, true,
                        %s, %s, 'AZ', 'USER', false
                    ) RETURNING id
                    """,
                    (
                        str(uuid.uuid4()),
                        email_norm,
                        make_bcrypt_hash(secrets.token_urlsafe(24)),
                        first,
                        last,
                        now,
                        now,
                    ),
                )
                user_id = cur.fetchone()["id"]
            else:
                user_id = row["id"]
            _set_user_admin_roles(cur, user_id, role)


def update_admin_profile(
    email: str,
    first_name: Optional[str] = None,
    last_name: Optional[str] = None,
    is_active: Optional[bool] = None,
    role: Optional[str] = None,
) -> None:
    email_norm = normalize_email(email)
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                "SELECT id FROM users WHERE lower(email) = %s AND deleted = false LIMIT 1",
                (email_norm,),
            )
            row = cur.fetchone()
            if not row:
                raise KeyError("İstifadəçi verilənlər bazasında tapılmadı")
            user_id = row["id"]

            updates = ["updated_at = %s"]
            params: List = [now]
            if first_name is not None:
                updates.append("first_name = %s")
                params.append(first_name.strip())
            if last_name is not None:
                updates.append("last_name = %s")
                params.append(last_name.strip())
            if is_active is not None:
                updates.append("is_active = %s")
                params.append(bool(is_active))
                updates.append("is_account_non_locked = %s")
                params.append(bool(is_active))
            params.append(user_id)
            cur.execute(f"UPDATE users SET {', '.join(updates)} WHERE id = %s", params)

            if role is not None:
                _set_user_admin_roles(cur, user_id, role)

            if is_active is False:
                cur.execute("UPDATE tokens SET active = false WHERE user_id = %s", (user_id,))


def update_user_profile_photo(email: str, photo_url: Optional[str]) -> str:
    email_norm = normalize_email(email)
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                "SELECT id, uid FROM users WHERE lower(email) = %s AND deleted = false LIMIT 1",
                (email_norm,),
            )
            row = cur.fetchone()
            if not row:
                raise KeyError("İstifadəçi verilənlər bazasında tapılmadı")
            user_id = row["id"]
            uid = str(row["uid"])
            cur.execute(
                """
                INSERT INTO user_details (user_id, email, profile_picture_url)
                VALUES (%s, %s, %s)
                ON CONFLICT (user_id)
                DO UPDATE SET profile_picture_url = EXCLUDED.profile_picture_url
                """,
                (user_id, email_norm, photo_url),
            )
            cur.execute("UPDATE users SET updated_at = %s WHERE id = %s", (now, user_id))
            return uid


def update_admin_password(email: str, new_password: str) -> None:
    email_norm = normalize_email(email)
    pw_hash = make_bcrypt_hash(new_password)
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                "UPDATE users SET password = %s, updated_at = %s WHERE lower(email) = %s AND deleted = false",
                (pw_hash, now, email_norm),
            )


def delete_admin_user(email: str, deleted_by: str) -> None:
    email_norm = normalize_email(email)
    now = datetime.now(timezone.utc)
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                "SELECT id FROM users WHERE lower(email) = %s AND deleted = false",
                (email_norm,),
            )
            rows = cur.fetchall()
            for row in rows:
                uid = row["id"]
                cur.execute("UPDATE tokens SET active = false WHERE user_id = %s", (uid,))
                cur.execute(
                    """
                    UPDATE users
                    SET deleted = true, is_active = false, is_account_non_locked = false,
                        deleted_at = %s, deleted_by = %s,
                        deleted_reason = 'Mail hesabı superadmin tərəfindən silindi',
                        updated_at = %s
                    WHERE id = %s
                    """,
                    (now, deleted_by[:50], now.replace(tzinfo=None), uid),
                )
