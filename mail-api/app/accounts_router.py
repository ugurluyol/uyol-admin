"""
Central Accounts Hub Integration Router (https://accounts.uyol.app).

Provides:
- Unified login + MFA verification against accounts.uyol.app (with seamless UYOL Spring Boot bridge
  and optional @uyol.app mail session provisioning so zero existing services break).
- Public auth endpoints (forgot-password, reset-password, accept-invite, refresh, health).
- Secure allowlisted reverse proxy (/mail-api/accounts-hub/proxy/*) forwarding
  X-Accounts-Authorization (or ACCOUNTS_SERVICE_KEY) to accounts.uyol.app with browser User-Agent.
- Helpers for syncing mail accounts & profiles with accounts.uyol.app.
"""

from __future__ import annotations

import logging
from typing import Any, Callable, Dict, List, Optional

import httpx
from fastapi import APIRouter, Depends, Header, HTTPException, Request, Response
from pydantic import BaseModel, Field

from .config import ACCOUNTS_API_BASE_URL, ACCOUNTS_SERVICE_KEY, MAIL_DOMAIN
from .db import sync_user_from_accounts
from .dms import account_exists, normalize_email, verify_dms_credentials

logger = logging.getLogger("uyol-accounts-hub")

ACCOUNTS_USER_AGENT = "UYOL-Admin-Bridge/2.0 (Mozilla/5.0)"

ALLOWED_PUBLIC_PREFIXES = (
    "api/v1/auth/login",
    "api/v1/auth/login/mfa",
    "api/v1/auth/registration/verify-otp",
    "api/v1/auth/registration/resend-otp",
    "api/v1/auth/refresh",
    "api/v1/auth/forgot-password",
    "api/v1/auth/reset-password",
    "api/v1/auth/invitations/accept",
    "api/v1/roles",
)

ALLOWED_PROXY_PREFIXES = (
    "api/v1/auth/",
    "api/v1/accounts/me",
    "api/v1/roles",
    "api/v1/admin/",
    ".well-known/jwks.json",
)


def build_accounts_upstream_url(subpath: str, base_url: Optional[str] = None) -> str:
    clean = (subpath or "").lstrip("/")
    if not clean or ".." in clean or "://" in clean or clean.startswith("\\"):
        raise HTTPException(status_code=400, detail="Yanlış accounts sorğu yolu")
    if not any(clean == p.rstrip("/") or clean.startswith(p) for p in ALLOWED_PROXY_PREFIXES):
        raise HTTPException(status_code=400, detail=f"İcazəsiz accounts endpoint-i: /{clean}")
    root = (base_url or ACCOUNTS_API_BASE_URL).rstrip("/")
    return f"{root}/{clean}"


def map_accounts_roles_to_uyol(account_data: Dict[str, Any]) -> List[str]:
    """Maps structured accounts.uyol.app role assignments to flat UYOL Admin role list."""
    raw_roles = account_data.get("roles") or []
    names = set()
    for item in raw_roles:
        if isinstance(item, dict):
            code = str(item.get("role") or "").strip().upper()
            if code:
                names.add(code)
        elif isinstance(item, str) and item.strip():
            names.add(item.strip().upper())

    mapped: List[str] = []
    if "SUPER_ADMIN" in names:
        mapped.extend(["SUPER_ADMIN", "ADMIN"])
    elif names & {"UYOL_ADMIN", "ERP_ADMIN", "ERP_BUSINESS_ADMIN", "ADMIN"}:
        mapped.append("ADMIN")
    elif "EMPLOYEE" in names:
        mapped.append("EMPLOYEE")

    # Preserve original central role codes too so UI can inspect granular roles
    for r in sorted(names):
        if r not in mapped:
            mapped.append(r)
    return mapped


def has_admin_panel_access(account_data: Dict[str, Any]) -> bool:
    flat = set(map_accounts_roles_to_uyol(account_data))
    return bool(flat & {"SUPER_ADMIN", "UYOL_ADMIN", "ERP_ADMIN", "ERP_BUSINESS_ADMIN", "ADMIN", "EMPLOYEE"})


