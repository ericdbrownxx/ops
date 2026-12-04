# Ops — product pipeline dashboard

ops.mambadgp.com. Request → download → clean → upload to Drive (PC agent) → images → review → publish to memoja.com / academy.plotos.io.
n**Full setup guide (server, n8n, PC agent, backups, troubleshooting): [docs/SETUP.md](docs/SETUP.md)**

Roles: **admin** (everything) and **VA** (name, links, category, status, notes, images; no prices/descriptions/SEO/IDs).

## Deploy (Portainer)

1. Stack from this Git repo, compose file `docker-compose.yml`.
2. Environment variables:
   - `SESSION_SECRET` — long random string (required)
   - `APP_URL` — `https://ops.mambadgp.com` (default)
3. aaPanel: reverse proxy `ops.mambadgp.com` → `http://127.0.0.1:3200`, enable SSL.
4. Data (SQLite + images) lives in the `ops-data` volume.

## First run

1. Open `/setup` and create the admin account.
2. **Settings → Bridge**: copy the bridge key into the n8n credential **"Ops bridge key"** (header `X-Ops-Key`). In n8n also paste memoja's sync key (memoja.com → Settings → EDD GSheet Sync) into **"Ops memoja sync key"**. Click *Test*.
3. **Settings → Data**: *Import from sheets* (Archive v2 + VA sheet), then *Scan Drive*.
4. **Settings → Users**: add the VA, set Telegram chat IDs for both users, *Test notification*.
5. **Settings → Agent**: create an agent key and set up the PC agent (see `agent/README.md`).

n8n workflow: **Ops bridge (ops.mambadgp.com)** — actions ping, notify, describe, publish, scan, mirror, import. The old workflows are untouched.

## Dev

```
npm install
npm run dev   # http://localhost:3200 (Node 22.13+)
```
