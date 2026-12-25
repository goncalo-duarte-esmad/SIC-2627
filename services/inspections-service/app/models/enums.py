from enum import StrEnum


class Resultado(StrEnum):
    conforme = "conforme"
    irregular = "irregular"
    inconclusivo = "inconclusivo"


class EstadoOcorrencia(StrEnum):
    pendente = "pendente"
    em_progresso = "em progresso"
    resolvida = "resolvida"


class TipoPenalizacao(StrEnum):
    aviso = "aviso"
    suspensao = "suspensao"


class EstadoPenalizacao(StrEnum):
    pendente = "pendente"
    aplicada = "aplicada"
    falhada = "falhada"
