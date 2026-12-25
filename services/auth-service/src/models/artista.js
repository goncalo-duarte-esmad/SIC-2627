import { DataTypes } from 'sequelize'
import sequelize from '../config/database.js'

export const ESTADOS_LICENCA = ['pendente', 'aprovada', 'rejeitada', 'revogada']

export default sequelize.define('Artista', {
  id_artista: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  numero_licenca: { type: DataTypes.STRING, allowNull: false },
  validade_licenca: { type: DataTypes.DATEONLY, allowNull: false },
  // Referência lógica ao spots-service: não existe foreign key entre bases de dados.
  categoria_id: { type: DataTypes.INTEGER, allowNull: false },
  estado_licenca: {
    type: DataTypes.ENUM(...ESTADOS_LICENCA),
    allowNull: false,
    defaultValue: 'pendente',
  },
  motivo_estado: { type: DataTypes.STRING, allowNull: true },
  // Último dia (inclusive) da suspensão; termina sozinha quando a data passa.
  suspensa_ate: { type: DataTypes.DATEONLY, allowNull: true },
})
