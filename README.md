# Kinetype

Keystroke-dynamics verification for free text. Log in with a password, then prove it's really you by typing a random challenge sentence — Kinetype compares your typing rhythm against your enrolled profile and shows *why* it accepted or rejected you.

![The demo user signs in with a password, types a random sentence and sees the score and the typing profile](docs/images/typing-check.gif)

The demo user signs in. A script types the sentence, shown at twice the speed.

> Status: backend API and frontend app work.

## How it works

![App flow: a new user creates an account and types 5 sentences. Each later sign-in asks for the password and a random sentence. A match signs you in. After three failed tries you are signed out and must wait.](docs/images/app-flow.svg)

- Your profile holds how long you usually hold a key and pause before the next one. The server compares the new sentence with it and gives a score.
- The check passes when the score reaches your threshold. The threshold comes from your own five sentences. If learning is on in Settings, passed checks update your profile and the threshold. Your five sentences always stay in the profile, and the threshold never goes below the one they give.
- A sentence works once. A reload within 5 minutes shows the same one, and it counts until 10 minutes after it was shown first.
- A sentence with too many typos must be typed again. This does not count as a try.
- After the third failed try you must wait: 1 minute the first time, then 5, 15 and 60 minutes. A passed check resets this.

| A check that did not match | Verifier lab |
| --- | --- |
| ![Result with a score below the threshold and the three key pairs that differ most](docs/images/not-verified.png) | ![Stored checks replayed with another setting, next to the default scores](docs/images/verifier-lab.png) |
| The result shows the key pairs that differ most from your profile. | The lab replays your stored checks with other settings. It does not change them. |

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

Set `KINETYPE_PUBLIC=true` for a public deploy. The server then needs a secret key of 32 or more characters and an invite code in `KINETYPE_INVITE_CODE`, sends the session cookie only over HTTPS, turns off the API docs and refuses the demo seed. The sign-up page links to what is stored, and the server refuses a sign-up without consent. The time and version of the agreement are stored. An account without the current version is asked once after the password, and no new typing data is stored until it agrees. A session that has only passed the password step sees the verdict, the tries left and the wait, but no scores. The details are in the profile after sign-in.

### Existing SQLite database without migrations

Starting the backend against an existing SQLite database created before migrations were added stops with an error. That error message has the steps to either start fresh or keep your data.

### Demo data

Create a demo user with a built profile, a few of its own checks and two checks typed by someone else over the last week:

```bash
cd backend
uv run kinetype-seed
```

Sign in as `demo` with password `demo-typing`. The command stops if the user exists. Run `uv run kinetype-seed --reset` to replace the demo user. Other users stay untouched.

### Reset a password

Set a new random password for a user who forgot theirs and end all of their sessions:

```bash
cd backend
uv run kinetype-reset-password <username>
```

On the server:

```bash
sudo docker exec kinetype-kinetype-1 kinetype-reset-password <username>
```

The command shows the new password one time; give it to the person in a private message.

### Compare the typing methods

Score every stored check with the present method and with a trained typing network, and print how often each one is wrong. The command only reads the database. The present method alone decides who passes.

```bash
cd backend
uv run kinetype-compare-methods <weights.npz>
```

The weights file is not part of this repository. In public mode only accounts that agreed to the present text are compared. The report has no usernames, typed text or timings.

### Your data

In Settings, "Download data" saves your enrollment samples and checks with raw key events, scores, decisions, tags and the verifier settings (JSON). "Download summary" saves one row per check (CSV). Both files hold all your checks. The server runs one download or lab replay at a time. Tag checks in the check details on the profile page (for example `tired` or `laptop-keyboard`) to compare conditions.

In public mode an account can save up to 500 checks in 24 hours.

"Delete account" in Settings asks for your password and deletes the account with all its data. The typing check and enrollment pages have a "Delete my account" link, so you do not need to pass the check. Deleted data can stay in server backups until those are removed.

"Rebuild profile" in Settings opens a confirmation page that offers the JSON download first, then deletes the enrollment samples and learned checks while keeping your other checks. With `KINETYPE_PUBLIC=true` it also deletes all your checks with their scores and tags.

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

Every push to `main` runs all checks, builds one image on GitHub and starts it on the server. While the GitHub secrets are missing, the deploy is skipped.

### Set up the server once

You need Docker, nginx, certbot, the user `deploy` (in the `docker` group), PostgreSQL on the Docker network `kinetype-db` with the name `postgres`, and a DNS record for the site. The HTTPS site also needs `options-ssl-nginx.conf` and `ssl-dhparams.pem` in `/etc/letsencrypt`, which certbot makes when it first runs with `--nginx`. Merge first, because these steps download files from `main`. Run the commands in Bash (Git Bash on Windows).

