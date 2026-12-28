FROM node:24.19.0-bookworm-slim AS frontend
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM python:3.12.10-slim-bookworm
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 TRACECREW_REQUIRE_FRONTEND=1
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
RUN useradd --uid 10001 --no-create-home tracecrew
COPY tracecrew/ tracecrew/
COPY --from=frontend /app/frontend/dist frontend/dist
USER tracecrew
EXPOSE 10000
CMD ["python", "-m", "tracecrew", "serve"]
