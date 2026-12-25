import { DataTypes } from 'sequelize'
import sequelize from '../config/database.js'

export const TIPOS = ['artista', 'utilizador', 'admin', 'fiscal']

export default sequelize.define('Utilizador', {
  id_utilizador: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  email: { type: DataTypes.STRING, allowNull: false },
  password: { type: DataTypes.STRING, allowNull: false },
  tipo: { type: DataTypes.ENUM(...TIPOS), allowNull: false },
  data_registo: { type: DataTypes.DATE, allowNull: false },
  nome_utilizador: { type: DataTypes.STRING, allowNull: false },
  numero_telemovel: { type: DataTypes.STRING, allowNull: true },
  id_artista: { type: DataTypes.INTEGER, allowNull: true },
})
