import { DataTypes } from 'sequelize'
import sequelize from '../config/database.js'

export const ESTADOS = ['ativa', 'cancelada']

// id_spot e id_artista são referências lógicas a outros serviços: não há foreign keys.
export const Reserva = sequelize.define('Reserva', {
  id_reserva: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  id_spot: { type: DataTypes.INTEGER, allowNull: false },
  id_artista: { type: DataTypes.INTEGER, allowNull: false },
  // Cópias do momento da reserva: evitam chamar os outros serviços em cada listagem.
  spot_local: { type: DataTypes.STRING, allowNull: false },
  nome_artista: { type: DataTypes.STRING, allowNull: false },
  data_emissao: { type: DataTypes.DATEONLY, allowNull: false },
  data_evento: { type: DataTypes.DATEONLY, allowNull: false },
  hora_inicio: { type: DataTypes.TIME, allowNull: false },
  hora_fim: { type: DataTypes.TIME, allowNull: false },
  estado: { type: DataTypes.ENUM(...ESTADOS), allowNull: false, defaultValue: 'ativa' },
  cancelada_em: { type: DataTypes.DATE },
  cancelada_por: { type: DataTypes.INTEGER },
  motivo_cancelamento: { type: DataTypes.STRING },
})

// Um registo por cada 30 minutos ocupados. A chave primária é o que impede sobreposições.
export const ReservaBloco = sequelize.define('ReservaBloco', {
  id_spot: { type: DataTypes.INTEGER, primaryKey: true },
  data_evento: { type: DataTypes.DATEONLY, primaryKey: true },
  bloco_inicio: { type: DataTypes.TIME, primaryKey: true },
  id_reserva: { type: DataTypes.INTEGER, allowNull: false },
})

export const Notificacao = sequelize.define('Notificacao', {
  id_notificacao: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  id_artista: { type: DataTypes.INTEGER, allowNull: false },
  tipo: { type: DataTypes.STRING(50), allowNull: false },
  mensagem: { type: DataTypes.STRING(500), allowNull: false },
  lida: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  criada_em: { type: DataTypes.DATE, allowNull: false },
  // Identifica a origem, para que um pedido repetido não crie duas notificações.
  referencia: { type: DataTypes.STRING(100) },
})

export { sequelize }
