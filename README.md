# Kinetype

Keystroke-dynamics verification for free text. Log in with a password, then prove it's really you by typing a random challenge sentence — Kinetype compares your typing rhythm against your enrolled profile and shows *why* it accepted or rejected you.

> Status: design phase.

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

## License

[MIT](LICENSE)
