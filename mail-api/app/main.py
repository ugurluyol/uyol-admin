import asyncio
import json
import logging
import mimetypes
import re
import time
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import quote

import httpx
from cryptography.fernet import InvalidToken
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from pydantic import BaseModel, Field

from .config import (
    DEFAULT_ACCOUNT_PROFILES,
    MAIL_DOMAIN,
    SECRET_KEY_PATH,
    SESSION_TTL_SECONDS,
    UYOL_API_BASE_URL,
    get_fernet,
)
from .db import (
    bootstrap_initial_accounts,
    create_or_update_admin_user,
    delete_admin_user,
    get_mail_users_meta,
    sync_user_from_accounts,
    sync_user_on_login,
    update_admin_password,
    update_admin_profile,
    update_admin_role,
    update_user_profile_photo,
)
from .accounts_router import (
    create_accounts_hub_router,
    has_admin_panel_access,
    login_with_accounts,
    map_accounts_roles_to_uyol,
    sync_account_to_central,
    verify_accounts_bearer_token,
)
from .dms import (
    account_exists,
    add_dms_account,
    delete_dms_account,
    get_mailbox_disk_stats,
    list_dms_accounts,
    normalize_email,
    update_dms_password,
    validate_username,
    verify_dms_credentials,
)
from .imap_client import MailClient
from .landing_analytics import create_landing_analytics_router, ensure_landing_analytics_table
from .headless_mail_router import create_headless_mail_router
from .monitoring_router import (
    create_monitoring_router,
    ensure_monitoring_schema,
    monitoring_background_loop,
)
from .stats_router import create_stats_router
from .tasks_router import create_tasks_router
from .tasks_scheduler import scheduler_loop
from .tasks_schema import ensure_tasks_schema

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("uyol-mail-api")

fernet = get_fernet()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    try:
        bootstrap_initial_accounts()
        logger.info("Bootstrapped initial @%s admin accounts in uyol_db", MAIL_DOMAIN)
    except Exception as exc:
        logger.exception("Bootstrap warning: %s", exc)
    try:
        ensure_landing_analytics_table()
        logger.info("Ensured landing_analytics_events table and indexes")
    except Exception as exc:
        logger.exception("Landing analytics schema warning: %s", exc)
    try:
        ensure_tasks_schema()
        logger.info("Ensured Task Management & WhatsApp Bot tables and indexes")
    except Exception as exc:
        logger.exception("Task Management schema warning: %s", exc)
    try:
        ensure_monitoring_schema()
        logger.info("Ensured Real-Time Server Monitoring tables and indexes")
    except Exception as exc:
        logger.exception("Server Monitoring schema warning: %s", exc)

    sched_task = asyncio.create_task(scheduler_loop())
    monitor_task = asyncio.create_task(monitoring_background_loop())
    try:
        yield
    finally:
        sched_task.cancel()
        monitor_task.cancel()
        for t in (sched_task, monitor_task):
            try:
                await t
            except asyncio.CancelledError:
                pass


app = FastAPI(title="UYOL Mail Integration API", version="1.0.0", lifespan=lifespan)


@app.exception_handler(HTTPException)
async def http_exception_handler(_request, exc: HTTPException):
    return JSONResponse(
        status_code=exc.status_code,
        content={"message": exc.detail, "detail": exc.detail},
    )


app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Helpers: Auth & Mail Session
# ---------------------------------------------------------------------------


def create_mail_session(email: str, password: str) -> str:
    payload = {
        "email": normalize_email(email),
        "password": password,
        "exp": int(time.time()) + SESSION_TTL_SECONDS,
    }
    return fernet.encrypt(json.dumps(payload).encode("utf-8")).decode("ascii")


def decode_mail_session(token: str) -> Dict[str, Any]:
    try:
        raw = fernet.decrypt(token.encode("ascii"))
        data = json.loads(raw.decode("utf-8"))
        if int(data.get("exp", 0)) < int(time.time()):
            raise HTTPException(status_code=401, detail="Poçt sessiyasının müddəti bitib. Yenidən daxil olun.")
        return data
    except HTTPException:
        raise
    except (InvalidToken, ValueError, KeyError):
        raise HTTPException(status_code=401, detail="Etibarsız poçt sessiyası. Yenidən daxil olun.")


def _unwrap_envelope(data: Any) -> Any:
    if isinstance(data, dict) and "status" in data and "message" in data and "data" in data:
        return data["data"]
    return data


