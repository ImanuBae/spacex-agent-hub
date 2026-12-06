#!/bin/bash
set -euo pipefail

for database in identity org catalog class_schedule crm conversation enrollment payment notification automation_bridge reporting n8n; do
  key="DB_${database^^}_PASSWORD"
  psql -Xq -v ON_ERROR_STOP=1 \
    --set=database="$database" --set=password="${!key:?missing database password}" <<'SQL'
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', :'database', :'password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'database')
\gexec
SELECT format('CREATE DATABASE %I OWNER %I', :'database', :'database')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'database')
\gexec
REVOKE CONNECT ON DATABASE :"database" FROM PUBLIC;
SQL
done
