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

To work on the UI without a backend, set `MOCK_MODE = true` in `src/state/config.js`. It reads `MOCK_HISTORIAL`, `MOCK_MOVIMIENTOS` and `MOCK_PARTICIPANTES_LOG` instead of calling `/api/all`. `/api/resumen` is not mocked, so the Resumen figures stay empty. Writes still go to the backend. Set it back to `false` before committing.

## Tests

```bash
npm test                         # vitest
npm run typecheck                # tsc --noEmit
npm run e2e                      # playwright (first time: npx playwright install chromium)
cd backend && python -m pytest   # pytest
```

- **vitest** covers logic and small components: share math (`src/domain/`), the fund series (`src/domain/computed.js`), the API adapter, money inputs, formatting, dates, the movement list helpers, chart transforms and the shared `common/` components.
- **pytest** is split by feature in `backend/tests/` (auth, import and export, import limits and rules, backups, dates, domain rules, errors, messages, movements, valuations, participants, ordering, the API contract, request limits). `fixtures/resumen-cases.json` holds Resumen scenarios whose expected figures came from the old frontend formulas: `test_resumen.py` checks `app/summary.py` and the endpoint against it. `fixtures/participants-cases.json` does the same for the participant list, the person panel (with its week, month and year summaries) and the Movimientos filters (`test_participants_view.py`); its expected values were generated from the old frontend code before it was deleted. Tests that post movements are marked `@pytest.mark.team`, which starts the client with a few participants already added (a movement needs an active one). `fixtures/cuotas-cases.json` is a shared set of share-math cases: `test_cuotas_parity.py` runs it against `app/domain.py` and `src/domain/cuotas.parity.test.js` against `cuotas.js`, so the two implementations can't drift apart. A second, deliberate coupling: `src/components/admin/movement-payload.test.ts` imports `backend/tests/test_domain.py` as raw text and checks that the frontend's insufficient-shares message is the sentence the backend asserts, so rewording one side without the other fails a test.
- **playwright** (`e2e/`) runs against the real stack: it builds `dist/`, starts the backend on a temp database and covers recording a first contribution in Admin (visible in Resumen and Movimientos), a wrong admin key, and a withdrawal above the person's balance. It uses `backend/.venv` when present, otherwise `python` on the PATH.

CI runs on pushes to `main` and pull requests that touch app files (not docs-only changes): pytest, `pip-audit`, `npm audit`, vitest, typecheck and the e2e, then a smoke test of the built image. Only `main` publishes. The jobs are described in [DEPLOYMENT.md](DEPLOYMENT.md#ci).

## Build

```bash
npm run build     # dist/, what the Dockerfile copies into the image
npm run preview   # serves dist/ to check it before deploying
docker build -t fondi .
```

## Conventions

- Business logic lives in the backend; the frontend renders resolved data. Keep the remaining calculations out of JSX, in `src/domain/` or the `.ts` helpers next to each component, so they can be unit tested. If you touch the share math, change `src/domain/cuotas.js` and `backend/app/domain.py` together and add the case to `backend/tests/fixtures/cuotas-cases.json`.
- Constants shared with the backend (share tolerance, auth limits, TRM warning threshold, enums) come from `GET /api/all` as `meta` into `S.meta`; don't hardcode them in the frontend. Warnings come from the backend as `S.avisos`.
- A write answers `{ok, message, invalida}`. Show `message` as is and refresh with `fetchAll({ trm: false })` so the exchange rate isn't fetched again; that fetches all three tables, since the frontend doesn't use `invalida` yet.
- Build dates with `todayLocal()` (`src/utils/dates.js`), never `toISOString()`: it returns UTC, which in Colombia is already tomorrow after 19:00.
- Format money through `src/utils/format.js` (`US$ 12.450`, `$ 48.230.000`; `fmtSigned` and `fmtQuotaUsd` for signed and share-price figures); don't append currency suffixes.
- Colors are CSS tokens in `src/styles/tokens.css` for both themes; the rest of `src/styles/` is split by responsibility and joined by `index.css` with `@import`. Charts read them with `cssVar()` and rebuild on theme change.
- New external assets are blocked by the Content-Security-Policy until they are added there (`CSP` in `backend/app/config.py`).
- Admin form fields are controlled React state; iOS Safari clears uncontrolled date inputs on re-render.
- Shared UI pieces live in `src/components/common/` (`Icon`, `Segmented`, `Skeleton`, `PopoverMenu`); reuse them before writing a new one. Menus and segmented controls are keyboard operable (`radiogroup`, roving focus), keep that when adding options.
- Motion goes through the `reveal`, `revealWithExit` and `revealWhen` presets in `src/theme/motion.ts`.
- No emojis in the UI.
- Docs are in English. UI copy, code comments and domain names (`cuota`, `aporte`, `retiro`, `calcularCuotas`) are in Spanish; the glossary in [ARCHITECTURE.md](ARCHITECTURE.md#glossary) maps them.