async def get_current_admin(
    authorization: Optional[str] = Header(default=None),
    x_accounts_authorization: Optional[str] = Header(default=None, alias="X-Accounts-Authorization"),
) -> Dict[str, Any]:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Avtorizasiya tələb olunur")

    # 1) Try Spring Boot UYOL Core profile first (preserves legacy & bridged tokens)
    profile: Optional[Dict[str, Any]] = None
    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            resp = await client.get(
                f"{UYOL_API_BASE_URL}/api/v1/users/me",
                headers={"Authorization": authorization, "User-Agent": "Mozilla/5.0"},
            )
        if resp.status_code == 200:
            unwrapped = _unwrap_envelope(resp.json())
            if isinstance(unwrapped, dict):
                profile = unwrapped
    except httpx.RequestError as exc:
        logger.warning("UYOL Core API unreachable during auth check, falling back to accounts.uyol.app: %s", exc)

    # 2) If token is an accounts.uyol.app JWT (or Core API rejected it), verify via accounts.uyol.app
    if profile is None:
        acc_profile = await verify_accounts_bearer_token(authorization)
        if acc_profile is None and x_accounts_authorization:
            acc_profile = await verify_accounts_bearer_token(x_accounts_authorization)
        if acc_profile is not None:
            profile = acc_profile

    if not isinstance(profile, dict):
        raise HTTPException(status_code=401, detail="Sessiya etibarsızdır və ya müddəti bitib")

    roles = profile.get("roles") or []
    if not ({"ADMIN", "SUPER_ADMIN", "UYOL_ADMIN", "ERP_ADMIN", "ERP_BUSINESS_ADMIN", "OWNER", "EMPLOYEE"} & set(roles)):
        raise HTTPException(status_code=403, detail="Admin panel icazəniz yoxdur")

    return profile


def require_super_admin(user: Dict[str, Any] = Depends(get_current_admin)) -> Dict[str, Any]:
    roles = user.get("roles") or []
    if "SUPER_ADMIN" not in roles:
        raise HTTPException(
            status_code=403,
            detail="Bu əməliyyat yalnız Super Admin hesabları üçün əlçatandır",
        )
    return user


def get_mail_credentials(
    user: Dict[str, Any] = Depends(get_current_admin),
    x_mail_session: Optional[str] = Header(default=None, alias="X-Mail-Session"),
) -> Tuple[str, str, Dict[str, Any]]:
    if not x_mail_session:
        raise HTTPException(
            status_code=428,
            detail="Poçt qutusu qoşulmayıb. Zəhmət olmasa @uyol.app hesabınızla daxil olun.",
        )
    sess = decode_mail_session(x_mail_session)
    mail_email = normalize_email(sess["email"])
    user_email = normalize_email(user.get("email") or "")

    # If the user logged in with a @uyol.app account, enforce strict email binding
    if user_email.endswith(f"@{MAIL_DOMAIN}") and mail_email != user_email:
        raise HTTPException(status_code=403, detail="Poçt sessiyası cari hesabla uyğun gəlmir")

    if not account_exists(mail_email):
        raise HTTPException(status_code=401, detail="Bu poçt hesabı artıq mövcud deyil")

    return mail_email, sess["password"], user


def _split_emails(raw: Optional[str]) -> List[str]:
    if not raw:
        return []
    parts = [p.strip() for p in raw.replace(";", ",").split(",")]
    return [p for p in parts if p]


# ---------------------------------------------------------------------------
# Pydantic Schemas
# ---------------------------------------------------------------------------


class LoginPayload(BaseModel):
    emailOrPhone: str
    password: str


class ConnectMailboxPayload(BaseModel):
    email: str
    password: str


class UpdateFlagsPayload(BaseModel):
    folder: str = "INBOX"
    seen: Optional[bool] = None
    flagged: Optional[bool] = None


class BulkFlagsPayload(BaseModel):
    folder: str = "INBOX"
    uids: List[str]
    seen: Optional[bool] = None
    flagged: Optional[bool] = None


class MoveMessagesPayload(BaseModel):
    sourceFolder: str
    targetFolder: str
    uids: List[str]


class DeleteMessagesPayload(BaseModel):
    folder: str
    uids: List[str]
    permanent: bool = False


class ChangeOwnPasswordPayload(BaseModel):
    currentPassword: str
    newPassword: str = Field(..., min_length=6)


class CreateAccountPayload(BaseModel):
    username: str = Field(..., min_length=1)
    password: str = Field(..., min_length=6)
    firstName: str = Field(default="", max_length=100)
    lastName: str = Field(default="", max_length=100)
    role: str = Field(default="ADMIN", pattern="^(ADMIN|SUPER_ADMIN)$")


class UpdateOwnProfilePayload(BaseModel):
    firstName: str = Field(default="", max_length=100)
    lastName: str = Field(default="", max_length=100)


class UpdateAccountProfilePayload(BaseModel):
    firstName: Optional[str] = Field(default=None, max_length=100)
    lastName: Optional[str] = Field(default=None, max_length=100)
    role: Optional[str] = Field(default=None, pattern="^(ADMIN|SUPER_ADMIN)$")
    isActive: Optional[bool] = None


class UpdateAccountPasswordPayload(BaseModel):
    newPassword: str = Field(..., min_length=6)


# ---------------------------------------------------------------------------
# Health
# ---------------------------------------------------------------------------


@app.get("/mail-api/health")
async def health():
    return {"status": "ok", "domain": MAIL_DOMAIN}


# ---------------------------------------------------------------------------
# Unified Authentication Endpoints
# ---------------------------------------------------------------------------


async def _spring_boot_login(identifier: str, password: str) -> Optional[Dict[str, Any]]:
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            upstream = await client.post(
                f"{UYOL_API_BASE_URL}/api/v1/auth/login",
                json={"emailOrPhone": identifier, "password": password},
                headers={"Content-Type": "application/json", "User-Agent": "Mozilla/5.0"},
            )
        if upstream.status_code < 400:
            return _unwrap_envelope(upstream.json())
    except Exception as exc:
        logger.warning("Spring Boot bridge login failed for %s: %s", identifier, exc)
    return None


