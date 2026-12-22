import asyncio
from collections.abc import Iterator
from contextlib import contextmanager
from threading import Lock

from fastapi import HTTPException, status
from fastapi.responses import StreamingResponse
from starlette.types import Message, Receive, Scope, Send

SEND_TIMEOUT_S = 60
heavy_job_slot = Lock()


@contextmanager
def heavy_job() -> Iterator[None]:
    if not heavy_job_slot.acquire(blocking=False):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Another replay or download is running. Try again soon.",
        )

    try:
        yield
    finally:
        heavy_job_slot.release()


class HeavyStreamingResponse(StreamingResponse):
    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        async def send_in_time(message: Message) -> None:
            async with asyncio.timeout(SEND_TIMEOUT_S):
                await send(message)

        with heavy_job():
            await super().__call__(scope, receive, send_in_time)
