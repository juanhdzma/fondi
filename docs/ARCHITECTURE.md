# Architecture

Fondi is a modular monolith: the Vite build and the FastAPI API run in one container, while the frontend and backend stay separate modules joined only through HTTP. The backend is the only owner of the database and of the share math that gets persisted.

## System context

One household admin writes; a handful of participants read. The app runs as a single container on a home server, usually behind a reverse proxy, with a SQLite file on a Docker volume. The only external dependency is the daily COP/USD exchange rate from datos.gov.co, fetched by the browser with a 4-second timeout; when it fails the app uses the last known rate, or 4000. The 4000 fallback is only a display value: it is never sent to the backend (`S.trmReal` is false), which then uses the last stored rate.

## Layer map and dependency rule

| Layer | Lives in | May depend on |
|---|---|---|
| Screens | `src/components/` | derived state, snapshot, I/O adapter, theme |
| Derived state | `src/domain/` | snapshot only (pure) |
| Snapshot | `src/state/state.ts` | nothing |
| I/O adapter | `src/api/backend.js` | HTTP, snapshot |
| API | `backend/app/routes.py`, `schemas.py`, `auth.py`, `limits.py`, `errors.py`, `messages.py` | domain, persistence, xlsx |
| Domain | `backend/app/domain.py`, `dates.py` | nothing (pure) |
| Persistence | `backend/app/db.py`, `backups.py`, `xlsx.py` | sqlite3, openpyxl |

Business logic lives in the backend: it validates and normalizes names and dates, computes the shares and the COP side of a withdrawal, and sends the thresholds and warnings the UI shows (`meta` and `avisos` in `GET /api/all`). The frontend computes shares only for the live preview and to warn before a request; the backend recomputes them from its own share count and stores its result. Financial math never lives in JSX, so it stays unit-testable.

## API contract

| Endpoint | Auth | Does |
|---|---|---|
| `GET /api/health` | no | `{ok: true}` for the container healthcheck. It never touches the database: it only proves the process answers. |
| `GET /api/all` | no | `{historial, movimientos, participantes_config, meta, avisos}`, each table `ORDER BY fecha, id`. `meta` has the enums, the share tolerance, the auth limits and the TRM warning threshold; `avisos` is a list of `{codigo, mensaje}` (for example `cuotas_inconsistentes`). |
| `GET /api/participantes` | no | Everyone known (active plus anyone with movements): `nombre`, `activo`, `oculto`, `cuotas`, `valor_actual` and `posicion` (rank by shares among the visible, `null` if hidden). |
| `GET /api/participantes/{nombre}?trm=&hoy=` | no | The person panel: `estado`, `aportes`, `desde`, `ultimo_retiro`, `participacion_pct`, `cuotas`, `lados` (USD and COP: amount, put in, gain, return) and `periodos` (`week`, `month`, `year` points with gaps, `span` and the `actual` flag). `404` for a name never seen. |
| `GET /api/movimientos/vista?persona=&tipo=&q=&periodo=&hoy=` | no | The Movimientos screen: `participantes` (chips by shares, with `activo`) and `grupos` by month, newest first, each movement with `saldo_pct` for withdrawals. `tipo` and `periodo` are validated (`400`). |
| `GET /api/resumen?trm=` | no | The Resumen screen already resolved (`app/summary.py`): current value in USD and COP, contributed, gain and return in USD and COP, share price, the four sparkline series, the visible participants (more than the share tolerance, by shares descending) each with share %, value, returns and gain series, `oculto_pct` and the setup `pasos`. `trm` is optional: absent or not positive, it uses the last valuation's rate, else 1. The frontend sends `trm` only when `S.trmReal`. |
| `GET /api/export` | no | The three tables as `.xlsx`. |
| `POST /api/auth/verify` | `X-Admin-Key` | Checks the key without writing. |
| `POST /api/movimiento` | `X-Admin-Key` | `{fecha, persona, tipo, monto, monto_cop, trm_dia, retiro_total, fondo: {valor_total, trm}}`. Inserts the movement and the valuation after it in one transaction. |
| `POST /api/fondo` | `X-Admin-Key` | `{fecha, valor_total, trm}`: a valuation with no movement. |
| `POST /api/participante` | `X-Admin-Key` | `{fecha, nombre, accion}`. |
| `POST /api/import` | `X-Admin-Key` | Replaces the three tables from an `.xlsx` (multipart field `file`). |

- Write fields use the read vocabulary (`monto`, `valor_total`); fields the server computes are rejected (`extra="forbid"`), and `trm` may be `null`, which uses the last valuation's rate.
- Every successful write answers `{ok, message, invalida}`: a ready-to-show message in Spanish and the tables that changed (`historial`, `movimientos`, `participantes_config`; all three for an import, which returns no per-table counts, only the figures inside `message`). The backend computes `invalida`, but the frontend doesn't use it yet: after any write it fetches `GET /api/all` again in full, skipping only the exchange-rate request (`fetchAll({ trm: false })`).
- Every error is `{"detail": "<text>"}` in Spanish:
  - `422`: `"<Etiqueta>: <mensaje>"`, several joined with `"; "`. Unknown fields are `"Campo no permitido: x"`, a bad `tipo` or `accion` lists the valid options, and a malformed body says so.
  - `400`: a business rule (`DomainError`), such as a withdrawal above the person's shares, a valuation with history but no shares, no TRM available, or an invalid import file.
  - `401` wrong key, `413` body or file too large, `429` too many failed logins.
  - `404` and `405` answer "No encontrado" and "Método no permitido".