@app.post("/mail-api/auth/login")
async def unified_login(payload: LoginPayload):
    identifier = payload.emailOrPhone.strip()
    lower_id = identifier.lower()

    # If the user entered only the mail local-part (e.g. "admin" instead of "admin@uyol.app")
    if "@" not in lower_id and not lower_id.lstrip("+").isdigit():
        candidate = f"{lower_id}@{MAIL_DOMAIN}"
        if account_exists(candidate):
            lower_id = candidate

    # 1) PRIMARY IDENTITY: Authenticate via Central accounts.uyol.app
    accounts_resp = None
    try:
        accounts_resp = await login_with_accounts(lower_id if "@" in lower_id else identifier, payload.password)
    except httpx.RequestError as exc:
        logger.warning("accounts.uyol.app unreachable during login, falling back to legacy auth: %s", exc)

    if accounts_resp is not None:
        if accounts_resp.status_code == 429:
            raise HTTPException(
                status_code=429,
                detail="Çox sayda giriş cəhdi edildi. Zəhmət olmasa 1 dəqiqə sonra yenidən cəhd edin.",
            )

        if accounts_resp.status_code == 423:
            detail = "Hesab çoxsaylı uğursuz cəhdə görə müvəqqəti bloklanıb."
            try:
                detail = accounts_resp.json().get("detail") or detail
            except Exception:
                pass
            raise HTTPException(status_code=423, detail=detail)

        if accounts_resp.status_code == 403:
            upstream_detail = ""
            try:
                upstream_detail = str(accounts_resp.json().get("detail") or "").strip()
            except Exception:
                pass
            lower_detail = upstream_detail.lower()
            if "not verified" in lower_detail or "registration otp" in lower_detail or "otp" in lower_detail:
                raise HTTPException(
                    status_code=403,
                    detail="Hesabın əsas e-poçtu hələ qeydiyyat OTP kodu ilə təsdiqlənməyib. Zəhmət olmasa 6 rəqəmli OTP kodunu təsdiqləyin.",
                )
            raise HTTPException(
                status_code=403,
                detail=upstream_detail or "Bu hesab accounts.uyol.app sistemində dayandırılıb.",
            )

        if accounts_resp.status_code == 200:
            acc_body = accounts_resp.json()

            # Opt-in MFA challenge from accounts.uyol.app
            if acc_body.get("mfaRequired"):
                return JSONResponse(status_code=200, content=acc_body)

            account_data = acc_body.get("account") or {}
            if not has_admin_panel_access(account_data):
                raise HTTPException(status_code=403, detail="Bu hesabın Admin Panel giriş icazəsi yoxdur")

            email_val = normalize_email(account_data.get("email") or "")
            mapped_roles = map_accounts_roles_to_uyol(account_data)
            target_role = "SUPER_ADMIN" if "SUPER_ADMIN" in mapped_roles else "ADMIN"

            mail_session: Optional[str] = None
            mail_email: Optional[str] = None
            if email_val.endswith(f"@{MAIL_DOMAIN}") and account_exists(email_val):
                if verify_dms_credentials(email_val, payload.password):
                    mail_session = create_mail_session(email_val, payload.password)
                    mail_email = email_val

            # Bridge seamlessly into uyol_db + Spring Boot so OCM/Drivers/Support WS work seamlessly
            spring_data: Optional[Dict[str, Any]] = None
            if email_val:
                try:
                    sync_user_from_accounts(
                        email=email_val,
                        plaintext_password=payload.password,
                        first_name=account_data.get("firstName") or "",
                        last_name=account_data.get("lastName") or "",
                        role=target_role,
                        avatar_url=account_data.get("avatarUrl"),
                    )
                    spring_data = await _spring_boot_login(email_val, payload.password)
                except Exception as exc:
                    logger.warning("Spring bridge sync warning for %s: %s", email_val, exc)

            primary_token = (
                spring_data.get("token")
                if isinstance(spring_data, dict) and spring_data.get("token")
                else {
                    "accessToken": acc_body.get("accessToken"),
                    "refreshToken": acc_body.get("refreshToken"),
                }
            )
            return JSONResponse(
                status_code=200,
                content={
                    "token": primary_token,
                    "uid": str(account_data.get("uid") or ""),
                    "email": email_val,
                    "phoneNumber": account_data.get("phoneNumber"),
                    "fullName": account_data.get("fullName") or email_val,
                    "source": "ADMIN",
                    "roles": mapped_roles,
                    "mailSession": mail_session,
                    "mailEmail": mail_email,
                    "accountsToken": {
                        "accessToken": acc_body.get("accessToken"),
                        "refreshToken": acc_body.get("refreshToken"),
                        "expiresInSeconds": acc_body.get("expiresInSeconds", 3600),
                    },
                    "accountsAccount": account_data,
                },
            )

    # 2) GRACEFUL LEGACY FALLBACK (for @uyol.app / Spring Boot admins not yet migrated to accounts.uyol.app)
    is_uyol_mail = lower_id.endswith(f"@{MAIL_DOMAIN}")

    mail_session = None
    mail_email = None

    if is_uyol_mail:
        if not verify_dms_credentials(lower_id, payload.password):
            raise HTTPException(
                status_code=401,
                detail="E-poçt və ya şifrə yanlışdır. Məlumatları yoxlayın.",
            )
        try:
            sync_user_on_login(lower_id, payload.password)
        except PermissionError as exc:
            raise HTTPException(status_code=403, detail=str(exc))
        except Exception as exc:
            logger.exception("Failed syncing @%s user to uyol_db: %s", MAIL_DOMAIN, exc)
            raise HTTPException(status_code=500, detail="Admin hesabı sinxronizasiya edilərkən xəta baş verdi")

        mail_session = create_mail_session(lower_id, payload.password)
        mail_email = lower_id
        login_identifier = lower_id
    else:
        login_identifier = identifier

    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            upstream = await client.post(
                f"{UYOL_API_BASE_URL}/api/v1/auth/login",
                json={"emailOrPhone": login_identifier, "password": payload.password},
                headers={"Content-Type": "application/json", "User-Agent": "Mozilla/5.0"},
            )
    except httpx.RequestError as exc:
        logger.error("Upstream login error: %s", exc)
        raise HTTPException(status_code=502, detail="Əsas API serverinə qoşulmaq mümkün olmadı")

    try:
        body = upstream.json()
    except Exception:
        body = {"message": upstream.text or "Giriş uğursuz oldu"}

    if upstream.status_code >= 400:
        return JSONResponse(status_code=upstream.status_code, content=body)

    # Attach mailSession & mailEmail cleanly (inside data envelope if wrapped, and at top level)
    if mail_session:
        if isinstance(body, dict) and isinstance(body.get("data"), dict):
            body["data"]["mailSession"] = mail_session
            body["data"]["mailEmail"] = mail_email
        elif isinstance(body, dict):
            body["mailSession"] = mail_session
            body["mailEmail"] = mail_email

    return JSONResponse(status_code=upstream.status_code, content=body)


