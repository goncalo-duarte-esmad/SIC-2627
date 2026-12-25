#!/bin/bash
# Cria uma base e um utilizador por serviço, com as passwords dos Docker secrets.
# No MySQL único corre através do entrypoint da imagem; no cluster, através do cluster-init.
sql=""
for servico in auth spots bookings inspections; do
  password="$(cat "/run/secrets/db_${servico}_password")"
  sql+="CREATE DATABASE IF NOT EXISTS spotlight_${servico} CHARACTER SET utf8mb4;
CREATE USER IF NOT EXISTS 'spotlight_${servico}'@'%' IDENTIFIED BY '${password}' REQUIRE SSL;
GRANT ALL PRIVILEGES ON spotlight_${servico}.* TO 'spotlight_${servico}'@'%';
"
done
if declare -F docker_process_sql >/dev/null; then
  docker_process_sql <<<"$sql"
else
  printf '%s' "$sql"
fi
