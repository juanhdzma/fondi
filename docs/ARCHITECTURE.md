# Architecture

Fondi is a modular monolith: the Vite build and the FastAPI API run in one container, while the frontend and backend stay separate modules joined only through HTTP. The backend is the only owner of the database and of the share math that gets persisted.

## System context

One household admin writes; a handful of participants read. The app runs as a single container on a home server, usually behind a reverse proxy, with a SQLite file on a Docker volume. The only external dependency is the daily COP/USD exchange rate from datos.gov.co. The backend fetches it (`GET /api/trm`, 4-second timeout, one-hour in-memory cache, last good rate when the source fails); if that endpoint fails too, the browser uses the last rate it saved (less than a week old) or none. A rate the browser does not hold is never invented or sent: the backend then uses the last stored one, and the Resumen tile says which rate the figures use (`trm_origen`).

## Layer map and dependency rule

| Layer | Lives in | May depend on |
|---|---|---|
| Screens | `src/components/` | snapshot, I/O adapter, theme |
| Snapshot | `src/state/state.ts` | nothing |
| I/O adapter | `src/api/backend.ts` | HTTP, snapshot |
| API | `backend/app/routes.py`, `schemas.py`, `auth.py`, `limits.py`, `errors.py`, `messages.py` | domain, persistence, xlsx |
| Domain | `backend/app/domain.py`, `dates.py` | nothing (pure) |
| Persistence | `backend/app/db.py`, `backups.py`, `xlsx.py` | sqlite3, openpyxl |

Business logic lives in the backend: it validates and normalizes names and dates, computes the shares and the COP side of a withdrawal, and sends the thresholds and warnings the UI shows (`meta` and `avisos` in `GET /api/all`). The Admin forms ask the backend for a live preview of the shares (`POST /api/movimiento/preview`, `GET /api/fondo/preview`) that runs the same functions as the write, and the write recomputes them from its own share count and stores its result. The frontend holds no financial math: it renders what the backend resolved.

## API contract