@app.post("/mail-api/auth/connect-mailbox")
async def connect_mailbox(
    payload: ConnectMailboxPayload,
    user: Dict[str, Any] = Depends(get_current_admin),
):
    email_norm = normalize_email(payload.email)
    user_email = normalize_email(user.get("email") or "")
    roles = user.get("roles") or []

    # Non-superadmins who already have a @uyol.app email can only connect to their own mailbox
    if user_email.endswith(f"@{MAIL_DOMAIN}") and email_norm != user_email:
        raise HTTPException(status_code=403, detail="Yalnız öz @uyol.app poçt hesabınıza qoşula bilərsiniz")

    if not email_norm.endswith(f"@{MAIL_DOMAIN}"):
        raise HTTPException(status_code=400, detail=f"Yalnız @{MAIL_DOMAIN} ünvanları dəstəklənir")

    if not verify_dms_credentials(email_norm, payload.password):
        raise HTTPException(status_code=401, detail="Poçt şifrəsi və ya e-poçt ünvanı yanlışdır")

    # Verify IMAP actually accepts the credentials
    try:
        with MailClient(email_norm, payload.password):
            pass
    except Exception as exc:
        logger.warning("IMAP verify failed for %s: %s", email_norm, exc)
        raise HTTPException(status_code=401, detail="Poçt serverinə giriş alınmadı. Şifrəni yoxlayın.")

    return {
        "mailSession": create_mail_session(email_norm, payload.password),
        "mailEmail": email_norm,
        "isSuperAdmin": "SUPER_ADMIN" in roles,
    }


@app.get("/mail-api/auth/session")
async def mail_session_status(
    user: Dict[str, Any] = Depends(get_current_admin),
    x_mail_session: Optional[str] = Header(default=None, alias="X-Mail-Session"),
):
    roles = user.get("roles") or []
    user_email = normalize_email(user.get("email") or "")
    connected = False
    mail_email = None
    if x_mail_session:
        try:
            sess = decode_mail_session(x_mail_session)
            m_email = normalize_email(sess["email"])
            if account_exists(m_email):
                if not user_email.endswith(f"@{MAIL_DOMAIN}") or m_email == user_email:
                    connected = True
                    mail_email = m_email
        except HTTPException:
            pass
    return {
        "connected": connected,
        "mailEmail": mail_email,
        "userEmail": user_email,
        "roles": roles,
        "isSuperAdmin": "SUPER_ADMIN" in roles,
    }


# ---------------------------------------------------------------------------
# Webmail Endpoints (IMAP / SMTP)
# ---------------------------------------------------------------------------


@app.get("/mail-api/folders")
async def list_folders(creds=Depends(get_mail_credentials)):
    mail_email, password, _user = creds
    try:
        with MailClient(mail_email, password) as mc:
            folders = mc.list_folders()
        return {"email": mail_email, "folders": folders}
    except Exception as exc:
        logger.exception("list_folders error for %s", mail_email)
        raise HTTPException(status_code=500, detail=f"Qovluqlar yüklənərkən xəta: {exc}")


