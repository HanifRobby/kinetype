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

## Deploy

The Ubuntu deployment uses Docker Compose with nginx in front of KineType. From the VPS, clone the repository into `~/kinetype`, then prepare the environment:

```bash
git clone https://github.com/HanifRobby/kinetype.git ~/kinetype
cd ~/kinetype
cp .env.example .env
```

Before starting the app, set `KINETYPE_SECRET_KEY` to a new value (for example, generate one with `openssl rand -hex 32`) and set `KINETYPE_INVITE_CODE` to a private code. Keep `KINETYPE_SESSION_COOKIE_SECURE=true`. Compose runs the app as a non-root user, stores SQLite in its named volume, and binds Uvicorn to `127.0.0.1:8010`.

Start the app, install the provided nginx config, validate and reload nginx, then enable TLS with Certbot:

```bash
docker compose up -d --build
sudo cp deploy/nginx/kinetype.hanifrobby.my.id.conf /etc/nginx/sites-available/kinetype
sudo ln -s /etc/nginx/sites-available/kinetype /etc/nginx/sites-enabled/kinetype
sudo nginx -t
sudo systemctl reload nginx
sudo certbot --nginx -d kinetype.hanifrobby.my.id
```

Add these repository Actions secrets: `DEPLOY_HOST`, `DEPLOY_USER`, and `DEPLOY_SSH_KEY`. `DEPLOY_PATH` is optional and defaults to `~/kinetype`. Pushes to `main` deploy only after both backend and frontend checks pass. To redeploy manually, run `git fetch`, `git reset --hard origin/main`, then `docker compose up -d --build` from the app folder.

To back up the SQLite volume, stop the app while archiving it; the subshell trap starts it again if the archive command fails:

The archive contains raw typing data; store it securely.

```bash
(
  set -e
  trap 'docker compose start' EXIT
  docker compose stop
  volume=$(docker volume ls -q --filter label=com.docker.compose.volume=kinetype-data)
  docker run --rm -v "$volume:/data:ro" -v "$HOME:/backup" alpine \
    tar -czf "/backup/kinetype-data-$(date +%F).tar.gz" -C /data .
  docker compose start
  trap - EXIT
)
```

## License

[MIT](LICENSE)
