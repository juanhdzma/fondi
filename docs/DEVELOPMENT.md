# Development

Frontend and backend run as two processes in development: Vite on `:8080` and FastAPI on `:8000`. The frontend calls `http://localhost:8000` when `import.meta.env.DEV` is true, and CORS is closed by default, so run the backend with `ALLOWED_ORIGINS=http://localhost:8080` so the admin requests (which send a custom header and trigger a preflight) work across the two ports.

## Prerequisites

- Node.js 24 (the version the Docker build uses)
- Python 3.13

## Setup

```bash
# Backend
cd backend
python -m venv .venv && source .venv/bin/activate
pip install --require-hashes -r requirements-dev.lock
ADMIN_PASSWORD=whatever ALLOWED_ORIGINS=http://localhost:8080 uvicorn app.main:app --port 8000 --reload
```

```bash
# Frontend, in another shell
npm install
npm run dev     # http://localhost:8080
```

With no `dist/` build next to it, the backend serves only the API.

To work on the UI with data, load the demo fund (6 participants, 96 weekly valuations, shifted so the last one lands in the current week) into a throwaway database and point the backend at it:

```bash
cd backend
DB_PATH=/tmp/fondi-demo.db python -m app.demo
DB_PATH=/tmp/fondi-demo.db ADMIN_PASSWORD=whatever ALLOWED_ORIGINS=http://localhost:8080 uvicorn app.main:app --port 8000 --reload
```

`python -m app.demo` refuses to touch a database that already has data unless you pass `--force`. The screens read the real endpoints, so there is no mock mode in the frontend; use this database to recapture `docs/img`.

## Tests

```bash
npm test                         # vitest
npm run typecheck                # tsc --noEmit for src/ and for e2e/ (tsconfig.e2e.json)
npm run e2e                      # playwright (first time: npx playwright install chromium)
cd backend && python -m pytest   # pytest
```