@app.get("/mail-api/messages")
async def list_messages(
    folder: str = Query(default="INBOX"),
    page: int = Query(default=1, ge=1),
    pageSize: int = Query(default=25, ge=1, le=100),
    search: str = Query(default=""),
    filter: str = Query(default="all", pattern="^(all|unread|starred)$"),
    creds=Depends(get_mail_credentials),
):
    mail_email, password, _user = creds
    try:
        with MailClient(mail_email, password) as mc:
            data = mc.list_messages(
                folder=folder,
                page=page,
                page_size=pageSize,
                search=search,
                filter_mode=filter,
            )
        return data
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        logger.exception("list_messages error for %s/%s", mail_email, folder)
        raise HTTPException(status_code=500, detail=f"Məktublar yüklənərkən xəta: {exc}")


@app.get("/mail-api/messages/{uid}")
async def get_message(
    uid: str,
    folder: str = Query(default="INBOX"),
    markSeen: bool = Query(default=True),
    creds=Depends(get_mail_credentials),
):
    mail_email, password, _user = creds
    try:
        with MailClient(mail_email, password) as mc:
            return mc.get_message_detail(folder=folder, uid=uid, mark_seen=markSeen)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except Exception as exc:
        logger.exception("get_message error for %s/%s/%s", mail_email, folder, uid)
        raise HTTPException(status_code=500, detail=f"Məktub oxunarkən xəta: {exc}")


@app.get("/mail-api/messages/{uid}/attachments/{index}")
async def download_attachment(
    uid: str,
    index: int,
    folder: str = Query(default="INBOX"),
    creds=Depends(get_mail_credentials),
):
    mail_email, password, _user = creds
    try:
        with MailClient(mail_email, password) as mc:
            content, filename, content_type = mc.get_attachment(folder=folder, uid=uid, index=index)
        encoded_name = quote(filename)
        return Response(
            content=content,
            media_type=content_type,
            headers={
                "Content-Disposition": f"attachment; filename*=UTF-8''{encoded_name}",
            },
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except Exception as exc:
        logger.exception("download_attachment error")
        raise HTTPException(status_code=500, detail=f"Fayl yüklənərkən xəta: {exc}")


@app.post("/mail-api/messages/send")
async def send_message(
    to: str = Form(...),
    subject: str = Form(default=""),
    bodyHtml: str = Form(default=""),
    bodyText: str = Form(default=""),
    cc: str = Form(default=""),
    bcc: str = Form(default=""),
    inReplyTo: str = Form(default=""),
    references: str = Form(default=""),
    draftUid: str = Form(default=""),
    attachments: List[UploadFile] = File(default=[]),
    creds=Depends(get_mail_credentials),
):
    mail_email, password, user = creds
    to_list = _split_emails(to)
    cc_list = _split_emails(cc)
    bcc_list = _split_emails(bcc)
    if not to_list:
        raise HTTPException(status_code=400, detail="Alıcı (Kimə) sahəsi boş ola bilməz")

    att_tuples = []
    total_size = 0
    for f in attachments or []:
        data = await f.read()
        total_size += len(data)
        if total_size > 24 * 1024 * 1024:
            raise HTTPException(status_code=400, detail="Əlavə faylların ümumi ölçüsü 24 MB-dan çox ola bilməz")
        att_tuples.append((f.filename or "file", f.content_type or "application/octet-stream", data))

    first = (user.get("firstName") or "").strip()
    last = (user.get("lastName") or "").strip()
    from_name = f"{first} {last}".strip()

    try:
        with MailClient(mail_email, password) as mc:
            msg_id = mc.send_message(
                from_name=from_name,
                to_list=to_list,
                cc_list=cc_list,
                bcc_list=bcc_list,
                subject=subject,
                body_html=bodyHtml,
                body_text=bodyText,
                in_reply_to=inReplyTo or None,
                references=references or None,
                attachments=att_tuples,
                draft_uid=draftUid or None,
            )
        return {"status": "sent", "messageId": msg_id}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        logger.exception("send_message error for %s", mail_email)
        raise HTTPException(status_code=500, detail=f"Məktub göndərilərkən xəta: {exc}")


@app.post("/mail-api/messages/draft")
async def save_draft(
    to: str = Form(default=""),
    subject: str = Form(default=""),
    bodyHtml: str = Form(default=""),
    bodyText: str = Form(default=""),
    cc: str = Form(default=""),
    bcc: str = Form(default=""),
    draftUid: str = Form(default=""),
    attachments: List[UploadFile] = File(default=[]),
    creds=Depends(get_mail_credentials),
):
    mail_email, password, user = creds
    att_tuples = []
    for f in attachments or []:
        data = await f.read()
        att_tuples.append((f.filename or "file", f.content_type or "application/octet-stream", data))

    first = (user.get("firstName") or "").strip()
    last = (user.get("lastName") or "").strip()
    from_name = f"{first} {last}".strip()
    try:
        with MailClient(mail_email, password) as mc:
            mc.save_draft(
                from_name=from_name,
                to_list=_split_emails(to),
                cc_list=_split_emails(cc),
                bcc_list=_split_emails(bcc),
                subject=subject,
                body_html=bodyHtml,
                body_text=bodyText,
                attachments=att_tuples,
                previous_draft_uid=draftUid or None,
            )
        return {"status": "saved"}
    except Exception as exc:
        logger.exception("save_draft error for %s", mail_email)
        raise HTTPException(status_code=500, detail=f"Qaralama saxlanarkən xəta: {exc}")


@app.patch("/mail-api/messages/{uid}/flags")
async def update_single_flags(uid: str, payload: UpdateFlagsPayload, creds=Depends(get_mail_credentials)):
    mail_email, password, _user = creds
    try:
        with MailClient(mail_email, password) as mc:
            mc.update_flags(payload.folder, [uid], seen=payload.seen, flagged=payload.flagged)
        return {"status": "updated"}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Status yenilənmədi: {exc}")


@app.post("/mail-api/messages/bulk-flags")
async def update_bulk_flags(payload: BulkFlagsPayload, creds=Depends(get_mail_credentials)):
    mail_email, password, _user = creds
    try:
        with MailClient(mail_email, password) as mc:
            mc.update_flags(payload.folder, payload.uids, seen=payload.seen, flagged=payload.flagged)
        return {"status": "updated", "count": len(payload.uids)}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Toplu əməliyyat uğursuz oldu: {exc}")


@app.post("/mail-api/messages/move")
async def move_messages(payload: MoveMessagesPayload, creds=Depends(get_mail_credentials)):
    mail_email, password, _user = creds
    try:
        with MailClient(mail_email, password) as mc:
            mc.move_messages(payload.sourceFolder, payload.targetFolder, payload.uids)
        return {"status": "moved", "count": len(payload.uids)}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Köçürmə uğursuz oldu: {exc}")


@app.post("/mail-api/messages/delete")
async def delete_messages(payload: DeleteMessagesPayload, creds=Depends(get_mail_credentials)):
    mail_email, password, _user = creds
    try:
        with MailClient(mail_email, password) as mc:
            mc.delete_messages(payload.folder, payload.uids, permanent=payload.permanent)
        return {"status": "deleted", "count": len(payload.uids)}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Silinmə uğursuz oldu: {exc}")


@app.post("/mail-api/folders/empty-trash")
async def empty_trash(creds=Depends(get_mail_credentials)):
    mail_email, password, _user = creds
    try:
        with MailClient(mail_email, password) as mc:
            deleted = mc.empty_trash()
        return {"status": "emptied", "deleted": deleted}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Zibil qutusu təmizlənmədi: {exc}")


@app.post("/mail-api/password/change")
async def change_own_password(payload: ChangeOwnPasswordPayload, creds=Depends(get_mail_credentials)):
    mail_email, _old_pw, _user = creds
    if not verify_dms_credentials(mail_email, payload.currentPassword):
        raise HTTPException(status_code=400, detail="Cari şifrə yanlışdır")
    try:
        update_dms_password(mail_email, payload.newPassword)
        update_admin_password(mail_email, payload.newPassword)
    except Exception as exc:
        logger.exception("change_own_password failed for %s", mail_email)
        raise HTTPException(status_code=500, detail=f"Şifrə yenilənərkən xəta: {exc}")

    return {
        "status": "updated",
        "message": "Şifrəniz həm poçt, həm də admin panel üçün uğurla yeniləndi",
        "mailSession": create_mail_session(mail_email, payload.newPassword),
    }


AVATARS_DIR = SECRET_KEY_PATH.parent / "avatars"
AVATARS_DIR.mkdir(parents=True, exist_ok=True)
ALLOWED_IMAGE_TYPES = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
}
SAFE_AVATAR_NAME_RE = re.compile(r"^[a-zA-Z0-9._-]+$")


