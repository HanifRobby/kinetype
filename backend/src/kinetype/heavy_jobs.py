from threading import Lock

from fastapi import HTTPException, status
from fastapi.responses import JSONResponse, StreamingResponse
from starlette.types import Receive, Scope, Send

heavy_job_slot = Lock()
HEAVY_JOB_BUSY = "Another replay or download is running. Try again soon."


def heavy_job_busy() -> HTTPException:
    return HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail=HEAVY_JOB_BUSY)


class HeavyStreamingResponse(StreamingResponse):
    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if not heavy_job_slot.acquire(blocking=False):
            busy = JSONResponse({"detail": HEAVY_JOB_BUSY}, status.HTTP_429_TOO_MANY_REQUESTS)
            await busy(scope, receive, send)
            return

        try:
            await super().__call__(scope, receive, send)
        finally:
            heavy_job_slot.release()