1. On the server, create the internal network and connect PostgreSQL to it, then make the folder, the database, the connection limit and the settings file. The secrets go into the file and are not shown.

   ```bash
   sudo docker network create --internal kinetype-db
   sudo docker network connect --alias postgres kinetype-db infra-postgres-1
   ```

   Docker keeps this connection after a restart, but not when the PostgreSQL container is made again; then run the second command again.

   ```bash
   sudo install -d -o deploy -g deploy -m 755 /srv/kinetype
   sudo bash <<'EOF'
   set -euo pipefail
   umask 077
   url="$(/srv/infra/new-database.sh kinetype < /dev/null)"
   printf 'KINETYPE_DATABASE_URL=%s\nKINETYPE_SECRET_KEY=%s\nKINETYPE_INVITE_CODE=%s\n' \
     "$url" "$(openssl rand -hex 32)" "$(openssl rand -hex 8)" > /srv/kinetype/kinetype.env
   chown deploy:deploy /srv/kinetype/kinetype.env
   EOF
   ```

   ```bash
   sudo docker compose -f /srv/infra/compose.yml exec -T postgres psql -U postgres -c 'alter role kinetype connection limit 20'
   ```

   The app uses at most 15 connections (SQLAlchemy pool 5 plus 10) and the migration 1 more while the old version still runs. To give the invite code to a friend, open `/srv/kinetype/kinetype.env` with `sudo nano`.

2. On your computer, make a new key for this project only, and copy the public half to your home folder on the server.

   ```bash
   ssh-keygen -t ed25519 -N "" -C kinetype-deploy -f kinetype_deploy
   scp kinetype_deploy.pub <you>@<server>:
   ```

3. On the server, install the deploy script, then add the key. `tee -a` adds a line. Do not replace the file, because it also holds the keys of other projects.

   ```bash
   files=https://raw.githubusercontent.com/HanifRobby/kinetype/main/deploy/host
   curl -fsSLO "$files/kinetype-deploy"
   sudo install -o root -g root -m 755 kinetype-deploy /usr/local/bin/kinetype-deploy
   printf '\nrestrict,command="/usr/local/bin/kinetype-deploy" %s\n' "$(cat kinetype_deploy.pub)" \
     | sudo tee -a /home/deploy/.ssh/authorized_keys > /dev/null
   ```

4. In the same shell, install the limits and the HTTP site, get the certificate, then install the HTTPS site.

   ```bash
   curl -fsSLO "$files/nginx-kinetype-limits.conf" -O "$files/nginx-kinetype-http.conf" -O "$files/nginx-kinetype.conf"
   site=/etc/nginx/sites-available/kinetype.hanifrobby.my.id
   sudo install -d -m 755 /var/www/html
   sudo install -m 644 nginx-kinetype-limits.conf /etc/nginx/conf.d/kinetype-limits.conf
   sudo install -m 644 nginx-kinetype-http.conf "$site"
   sudo ln -s "$site" /etc/nginx/sites-enabled/
   sudo nginx -t && sudo systemctl reload nginx
   sudo certbot certonly --webroot -w /var/www/html -d kinetype.hanifrobby.my.id --deploy-hook "systemctl reload nginx"
   sudo install -m 644 nginx-kinetype.conf "$site"
   sudo nginx -t && sudo systemctl reload nginx
   ```

5. On your computer, add the secrets to the GitHub environment `production`. Compare the fingerprint with `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` on the server before you store it. Then delete the private key.

   ```bash
   export GH_REPO=HanifRobby/kinetype
   gh api -X PUT repos/HanifRobby/kinetype/environments/production > /dev/null
   ssh-keyscan -t ed25519 <server> > known_hosts_kinetype
   ssh-keygen -lf known_hosts_kinetype
   gh secret set DEPLOY_HOST --env production --body <server>
   gh secret set DEPLOY_KNOWN_HOSTS --env production < known_hosts_kinetype
   gh secret set DEPLOY_SSH_KEY --env production < kinetype_deploy
   rm kinetype_deploy
   ```

   The image package can stay private, because each deploy sends a short-lived token.

6. Start the first deploy with `gh workflow run deploy.yml --ref main`.

### Deploy again, go back, back up

- Deploy a commit of `main` again: `gh workflow run deploy.yml -f commit=<full commit ID>`.
- Go back to the previous version: `sudo kinetype-deploy rollback` on the server. This does not undo migrations, so a migration may only add things that the previous version can ignore.
- After a change to a file in `deploy/host`, install that file again by hand.
- Back up the database. The file holds raw typing data, so keep it private.

  ```bash
  (umask 077; sudo docker compose -f /srv/infra/compose.yml exec -T postgres pg_dump -U postgres -Fc kinetype > "kinetype-$(date +%F).dump")
  ```

## License

[MIT](LICENSE)