## Project structure

```
index.html                 Vite shell
public/                    Icons and theme.js (applies the saved theme before first paint)
src/
  main.tsx, App.tsx        Entry point; data refresh, navigation, theme toggle and load errors
  api/                     backend.js: all HTTP I/O plus the exchange-rate fetch
  state/                   state.ts (in-memory snapshot, meta, avisos, TRM), config.js (API URL, colors, mock data)
  domain/                  computed.js (latest valuation, share price, shares outstanding and the fund series for the hero chart), cuotas.js (share math for the Admin preview)
  theme/                   theme.ts (light/dark, cssVar, withAlpha), motion.ts (transitions and the reveal presets)
  styles/                  index.css imports one CSS file per responsibility; tokens.css has both themes
  utils/                   Dates, money format and input, movement filters and types, gain phrase, TRM deviation, error messages, tabs and small helpers
  components/
    admin/                 Admin screen: lock, movement and valuation forms (one hook per form, movement-payload.ts builds the request), participants, import
    charts/                Hero chart, participant bar charts, hero series and period-points (types and timestamps of the backend's period points)
    summary/               Resumen screen (renders `S.resumen`) and the TRM tile logic (trm-tile.ts)
    movements/             Movimientos screen: chips, person panel and timeline (`useRemote` fetches the backend views)
    common/                Icon, Segmented, Skeleton, PopoverMenu, SelectMenu, ParticipantPicker, States, PageHeading, CountUp, keyboard hooks
backend/
  app/
    main.py                create_app(): middleware, router, static mount, startup, periodic backup
    config.py              Settings from the environment, limits, CSP
    auth.py                Admin key check and per-client rate limit
    limits.py              Request body size cap
    routes.py              Endpoints
    schemas.py             Pydantic request models
    people.py              Who is active, hidden or visible, and the case-insensitive name rules for the writes
    participants.py        The participant list and the panel (state, USD and COP sides, period summaries)
    movements_view.py      The Movimientos filter, order, month groups and withdrawal share of balance
    periods.py             Week, month and year summaries with gaps and the current-period flag
    figures.py             Shared helpers: daily snapshots, TRM resolution, COP of a movement, running totals, returns
    summary.py             The Resumen figures (`build_resumen`): participants, shares, returns and series, ported from the old frontend formulas
    domain.py              Every business rule: share calculation, column bounds and enums, COP of a movement, warnings (`DomainError`)
    dates.py               Date validation and normalization
    messages.py            Success messages in Spanish
    errors.py              Handlers that turn validation, domain and HTTP errors into `{detail}` in Spanish
    db.py                  Schema, connection helper, queries and the import swap (`replace_all`)
    backups.py             Atomic snapshots and rotation
    xlsx.py                xlsx export/import format, limits and validation (`InvalidWorkbook` is a `DomainError`)
  tests/                   pytest by feature (auth, backups, contract, dates, db, domain, errors, export and import, limits, messages, ordering, movements, valuations, participants); conftest.py and helpers.py are shared; fixtures/cuotas-cases.json is shared with the frontend
  requirements*.txt        Direct dependencies
  requirements*.lock       Pinned with hashes, what the image and CI install
e2e/                       Playwright against the built app and a real backend (smoke.e2e.ts, smoke.errors.e2e.ts)
Dockerfile                 Node build stage, then the Python runtime serving dist/
```

## Data and storage

One SQLite file (`/data/fondi.db`) with three append-only tables. The backend only ever inserts; the one exception is an import, which replaces all three tables after taking a backup.

| Table | Holds |
|---|---|
| `historial_fondo` | Valuations: total value, share price, shares outstanding and exchange rate at a point in time. Several per day are allowed; the frontend keeps the last one per day. |
| `movimientos` | Contributions and withdrawals: person, USD amount, share price used, shares (negative for a withdrawal), COP paid and the day's rate. |
| `participantes_config` | Log of `agregar`/`quitar` (who can receive movements) and `ocultar`/`mostrar` (who is shown, in the dashboard and in the movement form). The latest action per person wins. |

Invariants the code relies on:

- Every read comes back `ORDER BY fecha, id`, and the frontend also sorts by date before resolving "latest".
- A movement and the valuation right after it are inserted in one transaction.
- A withdrawal can't take a person below zero shares (`400`), except through an import, which loads history as-is.
- A total withdrawal (`retiro_total: true`) burns exactly the shares the person holds in the DB; `monto` is what they actually received. Below `1e-6` shares (`TOLERANCIA_CUOTAS`, sent to the frontend as `meta.tolerancia_cuotas`), a person or the fund counts as empty.
- Every contribution has a COP amount above zero, since COP gains use it as the cost. A withdrawal stores `monto * fondo.trm` and that rate; the server ignores any COP figures the client sends. Older withdrawal rows with 0 may exist, and the frontend falls back for them.
- Names are trimmed, 1 to 80 characters, with no control characters; dates must be real and are stored as `YYYY-MM-DD` or `YYYY-MM-DDTHH:MM[:SS]`. The import applies the same functions.

