"""Expose FastAPI directly to Vercel's native ASGI runtime."""
from __future__ import annotations

import json
import logging
import sys
from pathlib import Path

SERVER_DIR = Path(__file__).resolve().parents[1] / "server"
if str(SERVER_DIR) not in sys.path:
    sys.path.insert(0, str(SERVER_DIR))

try:
    from app import app as _application
except Exception:
    logging.exception("Vercel entry point could not import the FastAPI application")

    async def _application(scope, receive, send):
        """Return an honest failure without exposing internal errors publicly."""
        if scope["type"] == "lifespan":
            while True:
                message = await receive()
                if message["type"] == "lifespan.startup":
                    await send({"type": "lifespan.startup.complete"})
                elif message["type"] == "lifespan.shutdown":
                    await send({"type": "lifespan.shutdown.complete"})
                    return
        elif scope["type"] == "http":
            body = json.dumps({
                "ok": False,
                "error": "API initialization failed. Check the Vercel function logs.",
            }).encode("utf-8")
            await send({
                "type": "http.response.start",
                "status": 503,
                "headers": [
                    (b"content-type", b"application/json; charset=utf-8"),
                    (b"cache-control", b"no-store"),
                ],
            })
            await send({"type": "http.response.body", "body": body})
        elif scope["type"] == "websocket":
            await send({"type": "websocket.close", "code": 1011})

# Vercel statically detects this module-level export before building the function.
app = _application
