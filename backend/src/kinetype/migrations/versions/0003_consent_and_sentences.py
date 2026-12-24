from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

from kinetype.database import UtcDateTime

revision = "0003_consent_and_sentences"
down_revision: str | None = "0002_server_side_sessions"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("users", sa.Column("consented_at", UtcDateTime(), nullable=True))
    op.add_column("users", sa.Column("consent_version", sa.String(), nullable=True))
    op.create_table(
        "issued_sentences",
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("purpose", sa.String(), nullable=False),
        sa.Column("sentence_id", sa.Integer(), nullable=False),
        sa.Column("issued_at", UtcDateTime(), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["sentence_id"], ["sentences.id"]),
        sa.PrimaryKeyConstraint("user_id", "purpose"),
    )


def downgrade() -> None:
    op.drop_table("issued_sentences")
    op.drop_column("users", "consent_version")
    op.drop_column("users", "consented_at")
