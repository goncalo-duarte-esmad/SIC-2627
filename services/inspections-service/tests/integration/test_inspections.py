from datetime import date, timedelta

import pytest
from conftest import token

fiscal = token("fiscal")
admin = token("admin", sub=1)
ana = token("artista", sub=20, id_artista=1)
rui = token("artista", sub=21, id_artista=2)
hoje = date.today()
FISCALIZAR = {"id_spot": 1, "id_artista": 1}


def fiscalizar(api, **extra):
    return api.post("/api/fiscalizacoes", headers=fiscal, json=FISCALIZAR | extra)


def test_autenticacao_e_perfis(api, outros):
    assert api.get("/api/fiscalizacoes").status_code == 401
    assert api.get("/api/fiscalizacoes", headers=ana).status_code == 403
    assert api.post("/api/fiscalizacoes", headers=admin, json=FISCALIZAR).status_code == 403
    assert api.get("/api/fiscalizacoes", headers=token("admin", exp=1)).status_code == 401
    assert api.get("/api/fiscalizacoes", headers=token("admin", iss="x")).status_code == 401


def test_conforme_e_correlation_id(api, outros):
    r = api.post(
        "/api/fiscalizacoes",
        headers=fiscal | {"X-Correlation-Id": "teste-fiscal-1"},
        json=FISCALIZAR,
    )
    assert r.status_code == 201, r.text
    assert r.json()["data"]["resultado"] == "conforme"
    assert r.json()["data"]["id_reserva"] == 7
    assert r.headers["x-correlation-id"] == "teste-fiscal-1"
    assert len(outros.pedidos) == 3
    assert {p.headers["x-correlation-id"] for p in outros.pedidos} == {"teste-fiscal-1"}
    assert outros.pedidos[0].headers["x-internal-key"] == "chave-interna-de-teste"


def test_irregularidades(api, outros):
    outros.reserva = None
    outros.licenca |= {"valida": False, "motivo": "licenca_expirada"}
    outros.spot["categorias_permitidas"] = [2]
    dados = fiscalizar(api, ruido_db=90).json()["data"]
    assert dados["resultado"] == "irregular"
    assert dados["motivos"] == [
        "licenca_expirada",
        "sem_reserva_ativa",
        "categoria_nao_permitida",
        "ruido_excessivo",
    ]
    outros.licenca = None
    assert "artista_inexistente" in fiscalizar(api).json()["data"]["motivos"]


def test_servico_em_falha_da_inconclusivo(api, outros):
    outros.licenca = "erro"
    r = fiscalizar(api)
    assert r.status_code == 201
    assert r.json()["data"]["resultado"] == "inconclusivo"
    assert r.json()["data"]["motivos"] == ["auth_indisponivel"]


def test_validacao_no_formato_comum(api, outros):
    r = api.post("/api/fiscalizacoes", headers=fiscal, json={"id_spot": "x"})
    assert r.status_code == 400
    assert r.json()["message"] == "Validation failed"
    assert set(r.json()["details"]) == {"id_spot", "id_artista"}
    assert api.get("/api/fiscalizacoes/abc", headers=fiscal).status_code == 400
    assert api.get("/api/nada").json()["message"] == "Endpoint não encontrado"
    outros.spot = None
    assert fiscalizar(api).status_code == 404


def test_fiscalizacao_consultar_e_editar(api, outros):
    id_ = fiscalizar(api).json()["data"]["id_fiscalizacao"]
    url = f"/api/fiscalizacoes/{id_}"
    r = api.patch(url, headers=fiscal, json={"observacoes": "ok", "resultado": "irregular"})
    assert r.json()["data"]["observacoes"] == "ok"
    assert api.get(url, headers=admin).json()["data"]["resultado"] == "conforme"
    lista = api.get("/api/fiscalizacoes?resultado=conforme&id_spot=1", headers=admin)
    assert id_ in [f["id_fiscalizacao"] for f in lista.json()["data"]]
    assert api.get("/api/fiscalizacoes/99999", headers=admin).status_code == 404