Import limits, checked before and while parsing (messages in Spanish, status `400` unless noted): the upload is at most 5 MB (`413`), the xlsx at most 20 MB uncompressed, and each sheet at most 100,000 rows and 30 columns. The workbook is opened read-only so a cell declared far away can't allocate its whole range. The import also needs the required columns of each sheet, a COP amount above zero on every contribution, and valid `tipo`, `accion`, names and dates, reporting the sheet and row of the first failure.

Backups are `*.auto.bak` (every `BACKUP_INTERVAL_H` hours) and `*.preimport.bak` (before each import), 5 of each, written atomically with mode `0600` on the same volume. Details in [DEPLOYMENT.md](DEPLOYMENT.md#backups-and-restore).

## Glossary

Code and UI use Spanish terms; this doc uses the English ones.

| In code | In English | Meaning |
|---|---|---|
| `cuota` | Share | Unit of ownership. A person's stake is their share count. |
| `precio_cuota` | Share price | Fund value / shares outstanding. |
| `cuotas_circ` | Shares outstanding | Sum of every movement's shares. |
| `aporte` / `retiro` | Contribution / withdrawal | Money in or out, converted to shares at the price right before it. |
| `valuación`, `historial` | Valuation | A fund value confirmed by the admin; changes the price, not the shares. |
| `TRM` | Exchange rate | Official COP/USD rate of the day, from datos.gov.co. |

## Decision log

| Decision | Why | Trade-off |
|---|---|---|
| Append-only log, no UPDATE or DELETE | A financial history edited in place loses its audit trail, and a bad edit is invisible. | Corrections go through export, edit and import; every import takes a DB backup first, and related writes go in one transaction. |
| Share price comes from the value typed after the movement | Using the last saved valuation let a newcomer buy shares at a stale, lower price and ride earlier gains (dilution). | The admin must type the real fund value at every movement; a regression test covers the dilution case on both sides. |
| Total withdrawal burns shares, not a USD amount | Converting the balance to shares through a price left ~1e-13 shares behind; once the fund was emptied, the next contribution priced at 0 / 1e-13 and got a `400` forever. | Any gap between the amount received and the fund value after lands on the remaining participants; if nobody remains, the next contribution takes it. |
| The backend recomputes shares instead of trusting the browser | The browser's figure is a preview; persisted numbers must not depend on client code. | The math exists twice (`domain.py` and `cuotas.js`), each with its own tests and a shared fixture of cases. The frontend's balance pre-check also repeats the backend's sentence, and a frontend test reads `test_domain.py` to keep them equal. |
| One container serves the SPA and the API | It runs on one home server behind Portainer; two services would double the deploy surface. | The split stays possible with `SERVE_STATIC=0` and `VITE_API_BASE_URL`, no code changes. |
| SQLite with stdlib `sqlite3`, no ORM | Three flat tables, one writer, kilobytes of data. | No migrations framework: `init_db()` only creates missing tables and sets `PRAGMA user_version = 1` as a write probe, so a schema change needs a manual migration. |
| One password, no session, rate limit per client | A private family app; the simplest thing that can't be guessed for free. | Every write resends the key. The limit lives in memory, counts IPv6 per `/64`, never resets on a correct key, resets on restart and needs `TRUST_PROXY` behind a proxy. |
| Business rules and thresholds come from the backend | Two copies of a constant or a warning rule drift; the UI should render what the server decided. | The frontend needs `meta` and `avisos` from `GET /api/all` before it can validate; it ships defaults identical to the backend until the first load. The share math is the one deliberate duplicate, kept in sync by a shared fixture (`cuotas-cases.json`) that both test suites run. |
| Resumen and Movimientos are computed by the backend; the browser sends its local date | The frontend used to filter, sort, group and derive every figure from the raw tables, so each rule existed twice and the UI had to refetch and recompute everything. The backend now answers one request per screen and the browser only renders. | The server runs in UTC and "today" in Colombia after 19:00 would be tomorrow, so `hoy` (the browser's `todayLocal()`) travels as a query parameter. Movimientos filters cost a request per change (the search is debounced and stale requests are aborted). The hero chart series still come from `computed.js`. |
| Dependencies and base images pinned with hashes and digests | A reproducible build, and a poisoned or surprise upgrade can't reach the image. | No automatic updates: locks and digests are refreshed by hand ([DEPLOYMENT.md](DEPLOYMENT.md#dependency-locks-and-base-images)). |
| Security headers sent by the backend, not a `<meta>` tag | The same HTML is served by Vite in dev against a backend on another port; a `'self'` policy in the markup would break it. | The policy only applies when the backend serves the build; new external assets must be added to it. |
| Import replaces everything, no merge | A restore must be predictable; merge and dedup logic would be the riskiest code in the app. | It is destructive by design: a confirmation dialog and a pre-import backup guard it. |