def normalize_accounts_profile(account_data: Dict[str, Any]) -> Dict[str, Any]:
    """Converts an accounts.uyol.app account object into the shape expected by UYOL routers."""
    mapped_roles = map_accounts_roles_to_uyol(account_data)
    first_name = (account_data.get("firstName") or "").strip()
    last_name = (account_data.get("lastName") or "").strip()
    full_name = (account_data.get("fullName") or f"{first_name} {last_name}".strip() or account_data.get("email") or "").strip()
    return {
        "uid": str(account_data.get("uid") or ""),
        "email": account_data.get("email") or "",
        "primaryEmail": account_data.get("primaryEmail") or account_data.get("email") or "",
        "username": account_data.get("username") or "",
        "phoneNumber": account_data.get("phoneNumber") or "",
        "firstName": first_name,
        "lastName": last_name,
        "fullName": full_name,
        "profilePictureUrl": account_data.get("avatarUrl"),
        "roles": mapped_roles,
        "accountRoles": account_data.get("roles") or [],
        "mfaEnabled": bool(account_data.get("mfaEnabled")),
        "isActive": bool(account_data.get("isActive", True)),
        "isVerified": bool(account_data.get("isVerified", False)),
        "emailVerified": bool(account_data.get("emailVerified", False)),
        "createdByUid": account_data.get("createdByUid"),
        "createdByEmail": account_data.get("createdByEmail"),
        "createdByType": account_data.get("createdByType"),
        "createdBy": account_data.get("createdBy"),
        "authSource": "accounts.uyol.app",
    }


async def verify_accounts_bearer_token(authorization: str) -> Optional[Dict[str, Any]]:
    """
    Validates a Bearer JWT issued by accounts.uyol.app by calling GET /api/v1/accounts/me.
    Returns normalized profile dict if valid, otherwise None.
    """
    if not authorization or not authorization.lower().startswith("bearer "):
        return None
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(
                f"{ACCOUNTS_API_BASE_URL}/api/v1/accounts/me",
                headers={"Authorization": authorization, "User-Agent": ACCOUNTS_USER_AGENT},
            )
        if resp.status_code != 200:
            return None
        data = resp.json()
        if not isinstance(data, dict) or not data.get("uid"):
            return None
        return normalize_accounts_profile(data)
    except Exception as exc:
        logger.debug("accounts.uyol.app token verify skipped/failed: %s", exc)
        return None


async def login_with_accounts(identifier: str, password: str) -> httpx.Response:
    async with httpx.AsyncClient(timeout=15.0) as client:
        return await client.post(
            f"{ACCOUNTS_API_BASE_URL}/api/v1/auth/login",
            json={
                "identifier": identifier,
                "password": password,
                "systemCode": "UYOL",
                "deviceName": "UYOL Admin Panel",
            },
            headers={"Content-Type": "application/json", "User-Agent": ACCOUNTS_USER_AGENT},
        )


async def verify_mfa_with_accounts(mfa_challenge_token: str, code: str) -> httpx.Response:
    async with httpx.AsyncClient(timeout=15.0) as client:
        return await client.post(
            f"{ACCOUNTS_API_BASE_URL}/api/v1/auth/login/mfa",
            json={"mfaChallengeToken": mfa_challenge_token, "code": code},
            headers={"Content-Type": "application/json", "User-Agent": ACCOUNTS_USER_AGENT},
        )


