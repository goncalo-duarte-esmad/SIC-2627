"""Tabelas iniciais."""

import sqlalchemy as sa
from alembic import op

revision = "001"
down_revision = None


def upgrade() -> None:
    op.create_table(
        "Fiscalizacao",
        sa.Column("id_fiscalizacao", sa.Integer, primary_key=True),
        sa.Column("id_spot", sa.Integer, nullable=False, index=True),
        sa.Column("id_artista", sa.Integer, nullable=False, index=True),
        sa.Column("id_fiscal", sa.Integer, nullable=False),
        sa.Column("id_reserva", sa.Integer),
        sa.Column("spot_local", sa.String(255)),
        sa.Column("nome_artista", sa.String(255)),
        sa.Column("data_hora", sa.DateTime, nullable=False, index=True),
        sa.Column(
            "resultado", sa.Enum("conforme", "irregular", "inconclusivo"), nullable=False
        ),
        sa.Column("motivos", sa.JSON, nullable=False),
        sa.Column("ruido_db", sa.Integer),
        sa.Column("observacoes", sa.String(500)),
    )
    op.create_table(
        "Ocorrencia",
        sa.Column("id_ocorrencia", sa.Integer, primary_key=True),
        sa.Column("data_ocorrencia", sa.Date, nullable=False, index=True),
        sa.Column("hora_ocorrencia", sa.Time, nullable=False),
        sa.Column("data_envio", sa.Date, nullable=False),
        sa.Column("local_ocorrencia", sa.String(255), nullable=False),
        sa.Column("descricao_ocorrencia", sa.Text, nullable=False),
        sa.Column(
            "estado_ocorrencia",
            sa.Enum("pendente", "em progresso", "resolvida"),
            nullable=False,
        ),
        sa.Column("id_utilizador", sa.Integer, nullable=False, index=True),
        sa.Column("id_spot", sa.Integer, nullable=False, index=True),
        sa.Column("id_artista", sa.Integer),
        sa.Column("id_fiscalizacao", sa.Integer, sa.ForeignKey("Fiscalizacao.id_fiscalizacao")),
    )
    op.create_table(
        "Penalizacao",
        sa.Column("id_penalizacao", sa.Integer, primary_key=True),
        sa.Column("id_artista", sa.Integer, nullable=False, index=True),
        sa.Column(
            "id_ocorrencia",
            sa.Integer,
            sa.ForeignKey("Ocorrencia.id_ocorrencia", ondelete="SET NULL"),
        ),
        sa.Column("id_utilizador", sa.Integer, nullable=False),
        sa.Column("tipo", sa.Enum("aviso", "suspensao"), nullable=False),
        sa.Column("motivo", sa.String(255), nullable=False),
        sa.Column("suspensa_ate", sa.Date),
        sa.Column(
            "estado", sa.Enum("pendente", "aplicada", "falhada"), nullable=False, index=True
        ),
        sa.Column("criada_em", sa.DateTime, nullable=False),
        sa.Column("proxima_tentativa", sa.DateTime),
    )


def downgrade() -> None:
    for tabela in ("Penalizacao", "Ocorrencia", "Fiscalizacao"):
        op.drop_table(tabela)