@app.get("/mail-api/avatars/{filename}")
async def serve_avatar(filename: str):
    if not SAFE_AVATAR_NAME_RE.match(filename) or ".." in filename:
        raise HTTPException(status_code=400, detail="Yanlış fayl adı")
    fpath = AVATARS_DIR / filename
    if not fpath.exists() or not fpath.is_file():
        raise HTTPException(status_code=404, detail="Şəkil tapılmadı")
    media_type = mimetypes.guess_type(str(fpath))[0] or "image/jpeg"
    return FileResponse(fpath, media_type=media_type, headers={"Cache-Control": "public, max-age=86400"})


@app.patch("/mail-api/profile")
async def update_own_profile(
    payload: UpdateOwnProfilePayload,
    user: Dict[str, Any] = Depends(get_current_admin),
):
    email_norm = normalize_email(user.get("email") or "")
    if not email_norm:
        raise HTTPException(status_code=400, detail="İstifadəçi e-poçtu tapılmadı")
    try:
        update_admin_profile(
            email=email_norm,
            first_name=payload.firstName,
            last_name=payload.lastName,
        )
    except KeyError:
        raise HTTPException(status_code=404, detail="Profil tapılmadı")
    except Exception as exc:
        logger.exception("update_own_profile error for %s", email_norm)
        raise HTTPException(status_code=500, detail=f"Profil yenilənərkən xəta: {exc}")
    return {"status": "updated", "message": "Profil məlumatları yeniləndi"}


# ---------------------------------------------------------------------------
# Superadmin Mail & Admin Accounts Management
# ---------------------------------------------------------------------------


