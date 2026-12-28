#!/usr/bin/env bash
# Builds the site the suite runs against, in a DDEV project: the no-code database's open-source edition from its
# official all-in-one image (its web front end, its API, its background workers, its database and its cache in one
# container), as a service of the project, behind the project's web server:
#
#   - https://<project>.ddev.site/                 the site: sign in, the dashboard, the workspaces and their databases
#   - https://<project>.ddev.site/database/...     a table of a database, in one of its views
#   - https://<project>.ddev.site/admin/...        the settings of the instance (staff accounts only)
#
# The site keeps its files and its database in a volume of the project (removed with the project). The site's service
# is capped at SITE_MEMORY (it uses about 1.5 GB with one worker of each kind, more while it sets up its
# database on the first start).
#
# Settings (environment variables, all optional):
#   PROJECT_NAME      the DDEV project name                                          (default baserowsteps)
#   SITE_DIR          the project folder                                             (default a new temporary folder)
#   BASEROW_VERSION   the release of the official image, a tag such as 3.0.2         (default 3.0.2)
#   ACCOUNT_PASSWORD  the password of the accounts below                            (default dD.123123ddd)
#   SITE_MEMORY       the memory cap of the site's container                        (default 2g)   
#   ACCOUNTS_ONLY     1: build nothing, put the accounts and the test data of the site in SITE_DIR back
#   COUNTS_ONLY       1: build nothing, print what the site of SITE_DIR holds (users, workspaces, members, databases,
#                     tables, fields, views, rows)
#   TIDY_ONLY         1: build nothing, remove what a stopped run of the suite may leave (rows, fields, views, tables
#                     and databases named "Webship test ...")
#   START_LOCK        a lock file to hold (flock) around the start of the project, on a machine where other builds
#                     start projects too                                             (default none)
#
# The accounts are configuration: this script makes them through the site's own API (no password is written into the
# project's files), and cucumber.js names them; the features never create or delete one. Each signs in with its email
# address.
#   administrator  (administrator@example.com)  the first account: staff (the instance's settings), admin of "Webship"
#   member         (member@example.com)         a member of the workspace "Webship"
#   non_member     (non_member@example.com)     an account of the site that belongs to no workspace
#
# No hosted service, no account anywhere, nothing that is not in the open-source edition: no licence key, no premium
# or enterprise feature.
set -euo pipefail

PROJECT_NAME="${PROJECT_NAME:-baserowsteps}"
BASEROW_VERSION="${BASEROW_VERSION:-3.0.2}"
ACCOUNT_PASSWORD="${ACCOUNT_PASSWORD:-dD.123123ddd}"
SITE_MEMORY="${SITE_MEMORY:-2g}"
SITE_DIR="${SITE_DIR:-$(mktemp -d)}"
PACK_SITE="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../site" && pwd)"
HOST="${PROJECT_NAME}.ddev.site"
APP_URL="https://${HOST}"

case "$BASEROW_VERSION" in [0-9]*.[0-9]*.[0-9]*) ;; *) echo "BASEROW_VERSION is an image tag such as 3.0.2, not ${BASEROW_VERSION}." >&2; exit 1 ;; esac

# The site's own API, through the project's address; the password on standard input.
site_api() {
  printf '%s\n' "$ACCOUNT_PASSWORD" | python3 "${PACK_SITE}/baserow-site.py" "$1" "$APP_URL"
}

# Wait until the site's API and its web front end answer, from inside the web container. The front end answers only
# for its own address (any other host is taken for a published application of the site), so it is asked with it.
wait_for_site() {
  local attempt
  for attempt in $(seq 1 300); do
    if ddev exec "curl -fsS http://baserow/api/_health/" < /dev/null > /dev/null 2>&1 \
      && ddev exec "curl -fsS -o /dev/null -H 'Host: ${HOST}' http://baserow/login" < /dev/null > /dev/null 2>&1; then
      return 0
    fi
    # A first start that fails stops the whole container (its process manager stops every process when one fails):
    # say so at once, with its log, instead of waiting out the attempts.
    if [ "$(docker inspect -f '{{.State.Running}}' "ddev-${PROJECT_NAME}-baserow" 2> /dev/null)" != "true" ]; then
      echo "The site's container stopped before the site came up; the end of its log:" >&2
      ddev logs -s baserow --tail 80 < /dev/null >&2 || true
      return 1
    fi
    sleep 3
  done
  echo "The site did not come up; the end of its log:" >&2
  ddev logs -s baserow --tail 80 < /dev/null >&2 || true
  return 1
}

mkdir -p "$SITE_DIR"
cd "$SITE_DIR"

if [ "${COUNTS_ONLY:-}" = "1" ]; then
  site_api counts
  exit 0
fi

if [ "${TIDY_ONLY:-}" = "1" ]; then
  site_api tidy
  exit 0
fi

if [ "${ACCOUNTS_ONLY:-}" = "1" ]; then
  site_api accounts
  exit 0