async def sync_account_to_central(
    *,
    email: str,
    password: Optional[str] = None,
    first_name: Optional[str] = None,
    last_name: Optional[str] = None,
    role: Optional[str] = None,
    is_active: Optional[bool] = None,
    accounts_auth_header: Optional[str] = None,
    operation: str = "create",
) -> Dict[str, Any]:
    """
    Best-effort synchronization from legacy /mail-api/accounts operations to accounts.uyol.app.
    Uses the caller's X-Accounts-Authorization header if present, else ACCOUNTS_SERVICE_KEY.
    """
    headers: Dict[str, str] = {"User-Agent": ACCOUNTS_USER_AGENT, "Content-Type": "application/json"}
    if accounts_auth_header:
        headers["Authorization"] = accounts_auth_header
    elif ACCOUNTS_SERVICE_KEY:
        headers["X-Service-Key"] = ACCOUNTS_SERVICE_KEY
    else:
        return {"synced": False, "reason": "no_accounts_credentials"}

    email_norm = normalize_email(email)
    role_code = "SUPER_ADMIN" if role == "SUPER_ADMIN" else "UYOL_ADMIN"
    sys_code = "PLATFORM" if role_code == "SUPER_ADMIN" else "UYOL"

    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            # Lookup existing account by email
            search_resp = await client.get(
                f"{ACCOUNTS_API_BASE_URL}/api/v1/admin/accounts",
                params={"search": email_norm, "limit": 20, "includeDeleted": "true"},
                headers=headers,
            )
            existing = None
            if search_resp.status_code == 200:
                for item in (search_resp.json().get("items") or []):
                    if normalize_email(item.get("email") or "") == email_norm:
                        existing = item
                        break

            if operation == "create":
                if existing:
                    return {"synced": True, "uid": existing["uid"], "status": "already_exists"}
                create_resp = await client.post(
                    f"{ACCOUNTS_API_BASE_URL}/api/v1/admin/accounts",
                    json={
                        "email": email_norm,
                        "primaryEmail": email_norm,
                        "password": password or "ChangeMe123!",
                        "firstName": first_name or "",
                        "lastName": last_name or "",
                        "isActive": True,
                        "isVerified": True,
                        "roles": [{"systemCode": sys_code, "role": role_code, "tenantId": ""}],
                    },
                    headers=headers,
                )
                if create_resp.status_code < 300:
                    return {"synced": True, "uid": create_resp.json().get("uid"), "status": "created"}
                return {"synced": False, "statusCode": create_resp.status_code, "detail": create_resp.text[:200]}

            if not existing:
                return {"synced": False, "reason": "account_not_found_in_central"}

            uid = existing["uid"]
            if operation == "password" and password:
                r = await client.post(
                    f"{ACCOUNTS_API_BASE_URL}/api/v1/admin/accounts/{uid}/reset-password",
                    json={"newPassword": password, "revokeSessions": False},
                    headers=headers,
                )
                return {"synced": r.status_code < 300, "uid": uid, "statusCode": r.status_code}

            if operation == "update":
                patch_body: Dict[str, Any] = {}
                if first_name is not None:
                    patch_body["firstName"] = first_name
                if last_name is not None:
                    patch_body["lastName"] = last_name
                if is_active is not None:
                    patch_body["isActive"] = is_active
                if role is not None:
                    patch_body["roles"] = [{"systemCode": sys_code, "role": role_code, "tenantId": ""}]
                r = await client.patch(
                    f"{ACCOUNTS_API_BASE_URL}/api/v1/admin/accounts/{uid}",
                    json=patch_body,
                    headers=headers,
                )
                return {"synced": r.status_code < 300, "uid": uid, "statusCode": r.status_code}

            if operation == "delete":
                r = await client.delete(
                    f"{ACCOUNTS_API_BASE_URL}/api/v1/admin/accounts/{uid}",
                    headers=headers,
                )
                return {"synced": r.status_code < 300, "uid": uid, "statusCode": r.status_code}
    except Exception as exc:
        logger.warning("sync_account_to_central(%s, %s) failed: %s", operation, email_norm, exc)
        return {"synced": False, "error": str(exc)[:180]}
    return {"synced": False}


# ---------------------------------------------------------------------------
# Router Factory
# ---------------------------------------------------------------------------


