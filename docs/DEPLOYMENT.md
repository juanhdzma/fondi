# Deployment

Fondi ships as one image, `ghcr.io/juanhdzma/fondi:latest`, published by `.github/workflows/docker.yml` on a push to `main` that touches app files and passes the whole pipeline (see [CI](#ci)). The image is public, so pulling it needs no login. One `uvicorn` process serves the frontend and the API on port 8000 (`--workers 1` is explicit: the login rate limit and the idempotency keys live in that process's memory, so a second worker would give each its own counters and a retry landing on the other one would insert twice); the SQLite database lives in `/data`.

## Portainer stack behind a reverse proxy

```yaml
services:
  fondi:
    image: ghcr.io/juanhdzma/fondi:latest
    container_name: fondi
    restart: unless-stopped
    environment:
      - ADMIN_PASSWORD=${ADMIN_PASSWORD}
      - TRUST_PROXY=1
      - ALLOWED_HOSTS=${ALLOWED_HOSTS:-}
    volumes:
      - fondi-db:/data
    networks:
      - proxy
    read_only: true
    tmpfs:
      - /tmp:size=64m
    cap_drop:
      - ALL
    security_opt:
      - no-new-privileges:true
    mem_limit: 512m
    pids_limit: 128
    logging:
      driver: json-file
      options:
        max-size: 10m
        max-file: "3"

networks:
  proxy:
    external: true

volumes:
  fondi-db:
    name: fondi_db
```

- The `proxy` network must already exist, and the proxy must route to container port **8000**.
- The container needs outbound HTTPS to `www.datos.gov.co` for the exchange rate (`GET /api/trm`, cached for an hour). Without it the app still works: the browser falls back to the last rate it saved, or sends none and the backend uses the last valuation's.
- `TRUST_PROXY=1` makes the login rate limit count real clients from the last address in `X-Forwarded-For`, the one the proxy appends. Without it, every request carries the proxy's IP and one wrong password locks out everyone. Never set it when the port is exposed directly: the header is then client-supplied and anyone can skip the limit. With two proxies chained (for example a tunnel in front of Traefik) the last address is the inner proxy, so everyone shares one counter again and ten wrong passwords lock out the admin for five minutes: keep a single proxy hop in front of the app or accept that lockout. The app cannot tell that it sits behind a proxy, so it does not warn when `TRUST_PROXY` is off there: if the admin is locked out after a few wrong keys while nobody else tried, the proxy's address is being counted and the variable is missing. The counters are purged once per window (5 minutes), so a restart or a wait clears a lockout.
- `name: fondi_db` pins the volume name. Without it Compose prefixes the stack name (`fondi_fondi-db`), so renaming the stack creates a new, empty volume: the app comes up healthy showing a fund of zero while the history sits in the old volume. The plain `docker run -v fondi-db:/data` from the README uses a different volume than this stack; pick one.

## Exposure

Fondi is built for a trusted network.

- Port 8080 from `docker-compose.yml` is plain HTTP and is meant for a LAN only. The admin password travels in the `X-Admin-Key` header on every write, so on any other network it is readable.
- Set `ALLOWED_HOSTS` to the names users type (for example `fondi.example.com`) so a web page cannot read the public endpoints through DNS rebinding: any other `Host` answers `400`. Loopback is always allowed for the container healthcheck.
- Any other use needs a reverse proxy with TLS in front, and the stack above (no published port, `TRUST_PROXY=1`) is the way to run it.
- Every `GET` is public by design (`/api/all`, `/api/resumen`, `/api/participantes`, `/api/movimientos/vista`, `/api/grafica/hero`, `/api/export`): anyone who can reach the URL reads every contribution and each person's shares. None has its own rate limit and none is paginated (measured with 5,000 rows per table: `/api/export` 0.6 s, `/api/movimientos/vista` 0.9 MB), so the proxy should limit request rate as well as authenticate. Decided not to add HSTS, `--no-server-header`, pagination or per-route body limits in the app: TLS and request shaping belong to the proxy, and the volumes are small. Whoever publishes the app must add authentication in the proxy (basic auth, SSO, or a VPN such as Tailscale); the app's own password only protects writes.

## Local build with Compose

`docker-compose.yml` at the repo root builds the image locally instead of pulling it and publishes it on port 8080:

```bash
cp .env.example .env    # set ADMIN_PASSWORD
docker compose up -d --build
```

The container listens on all interfaces, so other devices on the same network can open `http://<machine-ip>:8080`. See [Exposure](#exposure) before using that beyond a trusted LAN.

## Upgrading

A restart doesn't fetch a new `:latest`. Pull first (`docker compose pull`, or "Re-pull image" in Portainer), then recreate the container.

The container runs as uid `10001`. A volume created by an image from before that change is still owned by root, and the container refuses to start with `attempt to write a readonly database`. Fix it once:

```bash
docker run --rm -v fondi_db:/data alpine chown -R 10001:10001 /data
```

## Backups and restore

The database is the only copy of the fund's history. Two kinds of snapshots land next to it in `/data`, each rotating on its own (14 automatic, 5 pre-import):

- `fondi.db.<timestamp>.preimport.bak`: one right before every `.xlsx` import.
- `fondi.db.<timestamp>.auto.bak`: one every `BACKUP_INTERVAL_H` hours (default 24, `0` disables it).

They are written atomically (a `.tmp` file renamed once complete; leftovers are cleaned at startup) with mode `0600`. A failed snapshot is retried after an hour rather than a full interval. The first automatic snapshot waits for whatever remains of the interval since the newest `.auto.bak` (by file mtime), but never less than 60 seconds after startup, so frequent restarts don't postpone it forever and short runs don't write one. Snapshots from before the split (`fondi.db.<timestamp>.bak`) count as pre-import ones.

Both live on the same volume, so they cover corruption and bad writes, not losing the volume. For that, pull the export off the box on a schedule:

```bash
curl -sf http://<host>:8080/api/export -o "fondi-$(date +%F).xlsx"
```

That file is a full restore: Admin → Restaurar desde archivo replaces all three tables with its contents. Text cells are stored as text, so a name starting with `=` is never executed as a formula when the file is opened in Excel. To roll back to a `.bak` instead:

1. Stop the container. The database runs in WAL mode, so `fondi.db-wal` and `fondi.db-shm` may sit next to it.
2. Delete `fondi.db-wal` and `fondi.db-shm`. A leftover `-wal` would be replayed on top of the restored snapshot and mix the two states.
3. Copy the snapshot over `fondi.db` inside the volume and give it back to the app: `chown 10001:10001 fondi.db && chmod 600 fondi.db`. A file left owned by root cannot be opened by the container (uid 10001) and fails with `attempt to write a readonly database`.
4. Start the container.

### Import limits

The upload may be up to 5 MB (`413` above that) and 20 MB once decompressed; every other POST body is capped at 64 KB (`413`), so a login or a write can't make the server parse megabytes before authentication. Each sheet is read in read-only mode and may have at most 60,000 rows (about what fits in the 20 MB decompressed cap) and 30 columns. A file over a limit, a corrupt or truncated file, a workbook with none of the three sheets (`historial_fondo`, `movimientos`, `participantes_config`: almost surely the wrong file), a sheet with missing required columns, or a row with an invalid value aborts the import with `400` and a Spanish message naming the sheet and row, before the database is touched. The response of a successful import is `{ok, message}`; the counts are only inside `message`. Every `monto` in the file must be above 0; a valuation may have a `precio_cuota` of 0, so a worthless fund still restores. The row count comes from the rows actually streamed, not from the `<dimension>` the file declares, so a file that declares fewer rows than it holds is imported whole. `defusedxml` is in `requirements.txt` on purpose: `openpyxl` uses it when installed, which is what refuses XML entity bombs in the uploaded workbook, and a test fails if it goes missing.

## Separate frontend and API

The default is one container. To host the frontend elsewhere without code changes:

```bash
VITE_API_BASE_URL=https://api.example.com docker compose build
SERVE_STATIC=0 ALLOWED_ORIGINS=https://app.example.com docker compose up -d
```

Then serve the built `dist/` from the reverse proxy or any static host. The security headers (CSP) are sent only by the backend, so the static host needs its own.

## Configuration

All variables are optional; the defaults run. This is the only full list: `.env.example` has the deploy-time subset, and the README and `CLAUDE.md` link here.

| Variable | Default | What it does |
|---|---|---|
| `ADMIN_PASSWORD` | `admin` | Admin panel password. Set your own; the default exists so a missing variable never makes the app unusable, and an empty value falls back to it. The backend logs a warning at startup while it is `admin` or `change-me`, or shorter than 12 characters. |
| `TRUST_PROXY` | off | Read the last `X-Forwarded-For` address for the login rate limit (`1`, `true` or `yes`). Only behind a reverse proxy. |
| `BACKUP_INTERVAL_H` | `24` | Hours between automatic DB snapshots. `0` disables them. A value that is not a finite number >= 0 stops the start with a clear message (`nan` or a negative would have disabled the backups silently). Automatic snapshots are checked with `PRAGMA quick_check` before they replace anything. The pre-import snapshot is not checked on purpose: an import is how a damaged database gets replaced, so it must not stop because the old file is damaged. |
| `LOG_LEVEL` | `INFO` | Backend log level; an unknown name stops the start with a clear message. |
| `APP_VERSION` | `dev` | Label written in the startup log line (`version=...`). It is a build argument of the `Dockerfile` (`--build-arg APP_VERSION=...`, forwarded by `docker-compose.yml`); CI sets it to the short commit sha, so the published image logs `version=<sha>` and a local build logs `version=dev`. |
| `ENABLE_DOCS` | empty (off) | Set to `1` to serve `/docs`, `/redoc` and `/openapi.json`. Off by default: the contract is in `docs/ARCHITECTURE.md` and the API has no use for them in production. |
| `ALLOWED_HOSTS` | empty (any Host) | Comma-separated `Host` headers the app answers to, without port (`fondi.lan,192.168.78.250`; `*.example.com` wildcards work). `127.0.0.1` and `localhost` are always allowed because the container healthcheck uses them. Set it to stop a web page from reading the public endpoints through DNS rebinding; a wrong value answers `400 {"detail": "Host no permitido"}` to everything else, so list every name users type. An entry with a scheme, path or user (`https://fondi.lan`) stops the app at start with a message instead of being ignored. |
| `ALLOWED_ORIGINS` | empty (same origin only) | Comma-separated CORS origins. Only needed when the frontend runs on another origin (`npm run dev`, or a split deploy). The compose file sets it empty. |
| `SERVE_STATIC` | `1` | `0`, `false` or `no` stops the backend from serving the frontend. |
| `VITE_API_BASE_URL` | same origin | Build-time API URL for a separately hosted frontend. |
| `DB_PATH` | `/data/fondi.db` | SQLite file. Must be on the mounted volume, or the history dies with the container. |
| `STATIC_DIR` | `../static` relative to `app/` | Where the built frontend lives inside the image. |

The login rate limit is 10 failures per 5 minutes per client; IPv6 clients are counted per `/64`, and a correct key does not reset the count. These two numbers are constants in `backend/app/config.py`, not variables. A blocked client gets `Retry-After` (seconds left in the window). The map of counters holds 10,000 clients; if every one of them is blocked, newcomers share one overflow counter, so a flood of distinct `/64` prefixes cannot guess for free (it can lock out new clients, never open the limit).

## Rolling back

Every published build is tagged `latest` and with its full 40-character commit sha (`ghcr.io/<user>/fondi:<sha>`); the startup log shows only the first 7 (`version=...`), so take the full sha from `git log` or the package page. To go back, point the compose image at the previous `<sha>` and recreate the container; the volume is untouched. A restored image does not undo writes made by the newer one: the log is append-only, so keep the pre-import backup if the schema or the import rules changed between the two. GHCR keeps one version per push (`latest` and the commit tag are the same image); prune old ones by hand from the package page when the list gets long.

## CI

`.github/workflows/docker.yml` runs on pushes to `main` and on a weekly schedule (Monday, to re-run the dependency audits against new advisories; the schedule ignores the paths filter and never publishes), but the push trigger only fires when a file under `index.html`, `src/`, `public/`, `e2e/`, `backend/`, `package*.json`, `vite.config.ts`, `playwright.config.ts`, `tsconfig*.json`, `Dockerfile`, `.dockerignore` or the workflow itself changes. A docs-only or `docker-compose.yml`-only push runs nothing and publishes nothing. A manual dispatch ignores that filter.

- **`test`**: installs the backend from `requirements-dev.lock` with `--require-hashes`, runs `pytest` and `pip-audit` on both locks; then `npm ci --ignore-scripts`, `npm audit --audit-level=high` (dev dependencies included: the image build runs them), `vitest`, `npm run typecheck` and the Playwright e2e.
- **`build`** (needs `test`): builds the image and smoke-tests it (`/api/health` answers, the process runs as uid `10001` and the log carries the build's `version`), running it with the same restrictions as `docker-compose.yml` (read-only root, no capabilities). `/api/health` runs a `SELECT 1`, so the smoke test and the container healthcheck notice an unreadable database. Only a push or a manual dispatch on `main` logs in to GHCR and pushes that same smoke-tested image as `:latest` and `:<commit sha>`; nothing is rebuilt for publishing. Both jobs have a 20-minute timeout.
- A run in progress is never cancelled; only the newest queued run survives, so a burst of pushes publishes the last one. The smoke step prints the container log when it fails.

## Dependency locks and base images

The image installs from `backend/requirements.lock`, with hashes, so a build is reproducible. After changing `backend/requirements.txt` or `backend/requirements-dev.txt`, regenerate with [uv](https://docs.astral.sh/uv/):

```bash
uv pip compile backend/requirements.txt --generate-hashes --python-version 3.13 -o backend/requirements.lock
uv pip compile backend/requirements-dev.txt --generate-hashes --python-version 3.13 -o backend/requirements-dev.lock
```

Nothing scans the image's operating-system packages (the CI audits only the Python and npm locks): when you refresh the digests, also check the new image for known vulnerabilities (for example with `docker scout cves` or Trivy) before publishing. The `npm ci` of the image build runs with `--ignore-scripts`: a dependency's install script never runs inside the build.

The two base images in the `Dockerfile` are pinned by digest and nothing updates them automatically (no Dependabot; the repository has GitHub secret scanning and push protection on). To refresh one, read the digest of the tag and replace the `@sha256:...` part:

```bash
docker buildx imagetools inspect node:24-alpine --format '{{.Manifest.Digest}}'
docker buildx imagetools inspect python:3.13-slim --format '{{.Manifest.Digest}}'
```
