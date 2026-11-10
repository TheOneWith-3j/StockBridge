#!/bin/sh
set -eu

registry_urls="${REGISTRY_URLS:-http://localhost:4000,http://localhost:4001}"
api_mode="${API_MODE:-live}"
urls_json=$(printf '%s' "$registry_urls" | awk -v RS=',' 'BEGIN { printf "[" } { if (NR > 1) printf ","; printf "\"%s\"", $0 } END { printf "]" }')

cat > /usr/share/nginx/html/config.js <<EOF
window.__CONFIG__ = { registryUrls: $urls_json, apiMode: "$api_mode" };
EOF
