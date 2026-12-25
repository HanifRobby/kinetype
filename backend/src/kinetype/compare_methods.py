import argparse
import sys
from pathlib import Path

from sqlalchemy import inspect
from sqlalchemy.exc import SQLAlchemyError
from sqlmodel import Session

from kinetype.database import build_engine, utc_now
from kinetype.modules.identity.consent import CONSENT_VERSION
from kinetype.modules.trained_model import service as trained_model_service
from kinetype.settings import get_settings


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Score every stored check with the trained network and the present method."
    )
    parser.add_argument("weights", type=Path, help="weights file of the network (.npz)")
    arguments = parser.parse_args(argv)

    try:
        weights, digest = trained_model_service.load_weights(arguments.weights)
    except trained_model_service.WeightsError as error:
        print(error, file=sys.stderr)
        return 1

    settings = get_settings()
    engine = build_engine(settings.database_url)
    try:
        if not inspect(engine).has_table("users"):
            print("The database has no KineType tables.", file=sys.stderr)
            return 1

        with Session(engine) as db:
            report = trained_model_service.comparison_report(db, weights, settings.public)
    except SQLAlchemyError:
        print("Cannot read the database.", file=sys.stderr)
        return 1
    finally:
        engine.dispose()

    print(f"weights SHA-256: {digest}")
    print(f"date: {utc_now().date().isoformat()}")
    print(f"consent version: {CONSENT_VERSION}")
    print(*report, sep="\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
