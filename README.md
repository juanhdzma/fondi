<div align="center">

<img src="public/apple-touch-icon.png" width="72" alt="">

# Fondi

**A shared investment pool, run like a mutual fund.**

<img src="https://cdn.simpleicons.org/react" height="14" alt=""> React &nbsp;·&nbsp; <img src="https://cdn.simpleicons.org/typescript" height="14" alt=""> TypeScript &nbsp;·&nbsp; <img src="https://cdn.simpleicons.org/fastapi" height="14" alt=""> FastAPI &nbsp;·&nbsp; <img src="https://cdn.simpleicons.org/sqlite" height="14" alt=""> SQLite &nbsp;·&nbsp; <img src="https://cdn.simpleicons.org/docker" height="14" alt=""> Docker

</div>

**The problem:** pooling money with family in a spreadsheet works until someone joins late. Splitting gains by hand either shortchanges the early members or gives newcomers a free ride.

**What Fondi does:** it runs the pool like a mutual fund. Money in or out converts to shares at the share price right before the movement, so each person's stake is just their share count and gains split themselves, in USD and COP.

<!-- demo-video:start -->
https://github.com/user-attachments/assets/6f0da4bf-12f4-449f-bafb-3aa351731307
<!-- demo-video:end -->

> [!WARNING]
> Private use only. The read endpoints have no auth: anyone who can reach the URL sees every figure. Keep it on your LAN or behind a VPN, and set `ADMIN_PASSWORD`. Details in [Security](#security).

[Features](#features) · [How do I…](#how-do-i) · [Running](#running) · [Configuration](#configuration) · [Documentation](#documentation) · [Security](#security)

## Features

**Resumen**

- Fund value in USD and COP, with the change and range for the selected period
- Period gain chart from one week to all time; hover it to read any past date
- Ownership bar and a row per participant with value and gain

<table><tr>
<td width="74%"><img src="docs/img/resumen.png" alt="Resumen, desktop"></td>
<td><img src="docs/img/resumen-mobile.png" alt="Resumen, mobile"></td>
</tr></table>

**Movimientos**

- Per-person value, amount contributed and gain, in USD and COP
- Weekly, monthly and yearly summary with value and gain bars per period
- Timeline grouped by month, with search and filters

<table><tr>
<td width="74%"><img src="docs/img/movimientos.png" alt="Movimientos, desktop"></td>
<td><img src="docs/img/movimientos-mobile.png" alt="Movimientos, mobile"></td>
</tr></table>

**Admin**

- Three-step movement form with a share-math receipt
- Valuations, participants, `.xlsx` export and import
- Server-side password with rate limiting

<table><tr>
<td width="74%"><img src="docs/img/admin.png" alt="Admin, desktop"></td>
<td><img src="docs/img/admin-mobile.png" alt="Admin, mobile"></td>
</tr></table>

Screenshots use placeholder data, not a real fund.

## How do I…

### Register a contribution
Admin → Movimiento → pick the person, type the USD amount, the COP you paid and the fund value right after. The confirmation step shows the shares bought and the ownership before and after.

### Update the fund value
Admin → Actualizar valor → type the total the broker shows. Only the share price changes; nobody's share count does.

### Hide someone who left
Admin → Participantes. Removing a person takes them out of the movement form; hiding them takes them out of Resumen, Movimientos and the movement form, until you show them again from the same list. Neither deletes their history or shares, and the fund totals still count them.

### Fix a wrong entry
Export the `.xlsx` (Admin → Exportar respaldo), edit the row, and import it back (Admin → Restaurar desde archivo). A database backup is taken before every import.

## Running

| I want to… | Run |
|---|---|
| Try it | `docker run -p 8080:8000 -e ADMIN_PASSWORD=change-me -v fondi-db:/data ghcr.io/juanhdzma/fondi:latest` |
| Work on the frontend | `npm install && npm run dev` (backend on :8000, see [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)) |
| Work on the backend | See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md): venv, `pip install --require-hashes -r requirements-dev.lock`, then `uvicorn app.main:app --port 8000 --reload` from `backend/` |
| Deploy | A Portainer stack with the compose file in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) |

## Configuration

Copy `.env.example` to `.env`. Everything has a default; only the password matters. Every variable, with its default, is in the [configuration table](docs/DEPLOYMENT.md#configuration).

## Documentation

| Doc | Read it when |
|---|---|
| [Architecture](docs/ARCHITECTURE.md) | You want to know how it works and why it's built this way |
| [Deployment](docs/DEPLOYMENT.md) | You're running it on a server, upgrading or restoring a backup |
| [Development](docs/DEVELOPMENT.md) | You're changing code: setup, tests, conventions |

## Security

Fondi is built for a trusted home network, not the public internet.

- **Reads are public.** Every `GET` (`/api/resumen`, `/api/participantes`, `/api/movimientos/vista`, `/api/export` and the rest) needs no auth: anyone who can reach the URL can read every contribution, the fund value and each person's shares.
- **Writes need `ADMIN_PASSWORD`**, checked server-side on every request. It defaults to `admin` so a missing variable never locks you out; set your own.
- **Failed logins are rate-limited** per client (10 per 5 minutes; IPv6 clients are counted per /64). Behind a reverse proxy set `TRUST_PROXY=1` so the limit counts real clients; leave it off when the port is exposed directly.
- **Set `ALLOWED_HOSTS`** to the names people type (`fondi.lan,192.168.78.250`) to stop a web page from reading the public endpoints through DNS rebinding; empty accepts any `Host`.
- **Port 8080 is plain HTTP**, meant for a LAN only. The admin password travels in a header on every write.

To reach it from outside, put it behind a reverse proxy with TLS and your own auth in front (a VPN such as Tailscale, or basic auth). More in [Deployment](docs/DEPLOYMENT.md#exposure). Report a vulnerability privately through the repository's Security tab ([policy](.github/SECURITY.md)).

---

AGPL-3.0 · [LICENSE](LICENSE)
