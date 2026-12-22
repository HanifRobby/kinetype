FROM node:22.23.4-bookworm-slim AS frontend
WORKDIR /src/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.12.12-slim-bookworm AS backend
COPY --from=ghcr.io/astral-sh/uv:0.9.18 /uv /bin/
WORKDIR /src/backend
COPY backend/pyproject.toml backend/uv.lock ./
COPY backend/src ./src
RUN UV_PROJECT_ENVIRONMENT=/opt/venv uv sync --locked --no-dev --no-editable --compile-bytecode

FROM python:3.12.12-slim-bookworm
LABEL org.opencontainers.image.source=https://github.com/HanifRobby/kinetype
RUN useradd --uid 10001 kinetype
COPY --from=backend /opt/venv /opt/venv
COPY --from=frontend /src/frontend/dist /app/frontend/dist
COPY deploy/kinetype/compose.yml /kinetype/compose.yml
ENV PATH="/opt/venv/bin:${PATH}" PYTHONUNBUFFERED=1 KINETYPE_FRONTEND_DIST=/app/frontend/dist
WORKDIR /app
USER 10001
EXPOSE 8000
CMD ["uvicorn", "kinetype.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1", "--no-proxy-headers"]