def _build_account_item(email_addr: str, meta_map: Dict[str, Dict]) -> Dict[str, Any]:
    email_norm = normalize_email(email_addr)
    username = email_norm.split("@", 1)[0]
    storage_bytes, message_count = get_mailbox_disk_stats(email_norm)
    meta = meta_map.get(email_norm)
    if meta:
        return {
            "email": email_norm,
            "username": username,
            "uid": meta["uid"],
            "firstName": meta["firstName"],
            "lastName": meta["lastName"],
            "fullName": meta["fullName"],
            "adminRole": meta["adminRole"],
            "roles": meta["roles"],
            "isActive": meta["isActive"],
            "hasAdminAccount": True,
            "profilePictureUrl": meta.get("profilePictureUrl"),
            "storageBytes": storage_bytes,
            "messageCount": message_count,
            "createdAt": meta["createdAt"],
        }
    default_first, default_last, default_role = DEFAULT_ACCOUNT_PROFILES.get(
        email_norm, ("", "", "ADMIN")
    )
    return {
        "email": email_norm,
        "username": username,
        "uid": None,
        "firstName": default_first,
        "lastName": default_last,
        "fullName": f"{default_first} {default_last}".strip() or email_norm,
        "adminRole": default_role,
        "roles": [default_role],
        "isActive": True,
        "hasAdminAccount": False,
        "profilePictureUrl": None,
        "storageBytes": storage_bytes,
        "messageCount": message_count,
        "createdAt": None,
    }


@app.get("/mail-api/accounts")
async def list_mail_accounts(_admin=Depends(require_super_admin)):
    dms_emails = list_dms_accounts()
    meta_map = get_mail_users_meta(dms_emails)
    accounts = [_build_account_item(e, meta_map) for e in dms_emails]
    # Sort: SUPER_ADMIN first, then ADMIN, alphabetically by email
    accounts.sort(key=lambda a: (0 if a["adminRole"] == "SUPER_ADMIN" else 1, a["email"]))
    total_storage = sum(a["storageBytes"] for a in accounts)
    total_messages = sum(a["messageCount"] for a in accounts)
    return {
        "domain": MAIL_DOMAIN,
        "accounts": accounts,
        "stats": {
            "totalAccounts": len(accounts),
            "superAdminCount": sum(1 for a in accounts if a["adminRole"] == "SUPER_ADMIN"),
            "adminCount": sum(1 for a in accounts if a["adminRole"] == "ADMIN"),
            "totalStorageBytes": total_storage,
            "totalMessages": total_messages,
        },
    }


