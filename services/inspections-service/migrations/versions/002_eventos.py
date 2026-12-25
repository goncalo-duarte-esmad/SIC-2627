"""Mensageria: outbox e auditoria."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.mysql import DATETIME

revision = "002"
down_revision = "001"


def upgrade() -> None:
    op.create_table(
        "EventoPendente",
        sa.Column("seq", sa.BigInteger, primary_key=True),
        sa.Column("id_evento", sa.String(36), nullable=False),
        sa.Column("tipo", sa.String(100), nullable=False),
        sa.Column("dados", sa.JSON, nullable=False),
        sa.Column("correlation_id", sa.String(64)),
        sa.Column("ocorrido_em", DATETIME(fsp=3), nullable=False),
    )
    op.create_table(
        "EventoAuditoria",
        sa.Column("id_evento", sa.String(36), primary_key=True),
        sa.Column("tipo", sa.String(100), nullable=False, index=True),
        sa.Column("origem", sa.String(50), nullable=False),
        sa.Column("dados", sa.JSON, nullable=False),
        sa.Column("correlation_id", sa.String(64)),
        sa.Column("ocorrido_em", sa.DateTime, nullable=False, index=True),
    )


def downgrade() -> None:
    op.drop_table("EventoAuditoria")
    op.drop_table("EventoPendente")
