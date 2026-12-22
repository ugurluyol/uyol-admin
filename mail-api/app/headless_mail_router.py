"""
U-Yol Headless Mail Server v1.0.0 Proxy Router (https://mail.uyol.app).

Forwards authenticated Admin Panel requests to the central headless mail server
using the user's accounts.uyol.app Bearer JWT (X-Accounts-Authorization) or
optional MAIL_SERVER_API_KEY (X-API-Key).

Note: Domain endpoints (/api/v1/domains*) are intentionally excluded from this router
until domain management is explicitly enabled.
"""

from __future__ import annotations

import asyncio
import logging
from typing import Any, Callable, Dict, Optional

import httpx
from fastapi import APIRouter, Depends, Header, HTTPException, Request, Response

from .config import MAIL_SERVER_API_KEY, MAIL_SERVER_BASE_URL

logger = logging.getLogger("uyol-headless-mail-proxy")

MAIL_PROXY_UA = "UYOL-Admin-Mail-Bridge/1.0 (Mozilla/5.0)"

ALLOWED_MAIL_PREFIXES = (
    "health",
    "ready",
    "api/v1/client-config",
    "api/v1/accounts",
    "api/v1/mailboxes",
    "api/v1/folders",
    "api/v1/labels",
    "api/v1/messages",
    "api/v1/attachments",
    "api/v1/filters",
    "api/v1/webhooks",
    "api/v1/admin/",
)


def build_mail_server_upstream_url(subpath: str, base_url: Optional[str] = None) -> str:
    clean = (subpath or "").lstrip("/")
    if not clean or ".." in clean or "://" in clean or clean.startswith("\\"):
        raise HTTPException(status_code=400, detail="Yanlış mail sorğu yolu")
    if clean == "api/v1/domains" or clean.startswith("api/v1/domains/"):
        raise HTTPException(status_code=403, detail="Domen idarəetməsi hazırda deaktiv edilib")
    if not any(clean == p.rstrip("/") or clean.startswith(p) for p in ALLOWED_MAIL_PREFIXES):
        raise HTTPException(status_code=400, detail=f"İcazəsiz mail endpoint-i: /{clean}")
    root = (base_url or MAIL_SERVER_BASE_URL).rstrip("/")
    return f"{root}/{clean}"


def create_headless_mail_router(get_current_admin_dep: Callable) -> APIRouter:
    router = APIRouter(tags=["Headless Mail Server Proxy (mail.uyol.app)"])

    @router.get("/mail-api/headless/health")
    async def headless_mail_health():
        async def _get(client: httpx.AsyncClient, path: str) -> Dict[str, Any]:
            try:
                r = await client.get(
                    f"{MAIL_SERVER_BASE_URL}/{path}",
                    headers={"User-Agent": MAIL_PROXY_UA},
                )
                return {
                    "ok": 200 <= r.status_code < 300,
                    "statusCode": r.status_code,
                    "data": r.json() if "application/json" in (r.headers.get("content-type") or "") else None,
                }
            except Exception as exc:
                return {"ok": False, "statusCode": 0, "error": str(exc)[:180]}

        async with httpx.AsyncClient(timeout=6.0) as client:
            health_res, ready_res, cfg_res = await asyncio.gather(
                _get(client, "health"),
                _get(client, "ready"),
                _get(client, "api/v1/client-config"),
            )

        return {
            "ok": bool(health_res["ok"] and ready_res["ok"]),
            "mailBaseUrl": MAIL_SERVER_BASE_URL,
            "apiKeyConfigured": bool(MAIL_SERVER_API_KEY),
            "health": health_res.get("data"),
            "ready": ready_res.get("data"),
            "clientConfig": cfg_res.get("data"),
        }

    @router.api_route(
        "/mail-api/headless/proxy/{subpath:path}",
        methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    )
    async def headless_mail_proxy(
        subpath: str,
        request: Request,
        _admin=Depends(get_current_admin_dep),
        x_accounts_authorization: Optional[str] = Header(default=None, alias="X-Accounts-Authorization"),
    ):
        upstream_url = build_mail_server_upstream_url(subpath)
        fwd_headers: Dict[str, str] = {
            "User-Agent": MAIL_PROXY_UA,
            "Accept": request.headers.get("accept", "*/*"),
        }

        if x_accounts_authorization:
            fwd_headers["Authorization"] = x_accounts_authorization
        elif MAIL_SERVER_API_KEY:
            fwd_headers["X-API-Key"] = MAIL_SERVER_API_KEY
        elif request.headers.get("authorization"):
            fwd_headers["Authorization"] = request.headers["authorization"]

        ct = request.headers.get("content-type")
        if ct and request.method in ("POST", "PUT", "PATCH", "DELETE"):
            fwd_headers["Content-Type"] = ct

        body = await request.body() if request.method in ("POST", "PUT", "PATCH", "DELETE") else None
        timeout = 60.0 if subpath.lstrip("/").startswith("api/v1/attachments") else 25.0

        try:
            async with httpx.AsyncClient(timeout=timeout, follow_redirects=True) as client:
                upstream_resp = await client.request(
                    method=request.method,
                    url=upstream_url,
                    params=list(request.query_params.multi_items()),
                    headers=fwd_headers,
                    content=body,
                )
        except httpx.TimeoutException as exc:
            raise HTTPException(
                status_code=504,
                detail="mail.uyol.app sorğusunda vaxt aşımı oldu.",
            ) from exc
        except httpx.RequestError as exc:
            raise HTTPException(
                status_code=502,
                detail=f"mail.uyol.app serverinə qoşulmaq mümkün olmadı: {str(exc)[:180]}",
            ) from exc

        resp_headers: Dict[str, str] = {}
        for h in ("content-disposition", "cache-control"):
            val = upstream_resp.headers.get(h)
            if val:
                resp_headers[h.title()] = val

        return Response(
            content=upstream_resp.content,
            status_code=upstream_resp.status_code,
            media_type=upstream_resp.headers.get("content-type", "application/json"),
            headers=resp_headers,
        )

    return router
