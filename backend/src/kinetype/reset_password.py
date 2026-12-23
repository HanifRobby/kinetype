import argparse
import secrets
import sys

from sqlmodel import Session

from kinetype.app import prepare_database
from kinetype.database import build_engine
from kinetype.modules.identity import service as identity_service
from kinetype.settings import get_settings


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Set a new random password for a user.")
    parser.add_argument("username", help="username whose password to reset")
    arguments = parser.parse_args(argv)

    settings = get_settings()
    engine = build_engine(settings.database_url)
    try:
        if not prepare_database(engine):
            print(
                "The password is not changed in a database from a newer version.",
                file=sys.stderr,
            )
            return 1

        with Session(engine) as db:
            user = identity_service.find_user_by_username(db, arguments.username)
            if user is None or user.id is None:
                print(f"No user '{arguments.username}'.", file=sys.stderr)
                return 1

            new_password = secrets.token_urlsafe(12)
            identity_service.change_password(db, user.id, new_password)
    finally:
        engine.dispose()

    print(f"New password for '{user.username}': {new_password}")
    print(
        "All sessions of this user are ended. After the typing check, "
        "they can choose their own password in Settings."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