def test_ocorrencias_crud(api, outros):
    def criar(quem, **extra):
        corpo = {"id_spot": 1, "descricao_ocorrencia": "Ruído"} | extra
        return api.post("/api/ocorrencias", headers=quem, json=corpo)

    assert criar({}).status_code == 401
    assert criar(ana, descricao_ocorrencia=" ").status_code == 400
    assert criar(ana, data_ocorrencia=str(hoje + timedelta(2))).status_code == 400
    r = criar(ana, id_utilizador=1, estado="resolvida")  # campos do cliente antigo
    assert r.status_code == 201, r.text
    dados = r.json()["data"]
    assert dados["id_utilizador"] == 20
    assert dados["estado_ocorrencia"] == "pendente"
    assert dados["local_ocorrencia"] == "RIBEIRA"

    url = f"/api/ocorrencias/{dados['id_ocorrencia']}"
    assert api.get(url, headers=ana).status_code == 200
    assert api.get(url, headers=rui).status_code == 404
    assert api.get("/api/ocorrencias", headers=rui).json()["data"] == []
    novo = {"estado_ocorrencia": "em progresso"}
    assert api.patch(url, headers=ana, json=novo).status_code == 403
    assert api.patch(url, headers=fiscal, json={}).status_code == 400
    assert api.patch(url, headers=fiscal, json={"estado_ocorrencia": "x"}).status_code == 400
    r = api.patch(url, headers=fiscal, json=novo)
    assert r.json()["data"]["estado_ocorrencia"] == "em progresso"
    assert api.delete(url, headers=fiscal).status_code == 403
    assert api.delete(url, headers=admin).status_code == 200
    assert api.get(url, headers=admin).status_code == 404


def test_ocorrencia_ligada_a_fiscalizacao(api, outros):
    id_ = fiscalizar(api).json()["data"]["id_fiscalizacao"]
    corpo = {"id_spot": 1, "descricao_ocorrencia": "x", "id_fiscalizacao": id_}
    assert api.post("/api/ocorrencias", headers=ana, json=corpo).status_code == 403
    outro_spot = corpo | {"id_spot": 2}
    assert api.post("/api/ocorrencias", headers=fiscal, json=outro_spot).status_code == 400
    r = api.post("/api/ocorrencias", headers=fiscal, json=corpo)
    assert r.json()["data"]["id_artista"] == 1


def penalizar(api, **extra):
    corpo = {
        "id_artista": 1,
        "tipo": "suspensao",
        "motivo": "Sem reserva",
        "suspensa_ate": str(hoje + timedelta(7)),
    } | extra
    return api.post("/api/penalizacoes", headers=fiscal, json=corpo)


def test_suspensao_aplicada(api, outros):
    r = penalizar(api)
    assert r.status_code == 201, r.text
    assert r.json()["data"]["estado"] == "aplicada"
    assert [p.method for p in outros.pedidos] == ["PUT", "POST"]
    id_ = r.json()["data"]["id_penalizacao"]
    assert api.get(f"/api/penalizacoes/{id_}", headers=ana).status_code == 200
    assert api.get(f"/api/penalizacoes/{id_}", headers=rui).status_code == 404
    assert api.get("/api/penalizacoes?id_artista=1", headers=rui).json()["data"] == []


@pytest.mark.parametrize(
    "extra",
    [
        {"suspensa_ate": None},
        {"suspensa_ate": str(hoje - timedelta(2))},
        {"tipo": "aviso"},
        {"tipo": "coima"},
        {"motivo": ""},
    ],
)
def test_penalizacao_invalida(api, outros, extra):
    assert penalizar(api, **extra).status_code == 400
    assert outros.pedidos == []


def test_aviso_nao_suspende_e_notificacao_e_acessoria(api, outros):
    outros.notificacao = "erro"
    r = penalizar(api, tipo="aviso", suspensa_ate=None)
    assert r.status_code == 201
    assert r.json()["data"]["estado"] == "aplicada"
    assert all(p.url.path.endswith("/notificacoes") for p in outros.pedidos)


