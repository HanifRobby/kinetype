import argparse
import sys

from sqlmodel import Session

from kinetype.app import prepare_database
from kinetype.database import build_engine
from kinetype.modules.demo import service as demo_service
from kinetype.settings import get_settings


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Create a demo user with a built profile.")
    parser.add_argument("--reset", action="store_true", help="replace the demo user if it exists")
    arguments = parser.parse_args(argv)

    settings = get_settings()
    if settings.public:
        print("The demo user is not created when KINETYPE_PUBLIC is on.", file=sys.stderr)
        return 1

    engine = build_engine(settings.database_url)
    if not prepare_database(engine):
        print("The demo user is not created in a database from a newer version.", file=sys.stderr)
        return 1

    with Session(engine) as db:
        try:
            demo_service.seed_demo_user(db, reset=arguments.reset)
        except demo_service.DemoUserExistsError:
            print(
                f"User '{demo_service.DEMO_USERNAME}' already exists. Use --reset to replace it.",
                file=sys.stderr,
            )
            return 1

    print(
        f"Demo user ready. Sign in as '{demo_service.DEMO_USERNAME}' with password "
        f"'{demo_service.DEMO_PASSWORD}'."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
