from fastapi import APIRouter

from kinetype.database import DbSessionDep, utc_now
from kinetype.heavy_jobs import HeavyStreamingResponse
from kinetype.modules.export import service
from kinetype.web_session import VerifiedUserIdDep

router = APIRouter(prefix="/api", tags=["export"])


def attachment(extension: str) -> dict[str, str]:
    filename = f"kinetype-data-{utc_now():%Y-%m-%d}.{extension}"
    return {"Content-Disposition": f'attachment; filename="{filename}"'}


@router.get("/export.json", response_class=HeavyStreamingResponse)
def export_json(user_id: VerifiedUserIdDep, db: DbSessionDep) -> HeavyStreamingResponse:
    return HeavyStreamingResponse(
        service.export_json(db, user_id),
        media_type="application/json",
        headers=attachment("json"),
    )


@router.get("/export.csv", response_class=HeavyStreamingResponse)
def export_csv(user_id: VerifiedUserIdDep, db: DbSessionDep) -> HeavyStreamingResponse:
    return HeavyStreamingResponse(
        service.export_csv(db, user_id), media_type="text/csv", headers=attachment("csv")
    )
