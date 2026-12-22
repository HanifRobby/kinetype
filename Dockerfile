FROM node:22-alpine AS frontend-build

WORKDIR /workspace/frontend

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

COPY frontend/ ./
RUN npm run build

FROM ghcr.io/astral-sh/uv:0.6.10 AS uv

FROM python:3.12-slim AS runtime

COPY --from=uv /uv /uvx /bin/

WORKDIR /app

COPY backend/pyproject.toml backend/uv.lock ./
COPY backend/src ./src

ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PROJECT_ENVIRONMENT=/opt/venv \
    PATH="/opt/venv/bin:${PATH}" \
    KINETYPE_DATABASE_URL=sqlite:////data/kinetype.db \
    KINETYPE_FRONTEND_DIST=/app/frontend/dist

RUN uv sync --frozen --no-dev --no-editable

COPY --from=frontend-build /workspace/frontend/dist ./frontend/dist

RUN groupadd --system --gid 10001 kinetype \
    && useradd --system --uid 10001 --gid kinetype --home-dir /app --no-create-home kinetype \
    && mkdir -p /data \
    && chown kinetype:kinetype /data

USER kinetype

CMD ["uvicorn", "kinetype.main:app", "--host", "127.0.0.1", "--port", "8010", "--proxy-headers"]
