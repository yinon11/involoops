#!/usr/bin/env bash
# =============================================================================
# InvoLoops — one-command self-host install.
#
#   git clone <repo> && cd <repo> && ./install.sh
#
# Asks for two things (app URL and the first admin account); everything else
# — database passwords (owner + restricted runtime role), auth and encryption
# secrets, MinIO credentials, the document-signing RSA key, the PDF-signing
# keystore — is GENERATED, unique to this installation, and written to `.env`
# (chmod 600) and `local-secrets/`. Nothing ships with a default password.
#
# Integrations stay OFF until configured in `.env` later: outbound email
# (SES), Stripe billing, Gmail intake, AI extraction (users can bring their
# own Anthropic key in Settings), and SHAAM/ITA allocation. The ITA one is
# deliberate: issuing legal Israeli tax invoices with allocation numbers
# requires the operator's own software registration with the Tax Authority —
# this installer will not wire a stranger into ours.
#
# Non-interactive use (CI / rehearsal):
#   INSTALL_APP_URL=http://localhost:3055 INSTALL_ADMIN_EMAIL=a@b.c \
#   INSTALL_ADMIN_PASSWORD='...' ./install.sh
#
# Fresh Ubuntu/Debian server: if Docker, the Compose plugin, curl or openssl
# is missing, the script offers to install them with apt (Docker from Docker's
# official repo). Add INSTALL_ASSUME_YES=1 to skip that question.
#
# The result listens on 127.0.0.1:3055. For anything beyond localhost, put a
# TLS reverse proxy in front and re-run with your https URL — this script is
# a quickstart, not a production hardening guide.
# =============================================================================

set -euo pipefail

log()  { printf '\n==> %s\n' "$*"; }
die()  { printf 'ERROR: %s\n' "$*" >&2; exit 1; }

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"

# ---------- Guards -----------------------------------------------------------

[[ -f .env ]] && die ".env already exists — this looks like an installed instance. If an earlier install failed partway and you want to start over (this DELETES its data): docker compose down -v; rm -rf .env local-secrets docker-compose.override.yml; ./install.sh"

# ---------- Preflight: tools -------------------------------------------------
# On a fresh Ubuntu/Debian server, offer to install what is missing (Docker
# Engine + Compose plugin from Docker's official apt repository, plus curl and
# openssl). INSTALL_ASSUME_YES=1 answers yes without asking. Anything else
# (macOS, Fedora, Arch, ...) gets the list of missing tools and a link.

# Run a command as root: directly when we are root, else through sudo.
as_root() {
  if [[ $EUID -eq 0 ]]; then "$@"
  elif command -v sudo >/dev/null 2>&1; then sudo "$@"
  else die "need root to run: $* — re-run as root, or install sudo"
  fi
}

confirm() {
  [[ "${INSTALL_ASSUME_YES:-}" == "1" ]] && return 0
  [[ -t 0 ]] || return 1
  local a; read -r -p "$1 [y/N] " a
  [[ "$a" =~ ^[Yy]([Ee][Ss])?$ ]]
}

# apt-get as root, waiting (up to 10 minutes) instead of failing when another
# apt run holds the lock — on a fresh cloud VM, unattended-upgrades usually
# does for the first minutes after boot.
apt_get() {
  local waited=0
  local holders
  # Match the real update run (/usr/bin/unattended-upgrade), not the
  # always-running unattended-upgrade-shutdown helper, whose process name is
  # also "unattended-upgr".
  while holders="$( { pgrep -x -l 'apt|apt-get|dpkg'; pgrep -f -l '/usr/bin/unattended-upgrade( |$)'; true; } 2>/dev/null \
                     | awk '{print $2"("$1")"}' | sort -u | tr '\n' ' ')" \
        && [[ -n "$holders" ]] && (( waited < 600 )); do
    (( waited == 0 )) && echo "    Waiting for another apt run to finish (on a fresh server: the automatic updates)."
    (( waited % 30 == 0 )) && echo "    ...${waited}s, still running: ${holders}(progress: sudo tail -f /var/log/unattended-upgrades/unattended-upgrades-dpkg.log)"
    sleep 5; waited=$(( waited + 5 ))
  done
  (( waited >= 600 )) && echo "    Still busy after 10 minutes; handing over to apt, which waits up to 10 more."
  as_root apt-get -o DPkg::Lock::Timeout=600 "$@"
}

