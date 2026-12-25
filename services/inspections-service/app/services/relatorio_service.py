from datetime import datetime, time

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.clients import servicos
from app.models import Fiscalizacao, Ocorrencia, Penalizacao
from app.models.enums import EstadoOcorrencia, Resultado, TipoPenalizacao
from app.schemas.relatorio import Periodo, RelatorioFiscalizacao, RelatorioUtilizacao, UtilizacaoSpot


def dias(coluna, p: Periodo):
    """Filtro para colunas DATETIME: inclui o último dia por inteiro."""
    return coluna.between(
        datetime.combine(p.de, time.min), datetime.combine(p.ate, time(23, 59, 59))
    )


async def _contar(session: AsyncSession, coluna, filtro, valores) -> dict[str, int]:
    linhas = await session.execute(select(coluna, func.count()).where(filtro).group_by(coluna))
    totais = {valor.value: 0 for valor in valores}
    return totais | {chave.value: total for chave, total in linhas}


async def fiscalizacao(session: AsyncSession, p: Periodo) -> RelatorioFiscalizacao:
    return RelatorioFiscalizacao(
        periodo=p,
        fiscalizacoes=await _contar(
            session, Fiscalizacao.resultado, dias(Fiscalizacao.data_hora, p), Resultado
        ),
        ocorrencias=await _contar(
            session,
            Ocorrencia.estado_ocorrencia,
            Ocorrencia.data_ocorrencia.between(p.de, p.ate),
            EstadoOcorrencia,
        ),
        penalizacoes=await _contar(
            session, Penalizacao.tipo, dias(Penalizacao.criada_em, p), TipoPenalizacao
        ),
    )


async def utilizacao(session: AsyncSession, p: Periodo) -> RelatorioUtilizacao:
    """Junta as reservas (bookings-service) com as ocorrências locais, por spot."""
    reservas = {r["id_spot"]: r for r in await servicos.estatisticas_reservas(p.de, p.ate)}
    linhas = await session.execute(
        select(Ocorrencia.id_spot, func.max(Ocorrencia.local_ocorrencia), func.count())
        .where(Ocorrencia.data_ocorrencia.between(p.de, p.ate))
        .group_by(Ocorrencia.id_spot)
    )
    ocorrencias = {id_spot: (local, total) for id_spot, local, total in linhas}

    spots = []
    for id_spot in sorted(reservas.keys() | ocorrencias.keys()):
        r = reservas.get(id_spot, {})
        local, total = ocorrencias.get(id_spot, (None, 0))
        spots.append(
            UtilizacaoSpot(
                id_spot=id_spot,
                spot_local=r.get("spot_local", local),
                reservas_ativas=r.get("ativas", 0),
                reservas_canceladas=r.get("canceladas", 0),
                minutos_reservados=r.get("minutos_reservados", 0),
                ocorrencias=total,
            )
        )
    return RelatorioUtilizacao(periodo=p, spots=spots)
