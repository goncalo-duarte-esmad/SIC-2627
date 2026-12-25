import { DataTypes } from 'sequelize'

const fk = (model, key, onDelete) => ({ references: { model, key }, onUpdate: 'CASCADE', onDelete })

export async function up({ context: qi }) {
  await qi.createTable('Artista', {
    id_artista: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    numero_licenca: { type: DataTypes.STRING, allowNull: false, unique: true },
    validade_licenca: { type: DataTypes.DATEONLY, allowNull: false },
    categoria_id: { type: DataTypes.INTEGER, allowNull: false },
    estado_licenca: {
      type: DataTypes.ENUM('pendente', 'aprovada', 'rejeitada', 'revogada'),
      allowNull: false,
      defaultValue: 'pendente',
    },
    motivo_estado: { type: DataTypes.STRING },
    suspensa_ate: { type: DataTypes.DATEONLY },
  })
  await qi.createTable('Utilizador', {
    id_utilizador: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    email: { type: DataTypes.STRING, allowNull: false, unique: true },
    password: { type: DataTypes.STRING, allowNull: false },
    tipo: { type: DataTypes.ENUM('artista', 'utilizador', 'admin', 'fiscal'), allowNull: false },
    data_registo: { type: DataTypes.DATE, allowNull: false },
    nome_utilizador: { type: DataTypes.STRING, allowNull: false, unique: true },
    numero_telemovel: { type: DataTypes.STRING, unique: true },
    id_artista: { type: DataTypes.INTEGER, unique: true, ...fk('Artista', 'id_artista', 'SET NULL') },
  })
  await qi.createTable('Seguidor', {
    id_utilizador: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      ...fk('Utilizador', 'id_utilizador', 'CASCADE'),
    },
    id_artista: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      ...fk('Artista', 'id_artista', 'CASCADE'),
    },
    data_inicio: { type: DataTypes.DATE, allowNull: false },
  })
}

export async function down({ context: qi }) {
  await qi.dropTable('Seguidor')
  await qi.dropTable('Utilizador')
  await qi.dropTable('Artista')
}
