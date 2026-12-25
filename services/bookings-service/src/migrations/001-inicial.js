import { DataTypes } from 'sequelize'

const id = { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true }
const inteiro = { type: DataTypes.INTEGER, allowNull: false }
const texto = { type: DataTypes.STRING, allowNull: false }
const data = { type: DataTypes.DATEONLY, allowNull: false }
const hora = { type: DataTypes.TIME, allowNull: false }

export async function up({ context: qi }) {
  await qi.createTable('Reserva', {
    id_reserva: id,
    id_spot: inteiro,
    id_artista: inteiro,
    spot_local: texto,
    nome_artista: texto,
    data_emissao: data,
    data_evento: data,
    hora_inicio: hora,
    hora_fim: hora,
    estado: { type: DataTypes.ENUM('ativa', 'cancelada'), allowNull: false, defaultValue: 'ativa' },
    cancelada_em: { type: DataTypes.DATE },
    cancelada_por: { type: DataTypes.INTEGER },
    motivo_cancelamento: { type: DataTypes.STRING },
  })
  await qi.addIndex('Reserva', ['id_spot', 'data_evento'])
  await qi.addIndex('Reserva', ['id_artista', 'data_evento'])
  await qi.createTable('ReservaBloco', {
    id_spot: { type: DataTypes.INTEGER, primaryKey: true },
    data_evento: { type: DataTypes.DATEONLY, primaryKey: true },
    bloco_inicio: { type: DataTypes.TIME, primaryKey: true },
    id_reserva: {
      ...inteiro,
      references: { model: 'Reserva', key: 'id_reserva' },
      onUpdate: 'CASCADE',
      onDelete: 'CASCADE',
    },
  })
  await qi.createTable('Notificacao', {
    id_notificacao: id,
    id_artista: inteiro,
    tipo: { type: DataTypes.STRING(50), allowNull: false },
    mensagem: { type: DataTypes.STRING(500), allowNull: false },
    lida: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    criada_em: { type: DataTypes.DATE, allowNull: false },
    referencia: { type: DataTypes.STRING(100), unique: true },
  })
  await qi.addIndex('Notificacao', ['id_artista'])
}

export async function down({ context: qi }) {
  for (const t of ['Notificacao', 'ReservaBloco', 'Reserva']) await qi.dropTable(t)
}