| Endpoint | Auth | Does |
|---|---|---|
| `GET /api/health` | no | `{ok: true}` for the container healthcheck. It runs a `SELECT 1` and answers `503` when the database file became unreadable. A volume remounted read-only keeps answering `200` (only the writes fail): the startup write probe covers a volume that is read-only from the start. |
| `GET /api/all` | no | `{ahora, fondo, meta, avisos, participantes_resumen}`, three reads in one read transaction and no tables. `ahora` is Colombia's clock, used to prefill custom dates. `fondo` is `{ultima: {valor_total}, fecha_minima, frescura}`: the latest value, the newest date among the latest valuation and the latest movement (a write dated before it is rejected, so the date picker's `min`) and the freshness sentence with its stale flag. `meta` has the movement types with their labels, tone and flags (`requiere_conversion`, `permite_retiro_total`), the total-withdrawal labels, the default type, the "all types" and "everyone" filter labels, the participant state labels, the lock warning sentence, the search length, the movement and chart periods with their defaults and `rangos_hero` with its default; `avisos` is a list of `{codigo, mensaje}` (for example `cuotas_inconsistentes`); `participantes_resumen` is the "2 activos · 1 oculto" line. |
| `GET /api/participantes` | no | Everyone known (active plus anyone with movements): `nombre`, `activo`, `oculto`, `elegible` (who the movement form offers), `cuotas`, `valor_actual`, `posicion` (rank by shares among the visible, `null` if hidden) and `retiro_total` (`{monto, valor_total_despues}` prefill, `null` without shares). |
| `GET /api/participantes/{nombre}?trm=` | no | The person panel: `estado` and its label, `resumen`, `aviso`, `participacion_pct`, `lados` (USD and COP: amount, put in, gain, return and their titles and labels) and `periodos` (`week`, `month`, `year` points with gaps, their labels, `span_texto` and the `actual` flag). `404` for a name never seen. A hidden person's panel still answers: hiding is presentation only, and every read is public. |
| `GET /api/movimientos/vista?persona=&tipo=&q=&periodo=` | no | The Movimientos screen: `participantes` (chips by shares, with `activo`) and `grupos` by month (`titulo`, `anio`, `conteo`), newest first, each movement with its `id`, signed amount and its `etiqueta_tipo`, `cuando` and `detalle` texts. `tipo` and `periodo` are validated (`400`); a period of months counts calendar months and clamps the day. Rows on the same date come newest first. |
| `GET /api/resumen?trm=` | no | The Resumen screen already resolved (`app/summary.py`): current value in USD and COP, contributed, gain and return in USD and COP, share price, the four sparkline series, the visible participants (more than the share tolerance, by shares descending) each with share %, value, returns and gain series, `oculto_pct` and the setup `pasos`. `trm` is optional: absent, it uses the last valuation's rate, else 1; `0` or less answers `422`. The frontend sends `trm` only when it holds a real rate (`S.trm`). |
| `GET /api/grafica/hero?trm=` | no | The hero chart already resolved (`app/hero.py`): for each range (`1W`, `2W`, `1M`, `3M`, `6M`, `1A`, `todo`) the `puntos` (real date `fecha`, axis date `eje`, `ganancia_periodo` and the change against the first point), the range's `cambio_pct`, `cambio_cop_pct` and `cambio_trm_pct`, and the `spots` (min, max and where today falls) of the USD, COP and TRM tiles. Above 150 points it downsamples with LTTB. |
| `GET /api/trm` | no | `{trm, fresca}`: the COP/USD rate from datos.gov.co, cached an hour in memory. `fresca: false` means the source failed and this is the last good rate, served for at most 7 days; `502` if there never was one or it is older. |
| `POST /api/movimiento/conversion` | no | Body `{monto, monto_cop?, trm_dia?, trm?}`: the COP and the applied rate derived from whichever the person typed, and the warning sentence when the rate is far from today's `trm`. |
| `POST /api/movimiento/preview` | no | Body `{persona, tipo, monto, valor_total, retiro_total, trm?, fecha?}` (it runs the same `prepare_movement` as the write, so it rejects exactly what `POST /api/movimiento` rejects, including a missing TRM): the shares, prices before and after, the price change, the person's share before and after, `aviso` (nobody keeps shares) and `nota` (the burned shares of a total withdrawal), computed with `calcular_movimiento` and `validate_saldo` but never stored. Same `400` messages as the write (not an active participant, shares above the balance). |
| `GET /api/fondo/preview?valor_total=` | no | The share price a valuation would give, its change against the current price and `aviso`; `400` when there is history but no shares. |
| `GET /api/export` | no | The three tables as `.xlsx`. Public like every read; the measured cost and why the proxy should rate-limit it are in DEPLOYMENT.md. |
| `POST /api/auth/verify` | `X-Admin-Key` | Checks the key without writing. |
| `POST /api/movimiento` | `X-Admin-Key` | Every write (`/movimiento`, `/fondo`, `/participante`) accepts an `Idempotency-Key` header (up to 100 characters): the same key on the same endpoint within 10 minutes answers the first result and inserts nothing again, so the browser can retry a save whose answer was lost. The key is tied to the body the client sent (an omitted `fecha` does not count as data, since the server stamps it per request): the same key with other data answers `409` and writes nothing. The window the browser may reuse a key for travels as `meta.idempotencia_reuso_s` (540 s, a minute under the store's). `{fecha?, persona, tipo, monto, monto_cop?, trm_dia?, retiro_total, fondo: {valor_total, trm}}`. An aporte needs `monto_cop` or `trm_dia`; without `fecha` the backend stamps the Colombian time. Inserts the movement and the valuation after it in one transaction. |
| `POST /api/fondo` | `X-Admin-Key` | `{fecha?, valor_total, trm?}`: a valuation with no movement; without `trm` it uses the last valuation's rate. |
| `POST /api/participante` | `X-Admin-Key` | `{fecha?, nombre, accion}`. |
| `POST /api/import` | `X-Admin-Key` | Replaces the three tables from an `.xlsx` (multipart field `file`). |

- Write fields use the read vocabulary (`monto`, `valor_total`); fields the server computes are rejected (`extra="forbid"`), and `trm` may be `null`, which uses the last valuation's rate.
- Reads that take `trm` (`/resumen`, `/participantes/{nombre}`, `/grafica/hero`, the previews) treat it as optional: without it they use the rate of the latest valuation, and a value of `0` or less answers `422`, as in a write body. `/api/resumen` says which rate it used: `trm` and `trm_origen` (`viva`, `valuacion` or `ninguna`).
- Dates are compared as stored text, the way `ORDER BY fecha, id` orders them. A write is rejected with `400` when its `fecha` is earlier than the latest valuation, and a movement or participant action also when it is earlier than that person's last participant entry; a participant action is further rejected when earlier than that person's last movement. A date without time (`2026-02-01`) means `00:00` that day, so it is rejected if the same day already has a later record: send the time. An import is exempt.
- Two percentages, on purpose. Period figures (hero ranges other than `todo`, the person panel's periods) are the gain of the period over the capital at stake, `period_gain_pct`. The whole-history figure (Resumen, the person's `lados`, and the hero range `todo`) is the gain over everything contributed, `returns`, so its sign always matches the gain and the two screens agree. Both live in `domain.py`.
- Every successful write answers `{ok, message}`: a ready-to-show message in Spanish (an import returns no per-table counts, only the figures inside `message`). After any write the frontend fetches everything again, skipping only the exchange-rate request (`fetchAll({ trm: false })`).
- Every error is `{"detail": "<text>"}` in Spanish:
  - `422`: `"<Etiqueta>: <mensaje>"`, several joined with `"; "`. Unknown fields are `"Campo no permitido: x"`, a bad `tipo` or `accion` lists the valid options, and a malformed body says so.
  - `400`: a business rule (`DomainError`), such as a withdrawal above the person's shares, a valuation with history but no shares, no TRM available, or an invalid import file.
  - `401` wrong key, `413` body or file too large, `429` too many failed logins (with `Retry-After`: seconds left in the window), `503` database locked or unreadable and `500` for anything unexpected (same `{"detail"}` shape, the traceback only in the log).
  - `404` and `405` answer "No encontrado" and "Método no permitido".

## Project structure

```
index.html                 Vite shell
LICENSE, README.md         AGPL-3.0 and the project overview
.github/                   The CI workflow (workflows/docker.yml: tests, image smoke test and publishing to GHCR) and SECURITY.md (how to report a vulnerability)
package.json, package-lock.json, vite.config.ts, tsconfig*.json  Frontend build, tests and typecheck (the tsconfig files and the playwright config are in the CI paths filter)
.dockerignore              What the image build context leaves out
CLAUDE.md                  Guide for Claude Code: commands, invariants and the reasons behind them
docs/                      This documentation (ARCHITECTURE, DEPLOYMENT, DEVELOPMENT) and the README screenshots in docs/img
docker-compose.yml         Local build and the published image on :8080, with the container hardening
.env.example               Deploy-time variables, documented in DEPLOYMENT.md
public/                    Icons and theme.js (applies the saved theme before first paint)
src/
  main.tsx, App.tsx        Entry point; data refresh, navigation, theme toggle and load errors
  api/                     backend.ts: all HTTP I/O, including the exchange rate through `/api/trm`
  state/                   state.ts (in-memory snapshot, meta, avisos, TRM), config.ts (API URL, participant color count)
  theme/                   theme.ts (light/dark, cssVar, withAlpha), motion.ts (transitions and the reveal presets)
  styles/                  index.css imports one CSS file per responsibility; tokens.css has both themes
  utils/                   Dates, money format and input, gain phrase, tone, movement type options, participant color, error messages, tabs
  test/                    network-stub.ts (the fetch stub shared by the api tests) and movement-form-kit.ts (the Admin form test kit), never imported by the app; tests live next to the code as `*.test.ts(x)`
  components/
    admin/                 Admin screen: AdminLock, and one folder per task (movement/, fund/, participants/, import/) each with its form and hook; shared/ has the date picker hook, previews, the write guard and the small widgets
    charts/                Hero chart, participant bar charts, hero-series.ts (timestamps of the backend's points), ranges.ts (labels from `meta`), period-points, bar-charts, bar-layout, chart-options and ticks (the Chart.js configuration)
    summary/               Resumen screen (renders `S.resumen`) and the TRM tile logic (trm-tile.ts)
    movements/             Movimientos screen: chips, person panel and timeline (`useRemote` fetches the backend views and pauses while the tab is hidden)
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
    hero.py                The hero chart series (`build_hero`): ranges, cutoffs, backward-fill, LTTB, period changes and spots
    preview.py             The live previews of a movement and a valuation, over `domain.py`
    movement_flow.py       `prepare_movement`: the one path (active person, rate, shares, balance check) the write and its preview share
    writes.py              `write_movement`, `write_valuation`, `write_participant`: each write route's transaction (lock, date check, rules, inserts)
    idempotency.py         The in-memory `Idempotency-Key` store (10 minutes, 1,000 entries, tied to the body of the first request; the browser keeps one key per endpoint until an answer settles it)
    meta.py                `build_meta()`: the constants, labels and enums sent as `meta` in `GET /api/all`
    trm.py                 The exchange rate from datos.gov.co with an in-memory cache and a stale fallback
    figures.py             Shared helpers: daily snapshots, TRM resolution, COP of a movement, running totals, returns
    summary.py             The Resumen figures (`build_resumen`): participants, shares, returns and series, ported from the old frontend formulas
    catalog.py             The movement and chart periods and the hero ranges (named tuples), and the period check
    domain.py              Every business rule: share calculation, column bounds and enums, COP of a movement, warnings (`DomainError`)
    kinds.py               The movement and participant-action names (`aporte`, `retiro`, `agregar`...), a leaf module so messages and domain share them
    withdraw_all.py        The "Retirar todo" suggestion and the validation of its amount and fund value (one rule, both sides)
    gains.py               Gain noise, `pct_of`, the period percentage and the whole-history returns (one capital for hero, Resumen and panel)
    dates.py               Date validation and normalization, the Colombian clock and `add_months`
    messages.py            Success messages and validation texts in Spanish
    panel_messages.py      The texts of the person panel, the freshness line, period spans and the setup steps
    rates.py               Which TRM a read or a write uses: the browser's, the last valuation's, or the one typed for a first contribution
    labels.py              Period and "everyone" labels, and the field names used in validation errors
    xlsx_messages.py       The Spanish messages of the xlsx import (sheet, row and column of a failure)
    http_messages.py       Texts of the auth, size and unexpected-error responses
    errors.py              Handlers that turn validation, domain and HTTP errors into `{detail}` in Spanish
    demo.py, demo_data.json  `python -m app.demo`: loads a demo fund into DB_PATH, dates shifted to the current week (not copied into the image)
    db.py                  Schema, connection helper, queries and the import swap (`replace_all`)
    backups.py             Atomic snapshots and rotation
    xlsx.py                xlsx export/import format, limits and validation (`InvalidWorkbook` is a `DomainError`)
  tests/                   pytest by feature (one `test_*.py` per area: auth, backups, backdating, bounds, conversion, hero, import, participants, preview, trm and so on); see DEVELOPMENT.md; conftest.py and helpers.py are shared; fixtures/*.json hold cases generated from the old frontend formulas (shares, resumen, participants, hero); they must not be regenerated to make a suite pass
  requirements*.txt        Direct dependencies
  requirements*.lock       Pinned with hashes, what the image and CI install
playwright.config.ts       At the repo root on purpose: it is part of the CI paths filter and `npm run e2e` runs from there
e2e/                       Playwright against the built app and a real backend (contribution, errors, valuation, import: four `smoke.*.e2e.ts` files sharing one database; the valuation and import ones seed what they need through `seed.ts`)
Dockerfile                 Node build stage, then the Python runtime serving dist/
```

## Data and storage

One SQLite file (`/data/fondi.db`) with three append-only tables. The backend only ever inserts; the one exception is an import, which replaces all three tables after taking a backup.

| Table | Holds |
|---|---|
| `historial_fondo` | Valuations: total value, share price, shares outstanding and exchange rate at a point in time. Several per day are allowed; the backend serves the last one per day (`daily_snapshots`). |
| `movimientos` | Contributions and withdrawals: person, USD amount, share price used, shares (negative for a withdrawal), COP paid and the day's rate. |
| `participantes_config` | Log of `agregar`/`quitar` (who can receive movements) and `ocultar`/`mostrar` (who is shown, in the dashboard and in the movement form). The latest action per person wins. |

Invariants the code relies on:

- Every read comes back `ORDER BY fecha, id` and the backend resolves "latest" by that order; the frontend resolves nothing.
- A movement and the valuation right after it are inserted in one transaction.
- A withdrawal can't take a person below zero shares (`400`), except through an import, which loads history as-is.
- A total withdrawal (`retiro_total: true`) burns exactly the shares the person holds in the DB; `monto` is what they actually received, and it must stay within 10 % (at least US$ 1) of shares x the current price (`RETIRO_TOTAL_TOLERANCE`): a stale "Retirar todo" amount is rejected by the backend with the figure to expect, so the frontend keeps no copy of that rule. The fund value typed after it must also match what the last valuation leaves once the payout is out (same 10 % / US$ 1 tolerance on the valuation). Emptying the fund by value with a partial withdrawal floors `cuotas_circ` at 0 instead of storing float dust below zero. Below `1e-6` shares (`TOLERANCIA_CUOTAS`, backend only), a person or the fund counts as empty.
- Every contribution has a COP amount above zero, since COP gains use it as the cost. A withdrawal stores `monto * fondo.trm` and that rate; the server ignores any COP figures the client sends. Older withdrawal rows with 0 may exist, and the frontend falls back for them.
- Names are trimmed, 1 to 80 characters, with no control characters; dates must be real and are stored as `YYYY-MM-DD` or `YYYY-MM-DDTHH:MM[:SS]`. The import applies the same functions.

Import limits (numbers in [DEPLOYMENT.md](DEPLOYMENT.md#import-limits)) are checked before and while parsing (messages in Spanish, status `400` unless noted). The workbook is opened read-only so a cell declared far away can't allocate its whole range. The import also needs the required columns of each sheet, a COP amount above zero on every contribution, and valid `tipo`, `accion`, names and dates, reporting the sheet and row of the first failure.

Backups are `*.auto.bak` (every `BACKUP_INTERVAL_H` hours) and `*.preimport.bak` (before each import), written atomically with mode `0600` on the same volume. Details in [DEPLOYMENT.md](DEPLOYMENT.md#backups-and-restore).

## Glossary

Code and UI use Spanish terms; this doc uses the English ones.

| In code | In English | Meaning |
|---|---|---|
| `cuota` | Share | Unit of ownership. A person's stake is their share count. |
| `precio_cuota` | Share price | Fund value / shares outstanding. |
| `cuotas_circ` | Shares outstanding | Sum of every movement's shares. |
| `aporte` / `retiro` | Contribution / withdrawal | Money in or out, converted to shares at the price right before it. |
| `valuación`, `historial` | Valuation | A fund value confirmed by the admin; changes the price, not the shares. |
| `TRM` | Exchange rate | Official COP/USD rate of the day, from datos.gov.co through the backend. |

## Decision log

| Decision | Why | Trade-off |
|---|---|---|
| Append-only log, no UPDATE or DELETE | A financial history edited in place loses its audit trail, and a bad edit is invisible. | Corrections go through export, edit and import; every import takes a DB backup first, and related writes go in one transaction. |
| Share price comes from the value typed after the movement | Using the last saved valuation let a newcomer buy shares at a stale, lower price and ride earlier gains (dilution). | The admin must type the real fund value at every movement; a regression test covers the dilution case on both sides. |
| Total withdrawal burns shares, not a USD amount | Converting the balance to shares through a price left ~1e-13 shares behind; once the fund was emptied, the next contribution priced at 0 / 1e-13 and got a `400` forever. | Any gap between the amount received and the fund value after lands on the remaining participants; if nobody remains, the next contribution takes it. |
| The backend computes shares, and also the Admin preview | The browser's figure must not decide persisted numbers, and a second copy of the math drifted (four known divergences with `domain.py`). | One implementation. The forms call the preview endpoints, so each change of the amount costs a debounced request, and the confirmation step calls the preview once more before the write. |
| One container serves the SPA and the API | It runs on one home server behind Portainer; two services would double the deploy surface. | The split stays possible with `SERVE_STATIC=0` and `VITE_API_BASE_URL`, no code changes. |
| SQLite with stdlib `sqlite3`, no ORM | Three flat tables, one writer, kilobytes of data. | No migrations framework: `init_db()` only creates missing tables and sets `PRAGMA user_version = 1` as a write probe, so a schema change needs a manual migration. |
| One password, no session, rate limit per client | A private family app; the simplest thing that can't be guessed for free. | Every write resends the key. The limit lives in memory, counts IPv6 per `/64`, never resets on a correct key, resets on restart and needs `TRUST_PROXY` behind a proxy. |
| Business rules and thresholds come from the backend | Two copies of a constant or a warning rule drift; the UI should render what the server decided. | The frontend needs `meta` and `avisos` from `GET /api/all`; it ships an empty `EMPTY_META`, so nothing is duplicated and the screens wait for the first load. What is left in the frontend is formatting of given values, input masks, UI state and the localStorage TRM fallback (listed in `CLAUDE.md`). |
| Resumen and Movimientos are computed by the backend, and so is "today" | The frontend used to filter, sort, group and derive every figure from the raw tables, so each rule existed twice and the UI had to refetch and recompute everything. The backend now answers one request per screen and the browser only renders. | The server runs in UTC and "today" in Colombia after 19:00 would be tomorrow, so `today_local()` uses a fixed UTC-5 offset, stamps writes sent without a date and rejects future dates; no read takes a `hoy` parameter, tests freeze the clock instead. Movimientos filters cost a request per change (the search is debounced and stale requests are aborted). The hero chart series and the share previews are backend endpoints too, and `S.fondo` replaces the raw history and movements in the browser. |
| Dependencies and base images pinned with hashes and digests; Actions follow the latest major tag | A reproducible build, and a poisoned or surprise upgrade can't reach the image. | No automatic updates: locks and digests are refreshed by hand ([DEPLOYMENT.md](DEPLOYMENT.md#dependency-locks-and-base-images)). GitHub Actions are pinned by major tag, not by commit SHA: a retagged action can reach the job that publishes, and refreshing SHAs by hand was judged not worth it for a personal repository. |
| Security headers sent by the backend, not a `<meta>` tag | The same HTML is served by Vite in dev against a backend on another port; a `'self'` policy in the markup would break it. | The policy only applies when the backend serves the build; new external assets must be added to it. |
| The return is the gain over everything contributed | A return by share price ignored withdrawals, so after leaving and coming back it carried the opposite sign to the gain beside it. | It is not the fund's price return; a person who withdrew a lot shows a larger percentage on a smaller stake. |
| Amounts have a floor (0.01 USD) and every stored figure a ceiling | A denormal amount derived an infinite rate and a huge one overflowed to `inf`, leaving reads at 500 or an export that could not be restored. The derived COP and rate are checked like the typed ones. | A real contribution below one cent is rejected. |
| A fund with value but no shares keeps that value (owner decision pending) | After a total withdrawal that leaves value behind, the next contribution is priced at the base price and absorbs it. Rejecting it, or demanding `valor_total == monto`, would change a money rule. | The admin must type 0 as the value after the last total withdrawal; the withdrawal preview warns when value is left behind. |
| Import replaces everything, no merge | A restore must be predictable; merge and dedup logic would be the riskiest code in the app. | It is destructive by design: a confirmation dialog and a pre-import backup guard it. |