- **vitest** covers logic and components: the API adapter (including the TRM and preview calls), the Admin write guard (`useAdminActions`), the preview hints, money inputs, formatting, dates, chart transforms, and render tests (`renderToStaticMarkup` with `S` seeded) for Summary, the person panel, the timeline, the movement and fund forms, the lock and the participants panel. Hooks and anything that needs a DOM (`useMovementForm`, `useFundForm`, `useDateTimePick`, `usePreview`, `useRemote`, `Movements`, the dialog) run under jsdom with `@testing-library/react`, selected per file with `// @vitest-environment jsdom`.
- **pytest** is split by feature in `backend/tests/` (auth and its rate-limit window, config, import and export, import limits and rules, backups and their schedule, dates, backdating, bounds, domain rules, errors, messages and texts, movements, the fund valuation, participants, views, periods, the hero, the API contract and request shapes, request limits). Tests that post movements are marked `@pytest.mark.team`, which starts the client with a few participants already added (a movement needs an active one), and the `today` fixture freezes the clock (no read takes a date parameter). `test_preview.py` checks the preview endpoints against what the write stores and `test_trm.py` the rate cache with a fake source. The fixtures in `backend/tests/fixtures/` are reference data, and a suite is never made to pass by regenerating one:
  - `cuotas-cases.json`: share-math cases, run by `test_cuotas_cases.py` against `app/domain.py`.
  - `resumen-cases.json`: Resumen scenarios whose expected figures came from the old frontend formulas (`test_resumen.py`, `app/summary.py` and the endpoint).
  - `participants-cases.json`: the participant list, the person panel with its week, month and year summaries and the Movimientos filters (`test_participants_view.py`), generated from the old frontend code before it was deleted. Fields the backend later stopped sending are dropped from the expected values in the test, and ties on one date are expected newest first.
  - `hero-cases.json`: seven hero-series scenarios (month-end and leap-day cutoffs, intraday and backdated valuations, a withdrawal on a valuation date (that day's valuation stays on the chart), an empty fund and a 420-day fund that gets downsampled), generated from the old frontend code (`test_hero.py`).
  - `request-shapes.json`: the fields of the POST bodies. `test_request_shapes.py` fails when a model in `schemas.py` gains or loses one, and `src/components/admin/movement/request-shapes.test.ts` fails when the payload the frontend builds no longer matches; change both on purpose.
  - `contract-shapes.json`: the keys of every read endpoint. `test_contract_shapes.py` fails when the backend renames a field, and `src/state/contract-shapes.test.ts` fails when the frontend's empty snapshots (`EMPTY_META`, `EMPTY_SUMMARY`...) no longer match; change the fixture on purpose and update `state.ts` with it.
  The fixture comparison (`assert_same` in `helpers.py`) checks only the keys the fixture has, so new response fields get their own tests (`test_texts.py`, `test_conversion.py`).
- **playwright** (`e2e/`) runs against the real stack: it builds `dist/`, starts the backend on a temp database and covers, in four `smoke.*.e2e.ts` files that share one database, recording a first contribution in Admin (visible in Resumen and Movimientos), a wrong admin key, a withdrawal above the person's balance, a valuation and restoring an exported backup. Each file seeds what it needs through `e2e/seed.ts`, so it also passes alone. It uses `backend/.venv` when present, otherwise `python` on the PATH.

CI runs on pushes to `main` that touch app files (not docs-only changes), plus a weekly scheduled run that re-checks the dependency audits: pytest, `pip-audit`, `npm audit`, vitest, typecheck and the e2e, then a smoke test of the built image. Only `main` publishes. The jobs are described in [DEPLOYMENT.md](DEPLOYMENT.md#ci).

## Build

```bash
npm run build     # dist/, what the Dockerfile copies into the image
npm run preview   # serves dist/ to check it before deploying
docker build -t fondi .
```

## Conventions

- Business logic lives in the backend; the frontend renders resolved data. If you need a figure the screens don't have, add it to the backend response instead of computing it in the browser; the exceptions that remain are formatting of given values, input masks, UI state and the TRM fallback (see `CLAUDE.md`). If you touch the share math, change `backend/app/domain.py` and add the case to `backend/tests/fixtures/cuotas-cases.json`.
- Constants and labels shared with the backend (movement types and their tone, lock warning, search length, periods, hero ranges, total-withdrawal labels) come from `GET /api/all` as `meta` into `S.meta`; don't hardcode them in the frontend. Warnings come from the backend as `S.avisos`.
- A write answers `{ok, message}`. Show `message` as is and refresh with `fetchAll({ trm: false })` so the exchange rate isn't fetched again.
- The browser sends no date for "now": the backend stamps it. When you need a local date in the UI (the custom date picker), use `todayLocal()` (`src/utils/dates.ts`; `localNow()` prefills the picker from the backend's `ahora`), never `toISOString()`: it returns UTC, which in Colombia is already tomorrow after 19:00.
- Format money through `src/utils/format.ts` (`US$ 12.450`, `$ 48.230.000`; `fmtSigned` and `fmtQuotaUsd` for signed and share-price figures); don't append currency suffixes.
- Colors are CSS tokens in `src/styles/tokens.css` for both themes; the rest of `src/styles/` is split by responsibility and joined by `index.css` with `@import`. Charts read them with `cssVar()` and rebuild on theme change.
- New external assets are blocked by the Content-Security-Policy until they are added there (`CSP` in `backend/app/config.py`).
- Admin form fields are controlled React state; iOS Safari clears uncontrolled date inputs on re-render.
- Shared UI pieces live in `src/components/common/` (`Icon`, `Segmented`, `Skeleton`, `PopoverMenu`); reuse them before writing a new one. Menus and segmented controls are keyboard operable (`radiogroup`, roving focus), keep that when adding options.
- Motion goes through the `reveal`, `revealWithExit` and `revealWhen` presets in `src/theme/motion.ts`.
- No emojis in the UI.
- Docs are in English. UI copy and domain names (`cuota`, `aporte`, `retiro`, `calcular_movimiento`) are in Spanish; code comments are in English; the glossary in [ARCHITECTURE.md](ARCHITECTURE.md#glossary) maps them.
