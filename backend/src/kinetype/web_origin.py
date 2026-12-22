from collections.abc import Awaitable, Callable
from urllib.parse import urlsplit

from fastapi import Request, Response, status
from fastapi.responses import JSONResponse

UNSAFE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}
OWN_FETCH_SITES = {"same-origin", "none"}


def is_from_another_origin(request: Request) -> bool:
    fetch_site = request.headers.get("sec-fetch-site")
    if fetch_site is not None:
        return fetch_site not in OWN_FETCH_SITES

    origin = request.headers.get("origin")
    return origin is not None and urlsplit(origin).netloc != request.headers.get("host")


async def refuse_other_origins(
    request: Request, call_next: Callable[[Request], Awaitable[Response]]
) -> Response:
    if request.method in UNSAFE_METHODS and is_from_another_origin(request):
        return JSONResponse(
            {"detail": "Requests from other sites are not allowed"},
            status_code=status.HTTP_403_FORBIDDEN,
        )

    return await call_next(request)
