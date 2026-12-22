# Kinetype

Keystroke-dynamics verification for free text. Log in with a password, then prove it's really you by typing a random challenge sentence — Kinetype compares your typing rhythm against your enrolled profile and shows *why* it accepted or rejected you.

> Status: backend API and frontend app work.

## Stack

- Backend: Python, FastAPI, SQLite locally or PostgreSQL
- Frontend: Vite, React, TypeScript
- Verifier v1: statistical, text-independent (per-digraph hold / inter-key timing)
- Verifier v2: learned embedding model

Desktop browsers only.

## Backend

```bash
cd backend
cp .env.example .env
uv run fastapi dev
uv run pytest -q
```

Set `KINETYPE_SECRET_KEY` in `backend/.env` to your own value. The file is git-ignored. A variable set in the environment wins over the file.

Set `KINETYPE_PUBLIC=true` for a public deploy. The server then needs a secret key of 32 or more characters, sends the session cookie only over HTTPS, turns off the API docs and refuses the demo seed. A session that has only passed the password step sees the verdict, the tries left and the wait, but no scores. The details are in the profile after sign-in.

### Existing SQLite database without migrations

This SQLite database has no Alembic version and was not changed. If its data is not needed, rename the database file and start again. To keep the data, start the backend once using commit `f48c934` to bring the file to the current schema, then from `backend` run `uv run alembic -c pyproject.toml stamp 0001_initial_schema`, and start the new version.

### Demo data

Create a demo user with a built profile, a few of its own checks and two checks typed by someone else over the last week:

```bash
cd backend
uv run kinetype-seed
```

Sign in as `demo` with password `demo-typing`. The command stops if the user exists. Run `uv run kinetype-seed --reset` to replace the demo user. Other users stay untouched.

### Your data

On the profile page, "Download my data (JSON)" saves your enrollment samples and checks with raw key events, scores, decisions, tags and the verifier settings. "Check summary (CSV)" saves one row per check. Tag checks in the check details (for example `tired` or `laptop-keyboard`) to compare conditions.

## Frontend

Needs Node 22.12 or later. Start the backend on port 8000 first; the dev server proxies `/api` to it.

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
