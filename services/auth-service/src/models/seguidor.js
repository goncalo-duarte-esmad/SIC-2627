import { DataTypes } from 'sequelize'
import sequelize from '../config/database.js'

export default sequelize.define('Seguidor', {
  id_utilizador: { type: DataTypes.INTEGER, primaryKey: true },
  id_artista: { type: DataTypes.INTEGER, primaryKey: true },
  data_inicio: { type: DataTypes.DATE, allowNull: false },
})