def test_saga_auth_em_baixo_e_recuperacao(api, outros):
    from app.core.database import SessionLocal
    from app.core.dates import agora
    from app.models import Penalizacao
    from app.services import penalizacao_service

    outros.suspensao = "erro"
    r = penalizar(api)
    assert r.status_code == 202
    id_ = r.json()["data"]["id_penalizacao"]
    url = f"/api/penalizacoes/{id_}"

    async def tentar(vencida: bool):
        if vencida:
            async with SessionLocal() as session:
                penalizacao = await session.get(Penalizacao, id_)
                penalizacao.proxima_tentativa = agora() - timedelta(seconds=1)
                await session.commit()
        await penalizacao_service.aplicar_pendentes()

    outros.suspensao = {}
    outros.pedidos.clear()
    api.portal.call(tentar, False)  # ainda reservada por quem a criou
    assert outros.pedidos == []
    api.portal.call(tentar, True)
    assert api.get(url, headers=admin).json()["data"]["estado"] == "aplicada"
    outros.pedidos.clear()
    api.portal.call(tentar, False)  # não volta a aplicar
    assert outros.pedidos == []


def test_suspensao_de_artista_removido(api, outros):
    outros.suspensao = None
    r = penalizar(api)
    assert r.status_code == 201
    assert r.json()["data"]["estado"] == "falhada"


def test_relatorios(api, outros):
    periodo = f"?de={hoje - timedelta(1)}&ate={hoje + timedelta(1)}"
    r = api.get(f"/api/relatorios/fiscalizacao{periodo}", headers=fiscal)
    assert r.status_code == 200, r.text
    assert r.json()["data"]["fiscalizacoes"]["conforme"] >= 1
    assert r.json()["data"]["ocorrencias"]["resolvida"] == 0

    outros.estatisticas = [
        {"id_spot": 5, "spot_local": "X", "ativas": 2, "canceladas": 1, "minutos_reservados": 90}
    ]
    url = f"/api/relatorios/utilizacao{periodo}"
    assert api.get(url, headers=fiscal).status_code == 403
    spots = {s["id_spot"]: s for s in api.get(url, headers=admin).json()["data"]["spots"]}
    assert spots[5]["minutos_reservados"] == 90 and spots[5]["ocorrencias"] == 0
    assert spots[1]["reservas_ativas"] == 0 and spots[1]["ocorrencias"] >= 1

    inverso = f"?de={hoje}&ate={hoje - timedelta(1)}"
    assert api.get(f"/api/relatorios/fiscalizacao{inverso}", headers=admin).status_code == 400
    outros.estatisticas = "erro"
    assert api.get(url, headers=admin).status_code == 503


def test_circuit_breaker(api, outros):
    outros.spot = "erro"
    corpo = {"id_spot": 1, "descricao_ocorrencia": "x"}
    for _ in range(3):
        assert api.post("/api/ocorrencias", headers=ana, json=corpo).status_code == 503
    antes = len(outros.pedidos)
    assert antes == 5
    assert api.post("/api/ocorrencias", headers=ana, json=corpo).status_code == 503
    assert len(outros.pedidos) == antes


def test_openapi(api):
    spec = api.get("/api/fiscalizacoes/openapi.json").json()
    respostas = [op["responses"] for p in spec["paths"].values() for op in p.values()]
    assert len(respostas) == 15
    assert not any("422" in r for r in respostas)
    assert api.get("/api/fiscalizacoes/docs").status_code == 200


def test_migracao_corresponde_aos_modelos(api):
    # Coluna a coluna: o MySQL no Windows guarda os nomes das tabelas em minúsculas,
    # e a comparação automática do Alembic considera-as tabelas diferentes.
    from sqlalchemy import create_engine, inspect

    from app.core.database import Base, database_url

    engine = create_engine(database_url("pymysql"))
    inspector = inspect(engine)
    for tabela in Base.metadata.tables.values():
        reais = {c["name"]: c for c in inspector.get_columns(tabela.name)}
        assert reais.keys() == {c.name for c in tabela.columns}
        for coluna in tabela.columns:
            real = reais[coluna.name]
            assert real["nullable"] == coluna.nullable, coluna
            assert isinstance(real["type"], coluna.type._type_affinity), coluna
            if enums := getattr(coluna.type, "enums", None):
                assert real["type"].enums == enums, coluna
    engine.dispose()
