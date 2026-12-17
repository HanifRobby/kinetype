from fastapi import APIRouter, Response
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse

from kinetype.database import DbSessionDep, utc_now
from kinetype.modules.export import service
from kinetype.web_session import VerifiedUserIdDep

router = APIRouter(prefix="/api", tags=["export"])


def attachment(extension: str) -> dict[str, str]:
    filename = f"kinetype-data-{utc_now():%Y-%m-%d}.{extension}"
    return {"Content-Disposition": f'attachment; filename="{filename}"'}


@router.get("/export.json")
def export_json(user_id: VerifiedUserIdDep, db: DbSessionDep) -> JSONResponse:
    data = jsonable_encoder(service.export_data(db, user_id))
    return JSONResponse(data, headers=attachment("json"))


@router.get("/export.csv")
def export_csv(user_id: VerifiedUserIdDep, db: DbSessionDep) -> Response:
    return Response(
        service.export_csv(db, user_id), media_type="text/csv", headers=attachment("csv")
    )
