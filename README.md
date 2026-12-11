# Kinetype

Keystroke-dynamics verification for free text. Log in with a password, then prove it's really you by typing a random challenge sentence — Kinetype compares your typing rhythm against your enrolled profile and shows *why* it accepted or rejected you.

> Status: backend API works; frontend app is scaffolded (theme and routes), screens in progress.

## Planned stack

- Backend: Python, FastAPI, SQLite
- Frontend: Vite, React, TypeScript
- Verifier v1: statistical, text-independent (per-digraph hold / inter-key timing)
- Verifier v2: learned embedding model

Desktop browsers only.

## Backend

```bash
cd backend
export KINETYPE_SECRET_KEY="change-me"
uv run fastapi dev
uv run pytest -q
```

On Windows PowerShell, set the key with:

```powershell
$env:KINETYPE_SECRET_KEY = "change-me"
```

## Frontend

Start the backend on port 8000 first; the dev server proxies `/api` to it.

```bash
cd frontend
npm install
npm run dev
npm test -- --run
npm run lint
npm run typecheck
npm run build
```

## License

[MIT](LICENSE)