# Which Docker apt repo matches this OS: "ubuntu" or "debian" (or empty).
docker_repo_os() {
  [[ -r /etc/os-release ]] || return 0
  # shellcheck disable=SC1091
  ( . /etc/os-release
    case " ${ID:-} ${ID_LIKE:-} " in
      *" ubuntu "*) echo ubuntu ;;
      *" debian "*) echo debian ;;
    esac )
}

docker_repo_codename() {
  # shellcheck disable=SC1091
  ( . /etc/os-release; echo "${UBUNTU_CODENAME:-${VERSION_CODENAME:-}}" )
}

# https://docs.docker.com/engine/install/ubuntu/ (and /debian/)
add_docker_apt_repo() {
  local os codename arch
  os="$(docker_repo_os)"; codename="$(docker_repo_codename)"; arch="$(dpkg --print-architecture)"
  [[ -n "$os" && -n "$codename" ]] || die "could not work out the OS release for Docker's apt repo — install Docker by hand: https://docs.docker.com/engine/install/"
  as_root install -m 0755 -d /etc/apt/keyrings
  as_root curl -fsSL "https://download.docker.com/linux/${os}/gpg" -o /etc/apt/keyrings/docker.asc
  as_root chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=${arch} signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/${os} ${codename} stable" \
    | as_root tee /etc/apt/sources.list.d/docker.list >/dev/null
  apt_get update -qq
}

MISSING_PKGS=()
for t in curl openssl; do command -v "$t" >/dev/null 2>&1 || MISSING_PKGS+=("$t"); done
NEED_DOCKER=0; NEED_COMPOSE=0
command -v docker >/dev/null 2>&1 || NEED_DOCKER=1
# 'docker compose version' needs no daemon access, so this works before the
# user is in the docker group.
[[ $NEED_DOCKER == 1 ]] || docker compose version >/dev/null 2>&1 || NEED_COMPOSE=1