fi

# A project of this name from an earlier build goes first, with its containers and volumes.
if ddev describe "$PROJECT_NAME" > /dev/null 2>&1; then
  ddev delete -Oy "$PROJECT_NAME" < /dev/null
fi
rm -rf .ddev public

# A generic project whose web server sends every request to the site's container: no database container of the
# container tool's own (the image carries its database), Node.js 24 for a test suite run in the web container.
mkdir -p public
ddev config --project-type=generic --webserver-type=nginx-fpm --docroot=public --project-name="$PROJECT_NAME" \
  --omit-containers=db --nodejs-version=24 < /dev/null

# A key of the site's own, new for each build (it signs the sessions).
SECRET_KEY="$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')"
cat > .ddev/docker-compose.baserow.yaml <<YAMLEOF
## The no-code database of this project (its open-source edition, ${BASEROW_VERSION}), all in one container. The
## project's web server sends every request to it (.ddev/nginx_full/nginx-site.conf). Its files and its database are
## in a volume of the project. Written by the build script; build again rather than editing by hand.
services:
  baserow:
    container_name: ddev-\${DDEV_SITENAME}-baserow
    image: baserow/baserow:${BASEROW_VERSION}
    restart: "no"
    mem_limit: ${SITE_MEMORY}
    # The image's own health check fails until the first start has set up the database (minutes): the build waits on
    # the site's API instead (wait_for_site), so the container tool does not give up on the project first.
    healthcheck:
      disable: true
    labels:
      com.ddev.site-name: \${DDEV_SITENAME}
      com.ddev.approot: \${DDEV_APPROOT}
    environment:
      - BASEROW_PUBLIC_URL=${APP_URL}
      - SECRET_KEY=${SECRET_KEY}
      - BASEROW_AMOUNT_OF_WORKERS=1
      - BASEROW_AMOUNT_OF_GUNICORN_WORKERS=1
      - BASEROW_RUN_MINIMAL=yes
      # No templates: on the first start a worker would import them (about 170) while the database is still being set
      # up, and both make the same content types, so the set-up can fail on a duplicate key and stop the container.
      # The suite uses no template.
      - BASEROW_TRIGGER_SYNC_TEMPLATES_AFTER_MIGRATION=false
      - BASEROW_ENABLE_OTEL=false
      - BASEROW_DISABLE_PUBLIC_URL_CHECK=yes
      # The build asks the site by its service name from the web container: a host the site must accept.
      - BASEROW_EXTRA_ALLOWED_HOSTS=baserow
      - DISABLE_ANONYMOUS_PUBLIC_VIEW_WS_CONNECTIONS=false
      - TZ=UTC
    expose:
      - "80"
    volumes:
      - baserow-data:/baserow/data
volumes:
  baserow-data:
    name: ddev-\${DDEV_SITENAME}-baserow-data
YAMLEOF

mkdir -p .ddev/nginx_full
cat > .ddev/nginx_full/nginx-site.conf <<'NGINXEOF'
# The whole site is the no-code database's container (the baserow service); the web server only passes requests on,
# with the upgrade its live connection (a websocket) needs. Written by the build script of the step pack.
map $http_upgrade $connection_upgrade {
    default upgrade;
    '' close;
}
server {
    listen 80 default_server;
    listen 443 ssl default_server;
    ssl_certificate /etc/ssl/certs/master.crt;
    ssl_certificate_key /etc/ssl/certs/master.key;
    client_max_body_size 150m;
    # The container tool's own health check of the web container asks for its PHP status page: answered here.
    location ~ ^/(phpstatus|ping)$ {
        access_log off;
        fastcgi_pass unix:/run/php-fpm.sock;
        include fastcgi_params;
        fastcgi_param SCRIPT_FILENAME $fastcgi_script_name;
    }
    location / {
        proxy_pass http://baserow:80;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_set_header X-Forwarded-Host $host;
        proxy_set_header X-Forwarded-Proto $http_x_forwarded_proto;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_read_timeout 300s;
        proxy_buffering off;
    }
}
NGINXEOF

if [ -n "${START_LOCK:-}" ]; then
  flock -x "$START_LOCK" ddev start -y < /dev/null
else
  ddev start -y < /dev/null
fi
echo "Waiting for the site (${BASEROW_VERSION}): it sets up its database on the first start."
wait_for_site

echo "Making the accounts and the test data through the site's own API."
site_api accounts

if [ -n "${GITHUB_ENV:-}" ]; then
  echo "LAUNCH_URL=$APP_URL" >> "$GITHUB_ENV"
fi
VERSION="$(ddev exec "curl -fsS http://baserow/api/settings/" < /dev/null 2>/dev/null | python3 -c 'import json,sys; print(json.load(sys.stdin).get("version",""))' 2>/dev/null || true)"
echo "Built the no-code database ${VERSION:-${BASEROW_VERSION}} at ${APP_URL}"
