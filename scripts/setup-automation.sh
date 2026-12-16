#!/usr/bin/env bash
# Starts n8n and Mailpit, then installs the credentials and workflows.
# Safe to run again: secrets are created once and workflows are overwritten.
# Needs Docker and a running `npx convex dev`.
set -euo pipefail
cd "$(dirname "$0")/.."

ENV_FILE=n8n/.env
compose() { docker compose --env-file "$ENV_FILE" -f n8n/docker-compose.yml "$@"; }

if [[ ! -f "$ENV_FILE" ]]; then
  (
    umask 077
    for name in N8N_ENCRYPTION_KEY N8N_WEBHOOK_SECRET CONVEX_AUTOMATION_SECRET; do
      echo "$name=$(openssl rand -hex 32)"
    done > "$ENV_FILE"
  )
  echo "Created $ENV_FILE with new random secrets."
fi
set -a && source "$ENV_FILE" && set +a

echo "Starting n8n and Mailpit..."
compose up -d --wait

echo "Installing credentials..."
# Piped through stdin, so the secrets never appear in a process list.
node -e '
  const { N8N_WEBHOOK_SECRET, CONVEX_AUTOMATION_SECRET } = process.env;
  process.stdout.write(JSON.stringify([
    { id: "lendloopHmacIn01", name: "LendLoop HMAC (Convex to n8n)", type: "crypto",
      data: { hmacSecret: N8N_WEBHOOK_SECRET } },
    { id: "lendloopHmacOut1", name: "LendLoop HMAC (n8n to Convex)", type: "crypto",
      data: { hmacSecret: CONVEX_AUTOMATION_SECRET } },
    { id: "lendloopSmtp0001", name: "LendLoop SMTP", type: "smtp",
      data: { user: "", password: "", host: "mailpit", port: 1025, secure: false, disableStartTls: true } },
  ]));
' | compose exec -T n8n sh -c '
  umask 077 && trap "rm -f /tmp/credentials.json" EXIT
  cat > /tmp/credentials.json && n8n import:credentials --input=/tmp/credentials.json'

echo "Installing workflows..."
compose exec -T n8n mkdir -p /tmp/workflows
for file in n8n/workflows/*.json; do
  compose exec -T n8n sh -c "cat > /tmp/workflows/$(basename "$file")" < "$file"
done
compose exec -T n8n n8n import:workflow --separate --input=/tmp/workflows
for id in lendloopConvex01 lendloopErrors01 lendloopNotify01 lendloopRemind01; do
  compose exec -T n8n n8n publish:workflow --id="$id"
done
compose restart n8n # published workflows become active on start
compose up -d --wait

echo "Configuring Convex..."
npx convex env set N8N_WEBHOOK_URL "${N8N_WEBHOOK_URL:-http://127.0.0.1:5678/webhook/lendloop-events}"
printf %s "$N8N_WEBHOOK_SECRET" | npx convex env set N8N_WEBHOOK_SECRET
printf %s "$CONVEX_AUTOMATION_SECRET" | npx convex env set CONVEX_AUTOMATION_SECRET

echo
echo "Done. n8n: http://localhost:5678   Email inbox: http://localhost:8025"
