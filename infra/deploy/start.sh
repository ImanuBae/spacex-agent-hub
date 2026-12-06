#!/bin/sh
set -eu

service=$1
if [ "$service" = portal ]; then
  cd /app/apps/admin-portal
  exec node /app/node_modules/next/dist/bin/next start --hostname 0.0.0.0 --port 3000
fi
if [ "$service" = demo-seed ]; then
  exec node /app/infra/deploy/seed-demo.mjs
fi

cd "/app/services/$service"
if [ "$service" != gateway ]; then
  npm run db:migrate
fi
umask 077
if [ "$service" = identity ]; then
  printf '%s' "$IAM_PRIVATE_KEY_B64" | base64 -d > /tmp/iam-private.pem
  unset IAM_PRIVATE_KEY_B64
  export IAM_MACHINE_PRIVATE_KEY_FILE=/tmp/iam-private.pem
  node /app/infra/deploy/machine-principals.mjs
  unset ENROLLMENT_SOURCE_SECRET PAYMENT_SOURCE_SECRET NOTIFICATION_SOURCE_SECRET CHANNEL_CLIENT_SECRET REPORTING_SOURCE_CLIENT_SECRET
  unset WORKER_REGISTRATION_SECRET WORKER_ADJUSTMENT_SECRET WORKER_REPORTING_SECRET WORKER_INCIDENT_SECRET WORKER_ERASURE_SECRET
fi
if [ "$service" = automation-bridge ]; then
  printf '%s' "$IAM_PUBLIC_KEY_B64" | base64 -d > /tmp/iam-public.pem
  unset IAM_PUBLIC_KEY_B64
  export AUTOMATION_MACHINE_PUBLIC_KEY_FILE=/tmp/iam-public.pem
fi
exec node dist/index.js
