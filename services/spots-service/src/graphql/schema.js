import DataLoader from 'dataloader'
import { GraphQLError, buildSchema } from 'graphql'
import * as categoriaService from '../services/categoria.service.js'
import * as regraService from '../services/regra.service.js'
import * as spotService from '../services/spot.service.js'

// Só leitura; as escritas fazem-se por REST. O schema não tem ciclos, por isso a profundidade é limitada.
export const schema = buildSchema(`
  type Query {
    "Spots ativos. Para o mapa, pede só as coordenadas."
    spots: [Spot!]!
    "Um spot, ou null se não existir."
    spot(id_spot: Int!): Spot
    categorias: [Categoria!]!
    regrasGlobais: RegrasGlobais!
  }
  type Spot {
    id_spot: Int!
    localizacao: String!
    latitude: Float!
    longitude: Float!
    ativo: Boolean!
    abertura: String!
    fecho: String!
    "Regras em vigor no spot. Só são consultadas à base de dados se forem pedidas."
    regras: Regras!
  }
  type Regras {
    ruido_max_db: Int!
    duracao_min_min: Int!
    duracao_max_min: Int!
    antecedencia_reserva_horas: Int!
    observacoes: String
    "Lista vazia: todas as categorias são permitidas."
    categorias_permitidas: [Int!]!
  }
  type RegrasGlobais {
    ruido_max_db: Int!
    duracao_min_min: Int!
    duracao_max_min: Int!
    antecedencia_reserva_horas: Int!
  }
  type Categoria {
    categoria_id: Int!
    nome_categoria: String!
  }
`)

const comRegras = (spot, { regras }) => ({
  ...spot.toJSON(),
  regras: () => regras.load(spot.id_spot),
})

export const rootValue = {
  spots: async (_args, contexto) =>
    (await spotService.listar()).map((spot) => comRegras(spot, contexto)),
  spot: async ({ id_spot }, contexto) => {
    try {
      return comRegras(await spotService.obter(id_spot), contexto)
    } catch (error) {
      if (error.status === 404) return null
      throw error
    }
  },
  categorias: () => categoriaService.listar(),
  regrasGlobais: () => regraService.obterGlobal(),
}

// Um loader por pedido: junta as regras de todos os spots numa só ida à base de dados.
export const criarContexto = () => ({ regras: new DataLoader(regraService.efetivasDe) })

// Erros internos ficam no log; o cliente recebe uma mensagem genérica.
export const criarFormatError = (logger) => (error) => {
  if (error instanceof GraphQLError && !error.originalError) return error
  logger.error({ err: error.originalError ?? error }, 'erro no GraphQL')
  return new GraphQLError('Ocorreu um erro interno.', { path: error.path })
}
