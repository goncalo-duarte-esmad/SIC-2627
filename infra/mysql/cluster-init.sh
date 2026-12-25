#!/bin/bash
# Pode repetir-se: o que já existe fica como está.
set -euo pipefail
MYSQL_PWD="$(cat /run/secrets/db_root_password)"
export MYSQL_PWD

for n in 1 2 3; do
  mysqladmin ping -h "mysql-$n" -uroot --silent || { echo "mysql-$n ainda não responde"; exit 1; }
done
mysqlsh --no-wizard --js --file /cluster/cluster.js

primario="$(mysql -h mysql-1 -uroot -Nse "SELECT MEMBER_HOST
  FROM performance_schema.replication_group_members WHERE MEMBER_ROLE = 'PRIMARY'")"
bash /cluster/criar-bases.sh | mysql -h "$primario" -uroot
echo "Cluster pronto; primário: $primario"
