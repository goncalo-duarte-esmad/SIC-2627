// Corre no MySQL Shell (cluster-init.sh).
const nos = ['mysql-1', 'mysql-2', 'mysql-3'].map((host) => ({
  host,
  port: 3306,
  user: 'root',
  password: os.getenv('MYSQL_PWD'),
}))
// Ao copiar os dados, o MySQL de cada nó termina e é o Swarm que o volta a iniciar.
shell.options['dba.restartWaitTimeout'] = 300

function obterCluster() {
  let existe = false
  for (const no of nos) {
    shell.connect(no)
    try {
      return dba.getCluster()
    } catch (error) {
      const metadados = session
        .runSql("SELECT COUNT(*) FROM information_schema.schemata WHERE schema_name = 'mysql_innodb_cluster_metadata'")
        .fetchOne()[0]
      existe = existe || metadados > 0
    }
  }
  shell.connect(nos[0])
  if (existe) return dba.rebootClusterFromCompleteOutage()
  // 0: um nó suspeito (5 s sem responder) é logo expulso, para eleger outro primário mais depressa.
  return dba.createCluster('spotlight', { expelTimeout: 0 })
}

const cluster = obterCluster()
const membros = cluster.status().defaultReplicaSet.topology
for (const no of nos) {
  const membro = membros[`${no.host}:3306`]
  if (!membro) cluster.addInstance(no, { recoveryMethod: 'clone' })
  else if (membro.status === '(MISSING)') cluster.rejoinInstance(no)
}
