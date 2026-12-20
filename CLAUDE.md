# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository. Code structure, symbols and call paths come from CodeGraph (`.codegraph/`); this file only keeps what the code can't tell you: commands, invariants and the reasons behind non-obvious decisions.

How the system works and why (layers, API contract, project tree, decision log): `docs/ARCHITECTURE.md`. Deploy, every environment variable, CI, locks and backups: `docs/DEPLOYMENT.md` (the env var table lives only there). Setup and conventions: `docs/DEVELOPMENT.md`.

## What this is

"Fondi" — dashboard for managing a mutual-fund-style investment pool: several participants contribute/withdraw USD at different times, and each one owns a fraction of the fund measured in "shares" (like a collective investment fund). Shows fund value, share price, individual ownership, and returns in USD and COP.

## Commands

```bash
npm install
npm run dev       # http://localhost:8080 — needs the backend running separately (see below)
npm run build     # generates dist/ (what the root Dockerfile copies into the image)
npm run preview   # serves dist/ to verify before deploying
npm run typecheck # tsc --noEmit
npm test          # vitest — share math, derived figures, chart builders, shared components
npm run e2e       # playwright — builds dist/, starts the backend on a temp DB; contribution, wrong key and over-balance withdrawal

# Backend, for local frontend dev
cd backend && python -m venv .venv && source .venv/bin/activate
pip install --require-hashes -r requirements-dev.lock
ADMIN_PASSWORD=whatever ALLOWED_ORIGINS=http://localhost:8080 uvicorn app.main:app --port 8000 --reload
cd backend && python -m pytest

# Docker (multi-stage build: node build → python/FastAPI runtime, one image)
docker build -t fondi .
docker run -p 8080:8000 -e ADMIN_PASSWORD=whatever -v fondi-db:/data fondi
```

There's no linter configured. Tests: `pytest` for the backend (by feature in `backend/tests/`) and `vitest` for the frontend. `npm run typecheck` validates the React/TypeScript boundary. CI (paths filter, jobs, publishing rule) is described in `docs/DEPLOYMENT.md#ci`; only a push to `main` that passes everything publishes `ghcr.io/<user>/fondi:latest`.

Regenerate `backend/requirements*.lock` with `uv pip compile` after touching a `requirements*.txt` (commands in `docs/DEPLOYMENT.md`); base-image digests in the `Dockerfile` are refreshed by hand.

To test changes without hitting the real backend, set `MOCK_MODE = true` in `src/state/config.js`.

`S` (`src/state/state.ts`) is the API snapshot in memory — if the browser hasn't completed a recent `fetchAll()`, everything derived from `src/domain/computed.js` (latest valuation, share price, shares outstanding and the hero series) is stale; the Resumen, the participant list and the Movimientos views come from their own endpoints. After a write, `fetchAll({ trm: false })` skips the exchange-rate fetch. React owns only UI state.

## Backend rules

Layout: `create_app(settings)` in `app/main.py` wires middleware and the router from `app/routes.py` (`build_router`); settings and limits are in `app/config.py`. New top-level routes go in the router, before the static mount.