@app.post("/mail-api/accounts")
async def create_mail_account(
    payload: CreateAccountPayload,
    _admin=Depends(require_super_admin),
    x_accounts_authorization: Optional[str] = Header(default=None, alias="X-Accounts-Authorization"),
):
    try:
        local = validate_username(payload.username)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    full_email = f"{local}@{MAIL_DOMAIN}"
    if account_exists(full_email):
        raise HTTPException(status_code=409, detail=f"{full_email} artıq mövcuddur")

    try:
        add_dms_account(full_email, payload.password)
        create_or_update_admin_user(
            email=full_email,
            password=payload.password,
            first_name=payload.firstName,
            last_name=payload.lastName,
            role=payload.role,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        # Roll back DMS entry if DB failed
        try:
            if account_exists(full_email):
                delete_dms_account(full_email)
        except Exception:
            pass
        logger.exception("create_mail_account error for %s", full_email)
        raise HTTPException(status_code=500, detail=f"Mail hesabı yaradılarkən xəta: {exc}")

    central_sync = await sync_account_to_central(
        email=full_email,
        password=payload.password,
        first_name=payload.firstName,
        last_name=payload.lastName,
        role=payload.role,
        accounts_auth_header=x_accounts_authorization,
        operation="create",
    )

    meta_map = get_mail_users_meta([full_email])
    return {
        "status": "created",
        "message": f"{full_email} uğurla yaradıldı (poçt və admin girişi aktivdir)",
        "account": _build_account_item(full_email, meta_map),
        "centralAccountsSync": central_sync,
    }


@app.patch("/mail-api/accounts/{email}")
async def update_mail_account(
    email: str,
    payload: UpdateAccountProfilePayload,
    admin=Depends(require_super_admin),
    x_accounts_authorization: Optional[str] = Header(default=None, alias="X-Accounts-Authorization"),
):
    target = normalize_email(email)
    actor_email = normalize_email(admin.get("email") or "")

    if not account_exists(target):
        raise HTTPException(status_code=404, detail=f"{target} tapılmadı")

    if target == actor_email:
        if payload.role and payload.role != "SUPER_ADMIN":
            raise HTTPException(status_code=400, detail="Öz Super Admin rolunuzu aşağı sala bilməzsiniz")
        if payload.isActive is False:
            raise HTTPException(status_code=400, detail="Öz aktiv hesabınızı deaktiv edə bilməzsiniz")

    try:
        update_admin_profile(
            email=target,
            first_name=payload.firstName,
            last_name=payload.lastName,
            is_active=payload.isActive,
            role=payload.role,
        )
    except KeyError:
        if payload.role:
            update_admin_role(target, payload.role)
    except Exception as exc:
        logger.exception("update_mail_account error for %s", target)
        raise HTTPException(status_code=500, detail=f"Hesab yenilənərkən xəta: {exc}")

    central_sync = await sync_account_to_central(
        email=target,
        first_name=payload.firstName,
        last_name=payload.lastName,
        role=payload.role,
        is_active=payload.isActive,
        accounts_auth_header=x_accounts_authorization,
        operation="update",
    )

    meta_map = get_mail_users_meta([target])
    return {
        "status": "updated",
        "account": _build_account_item(target, meta_map),
        "centralAccountsSync": central_sync,
    }


@app.patch("/mail-api/accounts/{email}/password")
async def reset_account_password(
    email: str,
    payload: UpdateAccountPasswordPayload,
    _admin=Depends(require_super_admin),
    x_accounts_authorization: Optional[str] = Header(default=None, alias="X-Accounts-Authorization"),
):
    target = normalize_email(email)
    if not account_exists(target):
        raise HTTPException(status_code=404, detail=f"{target} tapılmadı")
    try:
        update_dms_password(target, payload.newPassword)
        update_admin_password(target, payload.newPassword)
    except Exception as exc:
        logger.exception("reset_account_password error for %s", target)
        raise HTTPException(status_code=500, detail=f"Şifrə yenilənərkən xəta: {exc}")

    central_sync = await sync_account_to_central(
        email=target,
        password=payload.newPassword,
        accounts_auth_header=x_accounts_authorization,
        operation="password",
    )

    return {"status": "updated", "message": f"{target} şifrəsi yeniləndi", "centralAccountsSync": central_sync}


@app.post("/mail-api/accounts/{email}/photo")
async def upload_account_photo(
    email: str,
    file: UploadFile = File(...),
    _admin=Depends(require_super_admin),
):
    target = normalize_email(email)
    if not account_exists(target):
        raise HTTPException(status_code=404, detail=f"{target} tapılmadı")

    ctype = (file.content_type or "").lower()
    ext = ALLOWED_IMAGE_TYPES.get(ctype)
    if not ext:
        raise HTTPException(status_code=400, detail="Yalnız JPG, PNG, WEBP və ya GIF şəkillər dəstəklənir")

    data = await file.read()
    if len(data) > 5 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Şəkil ölçüsü maksimum 5 MB ola bilər")

    fname = f"{uuid.uuid4().hex}{ext}"
    (AVATARS_DIR / fname).write_bytes(data)
    photo_url = f"https://admin.{MAIL_DOMAIN}/mail-api/avatars/{fname}"

    try:
        update_user_profile_photo(target, photo_url)
    except Exception as exc:
        logger.exception("upload_account_photo error for %s", target)
        raise HTTPException(status_code=500, detail=f"Profil şəkli saxlanmadı: {exc}")

    meta_map = get_mail_users_meta([target])
    return {
        "status": "updated",
        "message": "Profil şəkli yeniləndi",
        "profilePictureUrl": photo_url,
        "account": _build_account_item(target, meta_map),
    }


@app.delete("/mail-api/accounts/{email}/photo")
async def delete_account_photo(
    email: str,
    _admin=Depends(require_super_admin),
):
    target = normalize_email(email)
    if not account_exists(target):
        raise HTTPException(status_code=404, detail=f"{target} tapılmadı")
    try:
        update_user_profile_photo(target, None)
    except Exception as exc:
        logger.exception("delete_account_photo error for %s", target)
        raise HTTPException(status_code=500, detail=f"Profil şəkli silinmədi: {exc}")

    meta_map = get_mail_users_meta([target])
    return {
        "status": "deleted",
        "message": "Profil şəkli silindi",
        "account": _build_account_item(target, meta_map),
    }


@app.delete("/mail-api/accounts/{email}")
async def remove_mail_account(
    email: str,
    admin=Depends(require_super_admin),
    x_accounts_authorization: Optional[str] = Header(default=None, alias="X-Accounts-Authorization"),
):
    target = normalize_email(email)
    actor_email = normalize_email(admin.get("email") or "")

    if target == actor_email:
        raise HTTPException(status_code=400, detail="Öz aktiv hesabınızı silə bilməzsiniz")
    if not account_exists(target):
        raise HTTPException(status_code=404, detail=f"{target} tapılmadı")

    try:
        delete_dms_account(target)
        delete_admin_user(target, deleted_by=actor_email or "SUPER_ADMIN")
    except Exception as exc:
        logger.exception("remove_mail_account error for %s", target)
        raise HTTPException(status_code=500, detail=f"Hesab silinərkən xəta: {exc}")

    central_sync = await sync_account_to_central(
        email=target,
        accounts_auth_header=x_accounts_authorization,
        operation="delete",
    )

    return {"status": "deleted", "message": f"{target} silindi", "centralAccountsSync": central_sync}


# Register Statistics, Landing Analytics, Task Management + WhatsApp Bot, and Central Accounts Hub routers
app.include_router(create_stats_router(get_current_admin))
app.include_router(create_landing_analytics_router(get_current_admin))
app.include_router(create_tasks_router(get_current_admin))
app.include_router(
    create_accounts_hub_router(
        get_current_admin_dep=get_current_admin,
        create_mail_session_fn=create_mail_session,
        spring_login_fn=_spring_boot_login,
    )
)
app.include_router(create_headless_mail_router(get_current_admin))
app.include_router(create_monitoring_router(get_current_admin))