class MfaVerifyPayload(BaseModel):
    mfaChallengeToken: str = Field(..., min_length=6)
    code: str = Field(..., min_length=6, max_length=32)
    identifier: Optional[str] = None
    password: Optional[str] = None


def create_accounts_hub_router(
    get_current_admin_dep: Callable,
    create_mail_session_fn: Callable[[str, str], str],
    spring_login_fn: Callable,
) -> APIRouter:
    router = APIRouter(tags=["Central Accounts Hub (accounts.uyol.app)"])

    @router.get("/mail-api/accounts-hub/health")
    async def accounts_hub_health():
        try:
            async with httpx.AsyncClient(timeout=6.0) as client:
                r = await client.get(
                    f"{ACCOUNTS_API_BASE_URL}/health",
                    headers={"User-Agent": ACCOUNTS_USER_AGENT},
                )
            ok = 200 <= r.status_code < 300
            data = r.json() if ok else {"detail": r.text[:200]}
            return {
                "ok": ok,
                "accountsBaseUrl": ACCOUNTS_API_BASE_URL,
                "serviceKeyConfigured": bool(ACCOUNTS_SERVICE_KEY),
                "upstream": data,
            }
        except Exception as exc:
            return {
                "ok": False,
                "accountsBaseUrl": ACCOUNTS_API_BASE_URL,
                "serviceKeyConfigured": bool(ACCOUNTS_SERVICE_KEY),
                "error": str(exc)[:180],
            }

    @router.post("/mail-api/auth/login/mfa")
    async def unified_login_mfa(payload: MfaVerifyPayload):
        """Completes 2FA/MFA login on accounts.uyol.app and bridges into UYOL session."""
        try:
            resp = await verify_mfa_with_accounts(payload.mfaChallengeToken, payload.code)
        except httpx.RequestError as exc:
            raise HTTPException(status_code=502, detail=f"accounts.uyol.app qoşulma xətası: {exc}")

        try:
            acc_body = resp.json()
        except Exception:
            acc_body = {"detail": resp.text or "MFA doğrulama uğursuz oldu"}

        if resp.status_code >= 400:
            raise HTTPException(
                status_code=resp.status_code,
                detail=acc_body.get("detail") or acc_body.get("message") or "MFA kodu yanlışdır",
            )

        account_data = acc_body.get("account") or {}
        if not has_admin_panel_access(account_data):
            raise HTTPException(status_code=403, detail="Bu hesabın Admin Panel icazəsi yoxdur")

        email_val = normalize_email(account_data.get("email") or "")
        mapped_roles = map_accounts_roles_to_uyol(account_data)
        target_role = "SUPER_ADMIN" if "SUPER_ADMIN" in mapped_roles else "ADMIN"

        mail_session: Optional[str] = None
        mail_email: Optional[str] = None
        if email_val.endswith(f"@{MAIL_DOMAIN}") and payload.password and account_exists(email_val):
            if verify_dms_credentials(email_val, payload.password):
                mail_session = create_mail_session_fn(email_val, payload.password)
                mail_email = email_val

        # Bridge into uyol_db + Spring Boot JWT if password was provided during login flow
        spring_data: Optional[Dict[str, Any]] = None
        if email_val and payload.password:
            try:
                sync_user_from_accounts(
                    email=email_val,
                    plaintext_password=payload.password,
                    first_name=account_data.get("firstName") or "",
                    last_name=account_data.get("lastName") or "",
                    role=target_role,
                    avatar_url=account_data.get("avatarUrl"),
                )
                spring_data = await spring_login_fn(email_val, payload.password)
            except Exception as exc:
                logger.warning("Spring bridge after MFA failed for %s: %s", email_val, exc)

        # Fallback: return accounts.uyol.app token directly if Spring bridge unavailable
        primary_token = (
            spring_data.get("token")
            if isinstance(spring_data, dict) and spring_data.get("token")
            else {
                "accessToken": acc_body.get("accessToken"),
                "refreshToken": acc_body.get("refreshToken"),
            }
        )

        return {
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
        }

    # Public passthroughs for forgot-password / reset-password / accept-invite / refresh / roles
    @router.api_route(
        "/mail-api/accounts-hub/public/{subpath:path}",
        methods=["GET", "POST"],
    )
    async def accounts_hub_public(subpath: str, request: Request):
        clean = (subpath or "").lstrip("/")
        if not any(clean == p.rstrip("/") or clean.startswith(p) for p in ALLOWED_PUBLIC_PREFIXES):
            raise HTTPException(status_code=400, detail=f"İctimai accounts yolu icazəli deyil: /{clean}")

        upstream_url = build_accounts_upstream_url(clean)
        headers: Dict[str, str] = {
            "User-Agent": ACCOUNTS_USER_AGENT,
            "Accept": "application/json",
        }
        if request.method == "POST":
            headers["Content-Type"] = request.headers.get("content-type", "application/json")
        body = await request.body() if request.method == "POST" else None

        try:
            async with httpx.AsyncClient(timeout=35.0) as client:
                resp = await client.request(
                    method=request.method,
                    url=upstream_url,
                    params=list(request.query_params.multi_items()),
                    headers=headers,
                    content=body,
                )
        except httpx.TimeoutException as exc:
            raise HTTPException(status_code=504, detail="accounts.uyol.app sorğusunda vaxt aşımı oldu") from exc
        except httpx.RequestError as exc:
            raise HTTPException(status_code=502, detail=f"accounts.uyol.app əlçatmazdır: {str(exc)[:160]}")

        return Response(
            content=resp.content,
            status_code=resp.status_code,
            media_type=resp.headers.get("content-type", "application/json"),
        )

    # Authenticated central proxy for ALL accounts.uyol.app self-service & admin endpoints
    @router.api_route(
        "/mail-api/accounts-hub/proxy/{subpath:path}",
        methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    )
    async def accounts_hub_proxy(
        subpath: str,
        request: Request,
        _admin=Depends(get_current_admin_dep),
        x_accounts_authorization: Optional[str] = Header(default=None, alias="X-Accounts-Authorization"),
    ):
        upstream_url = build_accounts_upstream_url(subpath)
        fwd_headers: Dict[str, str] = {
            "User-Agent": ACCOUNTS_USER_AGENT,
            "Accept": request.headers.get("accept", "application/json"),
        }
        if x_accounts_authorization:
            fwd_headers["Authorization"] = x_accounts_authorization
        elif ACCOUNTS_SERVICE_KEY and subpath.lstrip("/").startswith("api/v1/admin/"):
            fwd_headers["X-Service-Key"] = ACCOUNTS_SERVICE_KEY
        elif request.headers.get("authorization") and not subpath.lstrip("/").startswith("api/v1/roles"):
            # Fallback to main Authorization header if user is authenticated directly via accounts.uyol.app JWT
            fwd_headers["Authorization"] = request.headers["authorization"]

        ct = request.headers.get("content-type")
        if ct and request.method in ("POST", "PUT", "PATCH"):
            fwd_headers["Content-Type"] = ct

        body = await request.body() if request.method in ("POST", "PUT", "PATCH", "DELETE") else None

        try:
            async with httpx.AsyncClient(timeout=35.0) as client:
                upstream_resp = await client.request(
                    method=request.method,
                    url=upstream_url,
                    params=list(request.query_params.multi_items()),
                    headers=fwd_headers,
                    content=body,
                )
        except httpx.TimeoutException as exc:
            raise HTTPException(status_code=504, detail="accounts.uyol.app sorğusunda vaxt aşımı oldu") from exc
        except httpx.RequestError as exc:
            raise HTTPException(
                status_code=502,
                detail=f"accounts.uyol.app serverinə qoşulmaq mümkün olmadı: {str(exc)[:180]}",
            ) from exc

        return Response(
            content=upstream_resp.content,
            status_code=upstream_resp.status_code,
            media_type=upstream_resp.headers.get("content-type", "application/json"),
        )

    return router