- **`GET /api/all` queries carry an explicit `ORDER BY fecha, id`** (`db.py`): without it rows come back in insertion order, which after an import is whatever order the xlsx had — and the frontend resolves "latest action per participant" and "latest valuation" positionally, so unordered rows silently change who counts as active.
- **`GET /api/resumen` resolves the Resumen screen in the backend** (`app/summary.py`, `build_resumen`): totals, returns in USD and COP, the sparkline series, visible participants with share % and returns, `oculto_pct`, setup `pasos`. The frontend (`S.resumen`, filled by `fetchAll`) only renders it; the figures used to come from `computed.js` and `resumen-cases.json` (generated from that code) is the reference the backend tests check. `?trm=` is sent only when `S.trmReal`; otherwise the backend uses the last valuation's rate, so with an estimated TRM the COP figures differ from the old 4000 fallback. The request starts after the TRM settles (it needs the rate), so a slow TRM still delays the first paint as before. `MOCK_MODE` leaves `S.resumen` empty.
- **Movimientos is resolved in the backend too.** `GET /api/participantes` (`app/participants.py`, `build_participantes`) lists everyone known (active plus anyone with movements) with `activo`, `oculto`, `cuotas`, `valor_actual` and `posicion` (rank by shares among the visible, which the frontend turns into the participant color; `null` for hidden). `GET /api/movimientos/vista?persona&tipo&q&periodo&hoy` (`app/movements_view.py`) filters (person, type, accent-insensitive name or rounded amount, period), orders newest first, groups by month and adds `saldo_pct` to each withdrawal (share of the person's balance just before it). `GET /api/participantes/{nombre}?trm&hoy` (`build_panel`) returns the panel: `estado` (`nuevo`/`activo`/`cerrado`), contribution count, first date, last withdrawal, share %, the USD and COP sides already computed (`lados`) and the week/month/year summaries (`app/periods.py`, `period_summary`). `hoy` is the browser's `todayLocal()`: the server is UTC and "today" after 19:00 in Colombia would be tomorrow; absent, the server date is used. The frontend refetches on every filter change (`useRemote`, aborting stale requests) and after each write (`revision`). `participants-cases.json` (generated from the old JS) is the reference for `test_participants_view.py`.
- **Participant rules live in the backend** (`app/people.py`): names compare case-insensitively. `agregar` of an active name (any case) or of a known name with another spelling answers `400` "Ya existe el participante X"; `quitar` needs an active participant, `ocultar`/`mostrar` a known one, and the stored spelling is the one written. `POST /api/movimiento` needs an active participant (hidden ones still receive movements; `quitar` is what blocks) and stores the registered spelling. All of it runs inside the write transaction. The import skips these rules like the others: a restore loads history as-is. Backend tests mark `@pytest.mark.team` to start with `TEAM` already added.
- **`GET /api/all` also sends `meta` and `avisos`.** `meta` carries the constants the UI must not duplicate (enums, `tolerancia_cuotas`, auth limits, TRM warning threshold, the movement period filter and the chart periods) and `avisos` the warnings decided in the backend (`cuotas_inconsistentes`: `SUM(cuotas)` vs the latest `cuotas_circ`, > 0.01, which catches an import with complete `historial` but incomplete `movimientos`). The frontend ships `DEFAULT_META` identical to the backend until the first load.
- **`secrets.compare_digest` compares `X-Admin-Key` on bytes, not str** (`auth.py`) — on `str` it raises `TypeError` for any non-ASCII key, which surfaced as a 500 instead of a 401. Amounts have a lower bound but deliberately no upper bound (the fund has no natural ceiling).
- **`POST /api/movimiento` rejects a withdrawal that exceeds the person's shares** (`400`, `validate_saldo`). A typo'd withdrawal would leave that participant permanently negative with no way to undo it. The frontend checks the same rule first via `excedeSaldo()`, but the server-side check is the one that can't be bypassed. `POST /api/import` deliberately skips it: a restore has to load history as-is.
- **`retiro_total: true` burns the person's exact shares; `monto` is what they received.** The old "Retirar todo" sent `shares × price` in USD and float error left ~1e-13 shares; after the last holder left, every contribution priced at `0 / 1e-13` and answered `400`. `TOLERANCIA_CUOTAS` (1e-6, reaches the frontend as `S.meta.tolerancia_cuotas` through `shareTolerance()`) also treats existing residue as an empty fund in `calcular_movimiento()` / `calcularCuotas()`. Partial withdrawals stay in USD: the admin knows dollars, not shares.
- **`POST /api/movimiento` requires a nested `fondo` (`valor_total`, optional `trm`) and inserts both rows in one transaction.** The backend computes the shares itself (`calcular_movimiento()`, `app/domain.py`) and rejects client-sent `cuotas` and unknown fields (`extra="forbid"`; the old `monto_usd` / `valor_total_usd` answer `422`, only the xlsx import still accepts them as aliases). A movement without its valuation would leave the old price against the new share count. Don't split it into two requests or trust the browser's figure.
- **`fondo.trm` is `null` unless the browser holds a real rate** (`S.trmReal`): the hardcoded 4000 fallback is never sent, the backend uses the last valuation's rate and answers `400` if there is none. In a withdrawal the backend ignores the client's `monto_cop`/`trm_dia` and stores `monto × trm` and that rate; older rows with 0 still exist, so the frontend keeps a fallback.
- **Every successful write answers `{ok, message, invalida}`** (the import too, with no `counts`; its figures are inside `message`). The Spanish message is built by the backend (`messages.py`). `invalida` lists the tables that changed, but the frontend doesn't read it: it shows `message` and refetches `/api/all` in full. Don't build partial-refetch logic on it without wiring it first.
- **Errors are always `{"detail": "<string>"}`, in Spanish** (`errors.py`): `422` as `"<Etiqueta>: <mensaje>"` (several joined with `"; "`; unknown fields are `"Campo no permitido: x"`, a bad `tipo`/`accion` lists the valid options, invalid JSON has its own text), `DomainError` as `400` (including the missing-TRM case and `InvalidWorkbook`), `404`/`405` as "No encontrado" / "Método no permitido", plus `401`, `413` and `429`. FastAPI's default `422` echoes the received value, which for `inf` can't be serialized (it became a `500`), and its list of objects rendered as `[object Object]` in the Admin form.
- **`app/domain.py` holds every business rule and constant** (`COLUMN_BOUNDS`, `ENUM_COLUMNS`, `TOLERANCIA_CUOTAS`, `PRECIO_BASE`, `cop_del_movimiento`, `validate_saldo`, `calcular_valuacion`, `build_avisos`) and raises `DomainError`, which one handler turns into a `400`. The pydantic schemas and the xlsx import read the same `COLUMN_BOUNDS`/`ENUM_COLUMNS`, so a rule changed there applies to both paths. Don't copy a bound or an enum into `schemas.py` or `xlsx.py`.
- **Names and dates are normalized in the backend** (`clean_name`, `normalize_fecha`): names 1–80 characters with no control characters, dates real and stored as `YYYY-MM-DD` or `YYYY-MM-DDTHH:MM[:SS]`. The import applies the same functions, so the sort by `fecha` stays valid.
- **`require_admin` rate-limits failures per client** (`AdminGuard` in `auth.py`; 10 per 300 s → `429`, constants in `config.py`). One password, no session, so guessing was otherwise free. IPv6 clients are keyed by their `/64` and a correct key does not reset the count, so neither rotating addresses nor interleaving the right key buys attempts. The in-process dict resets on restart and isn't shared across replicas — fine, this is a single container. The lockout is per origin, not per key: even the correct key gets `429`, which is why the unlock flow surfaces the backend's `detail`.
- **`AdminGuard.client_ip()` only reads `X-Forwarded-For` when `TRUST_PROXY` is set** (off by default; it takes the last address, the one the proxy appends). Behind a proxy every request carries the proxy's IP, so one failure would lock out everyone; exposed directly, the header is client-supplied and trusting it bypasses the limit. Keep it opt-in per deploy.
- **Pydantic models use `allow_inf_nan=False` and `_to_float()` (xlsx) rejects non-finite cells.** `inf` satisfies every `gt`/`ge` bound and both `json.loads` and `float()` accept it — an infinite amount was stored with a `201` and from then on `GET /api/all` answered `500` forever, with no way to delete the row.
- **`POST /api/import` is destructive by design**: `replace_all()` deletes the 3 tables and reloads them (missing sheets import as empty) — predictable restore, no merge logic. `replace_all()` takes the write lock (`begin_write`) and calls `backup_db(..., PREIMPORT)` inside it, so a movement can't land between the backup and the `DELETE`; the frontend asks for confirmation in a `<dialog>` (`ConfirmDialog`). Guards, each from a real failure:
  - `BodySizeLimit` (`limits.py`) caps any POST body at `MAX_IMPORT_BYTES` + 64 KB before FastAPI parses it (`413`); the upload is also read in 1 MB chunks against `MAX_IMPORT_BYTES`, and the xlsx is checked against 20 MB uncompressed (zip bomb). Each sheet is read with `read_only=True` and capped at 100 000 rows and 30 columns (`MAX_XLSX_ROWS`/`MAX_XLSX_COLUMNS`): a single cell at `XFD1048576` reserved over 3 GB in normal mode. Error messages are in Spanish.
  - A sheet missing any of `REQUIRED_COLUMNS` aborts with `400` — the parser defaults unknown columns to `0`/`""`, so wrong headers used to wipe the DB and load all-zero rows.
  - Every `aporte` needs `monto_cop > 0`: the COP gain takes it as the contribution's cost. `POST /api/movimiento` and the Admin form enforce the same rule.
  - `tipo`/`accion` are validated against the API enums; unknown values abort with sheet and row number. Dates are normalized whether Excel stored text or a real date.
  - The export marks text cells as strings so a name starting with `=` is never run as a formula in Excel.
- **Backups are `*.auto.bak` and `*.preimport.bak`, 5 of each, atomic (`.tmp` + rename), mode `0600`** (`backups.py`). Separate rotations because a burst of automatic snapshots would otherwise push out the pre-import one that protects a restore; legacy untyped `.bak` count as pre-import. **`BACKUP_INTERVAL_H` waits out what remains of the interval since the newest `.auto.bak` mtime, with a 60 s startup grace**, so pytest and short runs never write one and frequent restarts don't postpone the snapshot forever.
- **Security headers (CSP etc.) are set in an HTTP middleware (`security_headers`, policy in `config.py`), not a `<meta>` in `index.html`**: the same HTML is served by Vite in dev against a backend on another port, and a `'self'` CSP in the markup would break HMR and calls to `:8000`. `connect-src` must keep `https://www.datos.gov.co` (TRM) and `style-src` needs `'unsafe-inline'` (inline `style=`). Any new external asset is blocked until listed there.
- **Keep `ADMIN_PASSWORD`'s `"admin"` default** in both `app/config.py` and `docker-compose.yml`: the app must never become unusable because the var was forgotten. The startup log warns while it is a default value.
- **The static mount is conditional (`if settings.serve_static and os.path.isdir(settings.static_dir)`)** and registered last in `create_app()`: Starlette's `StaticFiles` 500s on every request if the directory is missing (standalone dev, pytest), and routes match in registration order.
- **CORS (`ALLOWED_ORIGINS`, default empty = same origin) still matters though prod is same-origin**: in dev, set it to `http://localhost:8080`; there the frontend is on `:8080` and the backend on `:8000`, and `X-Admin-Key` forces a preflight on every admin `POST`. Removing it broke every Admin write in dev — caught only in a real browser, since `curl` doesn't send preflights.
- **Share math parity**: `backend/tests/fixtures/cuotas-cases.json` feeds both `test_cuotas_parity.py` and `src/domain/cuotas.parity.test.js`. Don't regenerate it to make a suite pass.

## Architecture

**One image, one container, one `uvicorn` process** serving both the SPA and `/api/*`. **The runtime stage runs as uid `10001`**; `/data` is `chown`ed before `VOLUME` so a fresh volume inherits that owner. A volume from an older root-running image needs a one-time `chown` (`docs/DEPLOYMENT.md`), so don't change the uid casually. `init_db()` ends with a `PRAGMA user_version = 1` write probe because without it the container came up healthy on a read-only volume and only the saves failed, in production.

**The backend only does `INSERT` — append-only log, no UPDATE/DELETE.** A bad write can only be undone by exporting the xlsx, editing it and importing it back. That's why writes that belong together are one transaction and why the import takes a backup first.

### Participants

- `active_names()` (`app/people.py`) takes the latest `agregar`/`quitar` per name **by sorting on `fecha`, not arrival order**: after an import an old `quitar` below a newer `agregar` would drop an active participant. The backend `ORDER BY` makes it redundant in the normal path; keep both, the failure is silent.
- `visible_names()` (active ∪ anyone in `movimientos`, minus hidden) is what the summary, the chips and the colors use, so someone with real shares never disappears for leaving the active list. Removing a participant never deletes history or shares.
- **`agregar`/`quitar` decide who can receive movements; `ocultar`/`mostrar` decide who is shown** (`hidden_names()`, `oculto` in `S.participantes`). They're stored independently, but a hidden participant disappears everywhere except Admin → Participantes, the movement form included (it lists `S.participantes` with `activo && !oculto`); fund totals still count their shares.

### The "shares" model

The math lives twice: `backend/app/domain.py` (authoritative, persisted) and `src/domain/cuotas.js` (Admin preview and pre-check). Change both, add the case to the shared fixture and run both suites. The frontend pre-check (`movementAmountsError()` in `src/components/admin/movement-payload.ts`) also repeats the backend's exact insufficient-shares sentence, and `movement-payload.test.ts` reads `backend/tests/test_domain.py` as text to compare them: a deliberate coupling, so rewording one side fails the other suite. Why the price comes from the value typed *after* the movement: `docs/ARCHITECTURE.md` (decision log). **Never use `precioCuota()` (the saved checkpoint) to price a new movement** — that was the dilution bug, and `cuotas.test.js` / `test_domain.py` cover it. `precioCuota()` is for display and per-participant values only.

A valuation with no movement is different: there `cuotasCirc()` is correct because shares outstanding don't change.

### Charts

- **The x-axis is `type: 'linear'` over real timestamps, not a category axis** — a 6-day gap must take 6x the width of a 1-day gap (a reported bug).
- **The x-axis (`xAxis()` in `chart-options.ts`) sets `bounds: 'data'`, explicit `min`/`max` and its own ticks in `afterBuildTicks`**: left alone, the `linear` axis inflates `min` to its own round ticks, leaving a phantom gap before the first point.
- **The backward-fill point is clamped to the range edge**, not its real date, or most of the width is wasted on a flat segment outside the range.
- **`tension: 0`**: bezier smoothing with very uneven gaps distorted the line near the edges.
- **The hero plots the period gain, not the fund value**: each point is `heroGain(first, point)`, so the line starts at 0, ends at the figure in the sentence above it and agrees with the range pill. A value line drew a withdrawal as a crash while the headline said +3%. Contributions and withdrawals are deliberately absent (no markers, no contributed line); the fund value lives in the tiles above the chart. Green above zero, red below, split with one gradient at the zero pixel. **The hero chart has no animation** (`animation: false`, explicit request).
- **The hero line is downsampled with LTTB above 150 points, never averaged**, so every hoverable point is a real value and peaks survive.
- **The hero y-axis starts at 0 when the period never went negative** (and ends at 0 when it never went positive): padding both sides added a negative tick to a period that only gained.
- **Period percentages are gain over capital at stake, never share price**: gain / (start value + net contributions). A raw `valor_total` change counts contributions as return, and share-price return disagreed in sign with the person's own gain.
- **Memoize chart rows** (`heroSeries(range)`, the participant panel's points): a re-render of the parent with a new array rebuilt the chart and reset the hover or selection.

### Participant period summary (Movimientos)

- **Buckets are calendar periods, not rolling windows**: `period_summary()` (`app/periods.py`) keeps the last snapshot of each week (Monday start), month or year. The period gain is `(valor − invertido)` minus the previous period's, so a contribution is never counted as gain; `aporte` is the net contributed in that period.
- **The three figures are the period to date**: the backend flags the last bucket `actual` only if it is the current calendar week/month/year for the `hoy` it received, and `currentPeriodPoint()` only reads that flag; otherwise it shows "Todavía no hay valuaciones en este período", never last period's numbers as if they were current. The week/month/year selector is a `tablist` whose single `tabpanel` (`#period-panel`, labelled by the active tab) wraps the figures and both charts. The period charts are read-only (`events: []`, axis rows are plain text): tapping never changes these figures or highlights a bar.
- **A period without a valuation stays as a visible gap** (`gap: true`, no bars, a "Sin valor" chip on both charts like the "Inicio" one, "—" when it does not fit), so the axis follows the calendar and "last 12" means 12 calendar periods. Its gain lands in the next recorded period, which carries `span` > 1 ("4 semanas"). Never carry the previous value forward: that invents a 0 and then a jump.
- **The first period has no gain bars** (it would always read 0): an "Inicio" chip is drawn at the zero line instead.
- **Axis values are HTML, not Chart.js ticks**: each line needs its own color and unit (value + `aporte` under the stacked chart, `US$` / `$` under the gain chart). The rows are aligned to the category centers by padding them with the `chartArea` reported by the `areaSync` plugin, so keep `layout.padding` left/right at 0 and the y axes without visible ticks.
- **Bar thickness is recomputed on resize** (`fitBarThickness()` in `onResize`): a fixed px width overlapped the grouped USD/COP bars on phones, while `categoryPercentage` split sparse groups apart.
- **Narrow panels scroll horizontally with 4 periods in view** (`.bar-scroll` under `@container (max-width: 560px)`, inner width `periods / 4`), start at the latest period and keep both charts' `scrollLeft` in sync so periods stay aligned. This replaced alternating axis labels, which hid half the values on phones.

### Admin form

- **Every field is controlled React state**: on iOS Safari native date/time inputs cleared when their containers were hidden or re-rendered. Keep new fields controlled.
- **The lock screen grid is `minmax(0, 1fr)`**: with an `auto` column the password `<input>`'s intrinsic width (its `size`) set the column's minimum, so on phones the field and the Entrar button spilled out of the card.
- **Every write is guarded against double click** (one `busy` operation): the log is append-only, and a second import would back up the already replaced DB and push a good snapshot out of the rotation.
- **A valuation is blocked with 0 shares outstanding but existing history** (`calcular_valuacion` answers `400`): the "first record" path sets `cuotas = valor` ($1/share), and reusing it after everyone withdrew would invent unbacked shares. First record is `!latest()`, not `!cuotasCirc()`.
- **The movement form warns when the TRM deviates more than `S.meta.trm_desviacion_aviso` from `S.trm`** (`src/utils/trm-deviation.ts`): the rate can't be corrected afterward, so a missing zero would go unnoticed.
- **Backend warnings (`S.avisos`) render as alerts at the top of Admin**; don't recompute them in the client.

### Theme, fonts and colors

- **Dark is the default; light is opt-in** via `data-theme="light"`, persisted in `localStorage` (`fondi-theme`). `public/theme.js` applies it before first paint and is external because the CSP's `script-src 'self'` blocks inline scripts.
- **All colors are CSS tokens** in `src/styles/tokens.css`; the other files in `src/styles/` are split by responsibility and joined by `index.css`. Chart.js can't read CSS variables: charts call `cssVar()` at creation and depend on `useTheme()` to rebuild; canvas gradients use `withAlpha()` because `color-mix()` isn't reliable in canvas.
- **Geist is self-hosted** (`@fontsource-variable/geist`): Google Fonts and `data:` fonts are blocked by the CSP — keep the files above Vite's inline limit.
- **Participant colors are pastels**: text on them uses `--on-pastel`, never white.
- **Money format is `US$ 12.450` / `$ 48.230.000`** via `src/utils/format.js`; callers don't append " USD"/" COP", plain numbers use `fmtN`/`fmtN0`, and signed or share-price figures use `fmtSigned`/`fmtQuotaUsd`. Formatters are module-level — never `new Intl.NumberFormat(...)` in a render path (Chart.js callbacks run per tick).

### Other rules

- **Zero emojis in the UI** (explicit request); `.ok`/`.err` classes carry the state.
- **Never build a date with `toISOString()`** — use `todayLocal()`. It returns UTC: in Colombia everything after 19:00 is already tomorrow.
- **`S.historial` keeps only the last valuation per day** (dedupe in `fetchAll()`), so charts don't zigzag intraday. Raw intraday detail is only in SQLite.
- **`precioCuota()` falls back to `1` only with no history at all**; a saved price of `0` is returned as-is — the old `|| 1` invented value for a worthless fund.
- **TRM is fetched in parallel with `/api/all`, not before it**, with a 4s timeout: awaiting it first left the dashboard on skeletons whenever the third party was slow. On failure it uses the last real rate cached in `localStorage` (`fondi:last-trm`), else the hardcoded 4000. `S.trmReal` is false only for that 4000: the Resumen tile then reads "TRM estimada" (`trm-tile.ts`, with its own screen-reader text, no change figure), and Admin sends `trm: null` so the backend uses its stored rate.
- **`fmtMoneyInput()` restores the caret by counting digits and the decimal comma**, not by index, since separators shift as you type. Deleting a separator itself is still a no-op (would need to know the input was a deletion).
- **Visible text and its screen-reader text come from one function.** `gainPhrase()` (`src/utils/gain-phrase.ts`) builds "ganó / perdió / iba ganando" for the view and the `aria-label`s; `typeFormOptions()`/`typeFilterOptions()` (`movement-types.ts`) build the movement type options from `S.meta.tipos` and `buildMovementPayload()` builds the POST body, so enums and field names aren't repeated in components.
- **Entrance animations use the `reveal*` presets in `src/theme/motion.ts`** (`reveal`, `revealWithExit`, `revealWhen`); don't write ad hoc `initial`/`animate` variants.
- **Names and backend errors render as JSX text** — never reintroduce `dangerouslySetInnerHTML` for them.
- **The admin key is never in the bundle**; every write resends it and the backend validates each request independently.
- **Resumen hides participants with zero shares** (the backend drops them in `build_resumen`); their history stays in Movimientos. The participant rows share one subgrid and every cell has an explicit `grid-column`: the sparkline and the deltas can render nothing, and auto-placement would shift the remaining figures into the wrong column. The per-row sparkline plots gain (`valor − invertido`), not value, so a contribution is not drawn as a jump.
- **Accessibility**: labels use `htmlFor`/`id`, two-input date/time rows are a labeled `role="group"`, the tab bars are real `role="tablist"` with `aria-selected`/`tabIndex` in sync, and option menus are `role="radiogroup"` with keyboard navigation (`PopoverMenu`, `useOptionMenu`).
- **Reuse the shared components** in `src/components/common/` (`Icon`, `Segmented`, `Skeleton`, `PopoverMenu`) instead of writing local variants.
