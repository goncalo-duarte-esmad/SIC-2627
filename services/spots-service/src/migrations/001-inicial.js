import { DataTypes } from 'sequelize'

const id = { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true }
const inteiro = { type: DataTypes.INTEGER, allowNull: false }
const booleano = { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true }
const ref = (model, key) => ({
  type: DataTypes.INTEGER,
  primaryKey: true,
  references: { model, key },
  onUpdate: 'CASCADE',
  onDelete: 'CASCADE',
})

export async function up({ context: qi }) {
  await qi.createTable('Categoria', {
    categoria_id: id,
    nome_categoria: { type: DataTypes.STRING, allowNull: false, unique: true },
    ativa: booleano,
  })
  await qi.createTable('Spot', {
    id_spot: id,
    localizacao: { type: DataTypes.STRING, allowNull: false },
    longitude: { type: DataTypes.DECIMAL(8, 5), allowNull: false },
    latitude: { type: DataTypes.DECIMAL(7, 5), allowNull: false },
    abertura: { type: DataTypes.TIME, allowNull: false },
    fecho: { type: DataTypes.TIME, allowNull: false },
    ativo: booleano,
  })
  await qi.addIndex('Spot', ['latitude', 'longitude'], { unique: true, name: 'coordenadas' })
  await qi.createTable('RegraSpot', {
    id_spot: ref('Spot', 'id_spot'),
    ruido_max_db: { type: DataTypes.INTEGER },
    duracao_max_min: { type: DataTypes.INTEGER },
    observacoes: { type: DataTypes.STRING(500) },
  })
  await qi.createTable('SpotCategoria', {
    id_spot: ref('Spot', 'id_spot'),
    categoria_id: ref('Categoria', 'categoria_id'),
  })
  await qi.createTable('RegraGlobal', {
    id: { type: DataTypes.INTEGER, primaryKey: true },
    ruido_max_db: inteiro,
    duracao_min_min: inteiro,
    duracao_max_min: inteiro,
    antecedencia_reserva_horas: inteiro,
  })
  // Limites do projeto anterior: 30 minutos a 2 horas, com 24 horas de antecedência.
  await qi.bulkInsert('RegraGlobal', [
    {
      id: 1,
      ruido_max_db: 80,
      duracao_min_min: 30,
      duracao_max_min: 120,
      antecedencia_reserva_horas: 24,
    },
  ])
}

export async function down({ context: qi }) {
  for (const t of ['RegraGlobal', 'SpotCategoria', 'RegraSpot', 'Spot', 'Categoria']) {
    await qi.dropTable(t)
  }
}
