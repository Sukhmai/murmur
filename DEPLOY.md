# Deployment Guide

Self-hosted on a DigitalOcean 4GB/2vCPU droplet. All services run as Docker containers managed by Docker Compose. Images are built locally and pushed to GitHub Container Registry (GHCR); the droplet pulls them at deploy time.

## Architecture

```
Internet → Caddy (TLS + reverse proxy)
              ├── /api/*  → Go API   :8080
              └── /*      → SvelteKit :3000

Go API  ──┐
           ├── Postgres :5432
Go Worker ─┘
           └── Redis    :6379
```

## Prerequisites

### Local machine
- Docker with `docker buildx`
- Authenticated to GHCR: `echo $GITHUB_TOKEN | docker login ghcr.io -u <github-username> --password-stdin`

### Droplet (one-time setup)
- Ubuntu 22.04 LTS
- Docker + Docker Compose plugin installed
- Firewall: ports 80, 443 open; 22 for SSH
- `/opt/take/` directory with `docker-compose.production.yml` and `.env.production`

```bash
# On the droplet
mkdir -p /opt/take
apt-get update && apt-get install -y docker.io docker-compose-plugin
```

## Environment variables

Create `/opt/take/.env.production` on the droplet. Never commit this file.

```env
# Postgres
DATABASE_URL=postgres://take:CHANGE_ME@db:5432/takedb

# Redis
REDIS_URL=redis://redis:6379

# Auth
JWT_SECRET=CHANGE_ME

# WebAuthn
WEBAUTHN_RPID=yourdomain.com
WEBAUTHN_ORIGIN=https://yourdomain.com

# Spotify
SPOTIFY_CLIENT_ID=
SPOTIFY_CLIENT_SECRET=

# TMDB
TMDB_ACCESS_TOKEN=

# Postgres container password (must match DATABASE_URL above)
POSTGRES_PASSWORD=CHANGE_ME

# Domain — Caddy uses this to provision a TLS cert via Let's Encrypt
DOMAIN=yourdomain.com

# --- Frontend (SvelteKit) ---

# Full public URL of the app — used to build OAuth callback URLs
PUBLIC_APP_URL=https://yourdomain.com

# Google OAuth
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=

# Discord OAuth
DISCORD_CLIENT_ID=
DISCORD_CLIENT_SECRET=

# Reddit OAuth
REDDIT_CLIENT_ID=
REDDIT_CLIENT_SECRET=

# Cloudflare R2 (media uploads)
CLOUDFLARE_ACCOUNT_ID=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET_NAME=
R2_PUBLIC_URL=https://pub-xxxx.r2.dev
```

## Build & push images

Run from the repo root on your local machine. Replace `sukhmai` with your GitHub username.

```bash
# Go API
  docker build --platform linux/amd64 --target api \
    -t ghcr.io/sukhmai/take-api:latest ./backend

  docker build --platform linux/amd64 --target worker \
    -t ghcr.io/sukhmai/take-worker:latest ./backend

  docker build --platform linux/amd64 \
    -t ghcr.io/sukhmai/take-frontend:latest ./frontend

  docker push ghcr.io/sukhmai/take-api:latest
  docker push ghcr.io/sukhmai/take-worker:latest
  docker push ghcr.io/sukhmai/take-frontend:latest
```

## Deploy to droplet

```bash
# SSH in
ssh root@<droplet-ip>

cd /opt/take

# Pull latest images
docker compose -f docker-compose.production.yml pull

# Restart services (zero-downtime for stateless services)
docker compose -f docker-compose.production.yml --env-file .env.production up -d

# Check everything is running
docker compose -f docker-compose.production.yml ps
```

## Database migrations

Run migrations after deploying a new API image, before it starts serving traffic.

```bash
# On the droplet
docker compose -f docker-compose.production.yml run --rm api ./migrate
```

> **TODO:** add migration step once migration tooling is finalized.

## Backups

Postgres is the only stateful service that needs backup (Redis is ephemeral).

```bash
# Manual backup (run on droplet)
docker exec take-db pg_dump -U take takedb | gzip > /backups/takedb-$(date +%Y%m%d).sql.gz
```

Set this up as a cron job on the droplet:

```bash
crontab -e
# Add:
0 3 * * * docker exec take-db pg_dump -U take takedb | gzip > /backups/takedb-$(date +\%Y\%m\%d).sql.gz
```

## Updating a single service

You don't need to rebuild everything on every deploy.

```bash
# Example: only the API changed
docker build --target api -t ghcr.io/sukhmai/take-api:latest ./backend
docker push ghcr.io/sukhmai/take-api:latest

# On the droplet:
docker compose -f docker-compose.production.yml pull api
docker compose -f docker-compose.production.yml up -d api
```

## Logs

```bash
docker compose -f docker-compose.production.yml logs -f api
docker compose -f docker-compose.production.yml logs -f worker
docker compose -f docker-compose.production.yml logs -f frontend
```
