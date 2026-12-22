from urllib.parse import urlsplit

from fastapi import Request, status
from fastapi.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

UNSAFE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}
OWN_FETCH_SITES = {"same-origin", "none"}


def is_from_another_origin(request: Request) -> bool:
    fetch_site = request.headers.get("sec-fetch-site")
    if fetch_site is not None:
        return fetch_site not in OWN_FETCH_SITES

    origin = request.headers.get("origin")
    return origin is not None and urlsplit(origin).netloc != request.headers.get("host")


class RefuseOtherOrigins:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        is_unsafe = scope["type"] == "http" and scope["method"] in UNSAFE_METHODS
        if is_unsafe and is_from_another_origin(Request(scope)):
            refusal = JSONResponse(
                {"detail": "Requests from other sites are not allowed"},
                status_code=status.HTTP_403_FORBIDDEN,
            )
            await refusal(scope, receive, send)
            return

        await self.app(scope, receive, send)
