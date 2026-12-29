"""FastAPI application for Aether Pantry."""

import json
import os
import sqlite3
from contextlib import asynccontextmanager
from pathlib import Path
from urllib.parse import urlsplit

from fastapi import FastAPI, Request
from fastapi.responses import HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.base import BaseHTTPMiddleware

from pantry import __version__
from pantry.core import init_db, migrate_db
from pantry.api.routes import (
    categories_router,
    products_router,
    grocery_list_router,
    checklists_router,
    vacation_router,
)

# In the container, PANTRY_STATIC_DIR and PANTRY_TEMPLATE_DIR are set to
# explicit fixed paths by the Dockerfile. Locally, fall back relative to this file.
_THIS_DIR = Path(__file__).parent.parent  # pantry/
_STATIC_DIR = Path(os.environ.get("PANTRY_STATIC_DIR", _THIS_DIR / "web" / "static"))
_TEMPLATE_DIR = Path(os.environ.get("PANTRY_TEMPLATE_DIR", _THIS_DIR / "web" / "templates"))


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifespan handler."""
    init_db()
    migrate_db()
    yield


class IngressMiddleware(BaseHTTPMiddleware):
    """Propagates HA's X-Ingress-Path header into the ASGI root_path.

    When accessed through Home Assistant ingress (including via Nabu Casa),
    HA strips its own prefix and sets X-Ingress-Path so the app can generate
    correct absolute URLs. Without this, redirects and OpenAPI docs break.
    """

    async def dispatch(self, request: Request, call_next):
        ingress_path = request.headers.get("x-ingress-path", "")
        if ingress_path:
            request.scope["root_path"] = ingress_path
            # The path has to include root_path, or the static files give a 404
            request.scope["path"] = ingress_path + request.scope["path"]
        return await call_next(request)


class SameSiteMiddleware(BaseHTTPMiddleware):
    """Refuses changes that another website sends through someone's browser.

    The API has no login. Browsers name the sending page in the Origin header,
    also for requests they send without asking first. Requests without one, such
    as those from Home Assistant's server, don't come from a web page.
    """

    async def dispatch(self, request: Request, call_next):
        if request.method not in ("GET", "HEAD", "OPTIONS") and self._from_other_site(request.headers):
            return JSONResponse({"detail": "Other websites can't make changes here"}, status_code=403)
        return await call_next(request)

    @staticmethod
    def _from_other_site(headers) -> bool:
        origin = headers.get("origin")
        # A web page can't set X-Ingress-Path or Sec-Fetch-Site itself
        if not origin or headers.get("x-ingress-path") or headers.get("sec-fetch-site") == "same-origin":
            return False
        own_addresses = {headers.get("host"), headers.get("x-forwarded-host")}
        return urlsplit(origin).netloc not in own_addresses


def create_app() -> FastAPI:
    """Create and configure the FastAPI application."""
    app = FastAPI(
        title="Aether Pantry",
        description="What's low or out at home, so it doesn't have to live in your head.",
        version=__version__,
        lifespan=lifespan,
    )

    app.add_middleware(IngressMiddleware)
    app.add_middleware(SameSiteMiddleware)

    # No CORS headers on purpose: the UI is served from the same address, and
    # the API has no login, so other websites shouldn't be able to read it.

    @app.exception_handler(sqlite3.IntegrityError)
    async def handle_broken_reference(request: Request, exc: sqlite3.IntegrityError):
        # E.g. saving a product in a category that was just deleted elsewhere
        return JSONResponse({"detail": "Something this refers to no longer exists"}, status_code=409)

    # API routes
    app.include_router(categories_router, prefix="/api")
    app.include_router(products_router, prefix="/api")
    app.include_router(grocery_list_router, prefix="/api")
    app.include_router(checklists_router, prefix="/api")
    app.include_router(vacation_router, prefix="/api")

    @app.get("/api/health")
    def health_check():
        return {"status": "ok", "version": __version__}

    # Dynamic PWA manifest - patches start_url and icon paths for ingress.
    # Must be registered BEFORE app.mount("/static", ...) so this route wins.
    @app.get("/static/manifest.json")
    async def serve_manifest(request: Request):
        manifest = json.loads((_STATIC_DIR / "manifest.json").read_text())
        ingress_path = request.headers.get("x-ingress-path", "")
        manifest["start_url"] = f"{ingress_path}/" if ingress_path else "/"
        for icon in manifest.get("icons", []):
            src = icon.get("src", "")
            if src.startswith("/"):
                icon["src"] = f"{ingress_path}{src}" if ingress_path else src
        return JSONResponse(manifest)

    app.mount("/static", StaticFiles(directory=_STATIC_DIR), name="static")

    @app.get("/")
    async def serve_root(request: Request):
        index_path = _TEMPLATE_DIR / "index.html"
        if not index_path.exists():
            return {"message": "Aether Pantry API is running. Web UI not found."}

        ingress_path = request.headers.get("x-ingress-path", "")
        css = (_STATIC_DIR / "css" / "style.css").read_text()
        js = (_STATIC_DIR / "js" / "app.js").read_text()

        html = index_path.read_text()
        html = html.replace(
            '<link rel="stylesheet" href="static/css/style.css">',
            f'<style>\n{css}\n</style>',
        )
        html = html.replace(
            '<script src="static/js/app.js"></script>',
            f'<script>\nwindow.AETHER_PANTRY_BASE = {json.dumps(ingress_path)};\n{js}\n</script>',
        )
        return HTMLResponse(html)

    return app


# Create default app instance
app = create_app()


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8080)
