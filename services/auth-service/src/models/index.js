import sequelize from '../config/database.js'
import Artista from './artista.js'
import Seguidor from './seguidor.js'
import Utilizador from './utilizador.js'

// Sem alias de propósito: a web e o mobile leem as chaves "Artistum" e "Seguidors".
Artista.hasMany(Seguidor, { foreignKey: 'id_artista' })
Artista.hasOne(Utilizador, { foreignKey: 'id_artista' })
Utilizador.belongsTo(Artista, { foreignKey: 'id_artista' })
Utilizador.hasMany(Seguidor, { foreignKey: 'id_utilizador' })
Seguidor.belongsTo(Artista, { foreignKey: 'id_artista' })
Seguidor.belongsTo(Utilizador, { foreignKey: 'id_utilizador' })

export { sequelize, Artista, Seguidor, Utilizador }
