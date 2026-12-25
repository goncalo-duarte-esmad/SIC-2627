import { DataTypes } from 'sequelize'
import sequelize from '../config/database.js'

// 5 casas decimais (cerca de 1 m): a mesma precisão com que o projeto anterior detetava duplicados.
const coordenada = (campo, digitos) => ({
  type: DataTypes.DECIMAL(digitos, 5),
  allowNull: false,
  get() {
    return Number(this.getDataValue(campo))
  },
})

export const Categoria = sequelize.define('Categoria', {
  categoria_id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  nome_categoria: { type: DataTypes.STRING, allowNull: false },
  ativa: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
})

export const Spot = sequelize.define('Spot', {
  id_spot: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  localizacao: { type: DataTypes.STRING, allowNull: false },
  longitude: coordenada('longitude', 8),
  latitude: coordenada('latitude', 7),
  abertura: { type: DataTypes.TIME, allowNull: false },
  fecho: { type: DataTypes.TIME, allowNull: false },
  ativo: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
})

// Exceções de um spot. Os campos a null seguem a regra global.
export const RegraSpot = sequelize.define('RegraSpot', {
  id_spot: { type: DataTypes.INTEGER, primaryKey: true },
  ruido_max_db: { type: DataTypes.INTEGER },
  duracao_max_min: { type: DataTypes.INTEGER },
  observacoes: { type: DataTypes.STRING(500) },
})

// Sem linhas para um spot, todas as categorias são permitidas.
export const SpotCategoria = sequelize.define('SpotCategoria', {
  id_spot: { type: DataTypes.INTEGER, primaryKey: true },
  categoria_id: { type: DataTypes.INTEGER, primaryKey: true },
})

// Uma única linha (id 1), criada pela migração.
export const RegraGlobal = sequelize.define('RegraGlobal', {
  id: { type: DataTypes.INTEGER, primaryKey: true },
  ruido_max_db: { type: DataTypes.INTEGER, allowNull: false },
  duracao_min_min: { type: DataTypes.INTEGER, allowNull: false },
  duracao_max_min: { type: DataTypes.INTEGER, allowNull: false },
  antecedencia_reserva_horas: { type: DataTypes.INTEGER, allowNull: false },
})

export { sequelize }