if (( ${#MISSING_PKGS[@]} || NEED_DOCKER || NEED_COMPOSE )); then
  WANT=("${MISSING_PKGS[@]}")
  (( NEED_DOCKER ))  && WANT+=("docker")
  (( NEED_DOCKER || NEED_COMPOSE )) && WANT+=("docker-compose-plugin")
  if [[ -z "$(docker_repo_os)" ]] || ! command -v apt-get >/dev/null 2>&1; then
    die "missing tools: ${WANT[*]}
       Install them, then re-run ./install.sh. Docker Engine + Compose plugin:
       https://docs.docker.com/engine/install/ (Docker Desktop on macOS/Windows)"
  fi
  log "Missing on this machine: ${WANT[*]}"
  (( NEED_DOCKER || NEED_COMPOSE )) && echo "    Docker comes from Docker's official apt repository (download.docker.com)."
  confirm "Install them now with apt (uses sudo)?" \
    || die "missing tools: ${WANT[*]} — install them, or re-run with INSTALL_ASSUME_YES=1 to let this script do it"

  export DEBIAN_FRONTEND=noninteractive
  apt_get update -qq
  # curl + ca-certificates are also what the Docker repo setup needs.
  apt_get install -y -qq ca-certificates curl openssl >/dev/null

  if (( NEED_DOCKER || NEED_COMPOSE )); then
    log "Adding Docker's apt repository"
    add_docker_apt_repo
    if (( NEED_DOCKER )); then
      log "Installing Docker Engine + Compose plugin"
      apt_get install -y -qq docker-ce docker-ce-cli containerd.io \
        docker-buildx-plugin docker-compose-plugin >/dev/null
    else
      # Docker is already here (maybe distro docker.io); add only the plugin.
      log "Installing the Docker Compose plugin"
      apt_get install -y -qq docker-compose-plugin >/dev/null
    fi
    if command -v systemctl >/dev/null 2>&1 && [[ -d /run/systemd/system ]]; then
      as_root systemctl enable --now docker >/dev/null 2>&1 || true
    fi
  fi
  for t in docker curl openssl; do
    command -v "$t" >/dev/null 2>&1 || die "installation finished but $t is still missing — check the apt output above"
  done
  docker compose version >/dev/null 2>&1 \
    || die "installation finished but 'docker compose' still does not work — check the apt output above"
fi

# ---------- Preflight: docker access ----------------------------------------
# A user just added to the docker group only gets it at their next login. For
# this run, go through sudo instead of failing halfway; every docker call
# below goes through this wrapper.

DOCKER_CMD=(command docker)
# shellcheck disable=SC2032
docker() { "${DOCKER_CMD[@]}" "$@"; }

if ! command docker info >/dev/null 2>&1; then
  ME="$(id -un)"
  if [[ $EUID -ne 0 && " $(id -nG "$ME") " != *" docker "* ]] \
     && getent group docker >/dev/null 2>&1; then
    log "Adding $ME to the docker group (takes effect at your next login)"
    as_root usermod -aG docker "$ME"
  fi
  # shellcheck disable=SC2033  # the real binary, on purpose
  if [[ $EUID -ne 0 ]] && command -v sudo >/dev/null 2>&1 && sudo docker info >/dev/null 2>&1; then
    log "Using 'sudo docker' for this run — log out and back in (or run 'newgrp docker') to use docker without sudo afterwards"
    DOCKER_CMD=(sudo docker)
  else
    die "docker daemon not reachable (is it running? 'sudo systemctl start docker')"
  fi
fi

# Compose prefixes volume keys with the project name (default "invoices"),
# so the postgres volume is usually invoices_invoices_pgdata. A stale volume
# means postgres keeps its OLD password and ignores the generated one —
# the install fails later with "password authentication failed".
PROJ="${COMPOSE_PROJECT_NAME:-invoices}"
for v in "${PROJ}_invoices_pgdata" invoices_pgdata; do
  docker volume inspect "$v" >/dev/null 2>&1 \
    && die "Docker volume $v already exists — there is InvoLoops data (or an old dev leftover) on this machine. 'docker compose down -v' first if you really mean to start fresh."
done

# ---------- The two questions ------------------------------------------------

APP_URL="${INSTALL_APP_URL:-}"
if [[ -z "$APP_URL" ]]; then
  read -r -p "App URL [http://localhost:3055]: " APP_URL
  APP_URL="${APP_URL:-http://localhost:3055}"
fi
[[ "$APP_URL" =~ ^https?:// ]] || die "APP_URL must start with http:// or https://"
APP_URL="${APP_URL%/}"

ADMIN_EMAIL="${INSTALL_ADMIN_EMAIL:-}"
[[ -z "$ADMIN_EMAIL" ]] && read -r -p "Admin email: " ADMIN_EMAIL
[[ "$ADMIN_EMAIL" == *@* ]] || die "that is not an email address"

ADMIN_PASSWORD="${INSTALL_ADMIN_PASSWORD:-}"
if [[ -z "$ADMIN_PASSWORD" ]]; then
  read -r -s -p "Admin password (min 8 chars): " ADMIN_PASSWORD; echo
fi
[[ ${#ADMIN_PASSWORD} -ge 8 ]] || die "password too short"

# ---------- Generate every secret -------------------------------------------

log "Generating installation-unique secrets"
gen() { openssl rand -hex "$1"; }
POSTGRES_PASSWORD="$(gen 24)"
POSTGRES_APP_PASSWORD="$(gen 24)"
AUTH_SECRET="$(gen 32)"
MINIO_ROOT_USER="involoops"
MINIO_ROOT_PASSWORD="$(gen 24)"
CRON_SECRET="$(gen 24)"
API_KEY_PEPPER="$(gen 32)"
USER_API_KEY_ENCRYPTION_SECRET="$(gen 32)"
SHAAM_TOKEN_ENCRYPTION_SECRET="$(gen 32)"
PDF_P12_PASSWORD="$(gen 24)"

# ---------- Local key material ----------------------------------------------

log "Generating the PDF-signing keystore (self-signed; see the note at the end)"
mkdir -p local-secrets
INVOLOOPS_PDF_SIGNING_P12_PASSWORD="$PDF_P12_PASSWORD" \
  ./scripts/generate-dev-pdf-signing-keystore.sh local-secrets/pdf-signing-keystore.p12 >/dev/null
# The document-signing key is generated INSIDE the container later (it also
# registers itself in the database); the file must pre-exist for the bind mount.
install -m 600 /dev/null local-secrets/signing-private-key.pem

log "Writing docker-compose.override.yml (repo-local secret paths instead of /etc/involoops)"
cat > docker-compose.override.yml <<'EOF'
# Written by install.sh — maps the container's expected key paths to the
# repo-local local-secrets/ directory, so no root-owned /etc/involoops is
# needed. The signing key is :rw because scripts/generate-dev-signing-key.ts
# writes it from inside the container on first install (and on rotation).
services:
  app:
    volumes:
      - ./local-secrets/signing-private-key.pem:/etc/involoops/signing-private-key.pem:rw
      - ./local-secrets/pdf-signing-keystore.p12:/etc/involoops/pdf-signing-keystore-prod.p12:ro
EOF

# ---------- .env -------------------------------------------------------------

# From here on a failure leaves a half-made install that the guards above
# refuse to re-run over, so say exactly how to start again.
on_exit() {
  local rc=$?
  [[ $rc -eq 0 ]] && return
  local d="docker"; [[ "${DOCKER_CMD[0]}" == "sudo" ]] && d="sudo docker"
  cat >&2 <<MSG

The install stopped partway. To start again from a clean slate (this deletes
only what this run created; there is no data in it yet):

  $d compose down -v; rm -rf .env local-secrets docker-compose.override.yml; ./install.sh
MSG
}
trap on_exit EXIT

log "Writing .env (chmod 600)"
umask 077
cat > .env <<EOF
# Generated by install.sh on $(date -u +%Y-%m-%d) — every value below is
# unique to this installation. Back this file up together with local-secrets/.
# Reference for every available option: .env.example

# --- URLs -------------------------------------------------------------------
AUTH_URL=${APP_URL}
NEXTAUTH_URL=${APP_URL}
NEXT_PUBLIC_APP_URL=${APP_URL}
# Browser-reachable MinIO endpoints (presigned uploads / previews / console).
# Defaults assume localhost; with a public domain, reverse-proxy MinIO and
# update these (see the note install.sh prints at the end).
S3_PUBLIC_ENDPOINT=http://localhost:9105
MINIO_SERVER_URL=http://localhost:9105
MINIO_BROWSER_REDIRECT_URL=http://localhost:9106

# --- Generated credentials ---------------------------------------------------
POSTGRES_PASSWORD=${POSTGRES_PASSWORD}
POSTGRES_APP_PASSWORD=${POSTGRES_APP_PASSWORD}
AUTH_SECRET=${AUTH_SECRET}
MINIO_ROOT_USER=${MINIO_ROOT_USER}
MINIO_ROOT_PASSWORD=${MINIO_ROOT_PASSWORD}
CRON_SECRET=${CRON_SECRET}
API_KEY_PEPPER=${API_KEY_PEPPER}
USER_API_KEY_ENCRYPTION_SECRET=${USER_API_KEY_ENCRYPTION_SECRET}
SHAAM_TOKEN_ENCRYPTION_SECRET=${SHAAM_TOKEN_ENCRYPTION_SECRET}

# --- Document signing --------------------------------------------------------
# SIGNING_KEY_ID is appended by install.sh after the key registers itself.
SIGNING_PRIVATE_KEY_FILE=/etc/involoops/signing-private-key.pem
INVOLOOPS_PDF_SIGNING_P12_PATH=/etc/involoops/pdf-signing-keystore-prod.p12
INVOLOOPS_PDF_SIGNING_P12_PASSWORD=${PDF_P12_PASSWORD}

# --- Deliberately off (configure later, then: docker compose up -d app cron) --
# Outbound email:   SES_* (see .env.example) — password resets, invoices by mail
# Billing:          STRIPE_*
# Gmail intake:     GMAIL_*
# AI extraction:    ANTHROPIC_API_KEY (or users bring their own key in Settings)
# SHAAM allocation: SHAAM_* — requires YOUR OWN Israel Tax Authority software
#                   registration (Form 513). Do not point at another operator's.
EMAIL_FUNNELS_ENABLED=false
DEFAULT_DISPLAY_CURRENCY=ILS
EOF

# ---------- Infrastructure up ------------------------------------------------

log "Starting postgres, minio, redis"
docker compose up -d postgres minio redis
for _ in $(seq 1 30); do
  docker exec invoices-postgres pg_isready -U invoices >/dev/null 2>&1 && break; sleep 2
done
docker exec invoices-postgres pg_isready -U invoices >/dev/null 2>&1 || die "postgres did not become ready"
for _ in $(seq 1 30); do
  curl -sf http://127.0.0.1:9105/minio/health/live >/dev/null 2>&1 && break; sleep 2
done
curl -sf http://127.0.0.1:9105/minio/health/live >/dev/null || die "minio did not become healthy"

log "Creating buckets (minio-init)"
docker compose up -d minio-init
[[ "$(docker wait invoices-minio-init)" == "0" ]] || die "minio-init failed — docker logs invoices-minio-init"

log "Creating the restricted runtime DB role (audit log becomes INSERT-only)"
{ printf "\\\\set app_password '%s'\n" "$POSTGRES_APP_PASSWORD"; cat scripts/sql/create-app-role.sql; } \
  | docker exec -i invoices-postgres psql -q -U invoices -d invoices \
      -v app_role=invoices_app -v owner_role=invoices -f - >/dev/null

# ---------- Build and start the app -----------------------------------------

log "Building the app image — this is the long part (5–15 minutes, one time)"
# The build downloads a lot (npm, Debian packages); a network blip should not
# end the install. Finished layers are cached, so a retry resumes quickly.
for attempt in 1 2 3; do
  docker compose up -d --build app cron && break
  [[ $attempt == 3 ]] && die "the app image did not build after 3 attempts — see the output above"
  log "Build failed (often a dropped download) — retrying ($((attempt + 1))/3) in 20s"
  sleep 20
done

log "Waiting for first boot (migrations run now)"
READY=0
for _ in $(seq 1 120); do
  grep -q '✓ Ready in' <<<"$(docker logs --tail=200 invoices-app 2>&1)" && { READY=1; break; }
  sleep 3
done
[[ "$READY" == "1" ]] || die "app did not become ready — docker logs invoices-app"

# ---------- In-container finishing steps -------------------------------------

log "Applying the audit-log hardening (the table exists now that migrations ran)"
{ printf "\\\\set app_password '%s'\n" "$POSTGRES_APP_PASSWORD"; cat scripts/sql/create-app-role.sql; } \
  | docker exec -i invoices-postgres psql -q -U invoices -d invoices \
      -v app_role=invoices_app -v owner_role=invoices -f - | tail -3

log "Seeding pricing tiers"
docker exec invoices-app npx tsx scripts/seed-pricing-tiers.ts >/dev/null

log "Generating + registering the document-signing key"
# The generator refuses to overwrite an existing file, and the bind-mounted
# placeholder must pre-exist (else docker turns the mount into a directory).
# So: generate to a container temp path, then write the content INTO the
# mounted file (same inode) and remove the temp copy.
KEY_OUT="$(docker exec invoices-app sh -c 'npx tsx scripts/generate-dev-signing-key.ts \
  --env production --private-key-out /tmp/signing-key-new.pem \
  && cat /tmp/signing-key-new.pem > /etc/involoops/signing-private-key.pem \
  && rm -f /tmp/signing-key-new.pem' 2>&1)" \
  || { echo "$KEY_OUT" >&2; die "signing key generation failed"; }
SIGNING_KEY_ID="$(printf '%s\n' "$KEY_OUT" | grep -oE 'SIGNING_KEY_ID="[^"]+"' | head -1 | cut -d'"' -f2)"
[[ -n "$SIGNING_KEY_ID" ]] || { echo "$KEY_OUT" >&2; die "could not parse SIGNING_KEY_ID from generator output"; }
printf 'SIGNING_KEY_ID="%s"\n' "$SIGNING_KEY_ID" >> .env

log "Restarting the app with the signing key"
docker compose up -d app
for _ in $(seq 1 40); do
  grep -q '✓ Ready in' <<<"$(docker logs --tail=50 invoices-app 2>&1)" && break; sleep 3
done

log "Creating your admin account"
docker exec \
  -e ADMIN_EMAIL="$ADMIN_EMAIL" -e ADMIN_PASSWORD="$ADMIN_PASSWORD" \
  invoices-app npx tsx scripts/create-admin.ts

# ---------- Done -------------------------------------------------------------

cat <<EOF

=================================================================
 InvoLoops is running.

   URL:    ${APP_URL}
   Login:  ${ADMIN_EMAIL}  (the password you chose)

 Enabled now: invoicing (inbound + outbound), PDF generation and
 signing, file storage, scheduled jobs, REST API.

 Off until you configure them in .env (then: docker compose up -d app cron):
   outbound email (SES_*) · Stripe billing · Gmail intake ·
   AI extraction (ANTHROPIC_API_KEY, or per-user keys in Settings) ·
   SHAAM/ITA allocation — needs YOUR OWN Tax Authority registration.

 Keep safe (they ARE this installation): .env + local-secrets/
 Backups: keep those two, and dump the database plus the file-storage volume.

 Not localhost? Put a TLS reverse proxy in front (proxy_pass to
 127.0.0.1:3055), use an https:// URL, and reverse-proxy MinIO
 (S3_PUBLIC_ENDPOINT / MINIO_* URLs in .env) for uploads/previews.
 PDF signatures use a self-signed certificate — valid, but PDF
 readers show "signer not trusted" until you install a CA-issued
 one (same env vars, see scripts/generate-dev-pdf-signing-keystore.sh).
=================================================================
EOF
