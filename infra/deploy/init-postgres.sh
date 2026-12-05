#!/bin/bash
set -euo pipefail

for database in identity org catalog class_schedule crm conversation enrollment payment notification automation_bridge reporting n8n; do
  key="DB_${database^^}_PASSWORD"
  psql -X -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
    --set=database="$database" --set=password="${!key:?missing database password}" <<'SQL'
CREATE ROLE :"database" LOGIN PASSWORD :'password';
CREATE DATABASE :"database" OWNER :"database";
REVOKE CONNECT ON DATABASE :"database" FROM PUBLIC;
SQL
done
