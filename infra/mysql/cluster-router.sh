#!/bin/bash
# Arranca o router a partir de qualquer nó que esteja no cluster, para não depender de um em especial.
export MYSQL_USER=root MYSQL_PASSWORD_FILE=/run/secrets/db_root_password MYSQL_PORT=3306
export MYSQL_INNODB_CLUSTER_MEMBERS=2 # basta a maioria
# PASSTHROUGH: o TLS vai do serviço ao MySQL, com o certificado assinado pela nossa CA.
# A porta de rw-split não aceita PASSTHROUGH e não é usada: os serviços ligam-se sempre ao primário.
export MYSQL_ROUTER_BOOTSTRAP_EXTRA_OPTIONS='--conf-base-port=3306 --disable-rw-split --client-ssl-mode=PASSTHROUGH --server-ssl-mode=AS_CLIENT'

for no in mysql-1 mysql-2 mysql-3; do
  online="$(MYSQL_PWD="$(cat "$MYSQL_PASSWORD_FILE")" mysql --connect-timeout=3 -h "$no" -uroot -Nse \
    "SELECT COUNT(*) FROM performance_schema.replication_group_members WHERE MEMBER_STATE = 'ONLINE'")"
  if [ "${online:-0}" -ge 2 ]; then
    MYSQL_HOST="$no" exec /run.sh mysqlrouter
  fi
done
echo 'O cluster ainda não tem maioria.'
exit 1
