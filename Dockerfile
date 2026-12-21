FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --ignore-scripts
COPY index.html vite.config.ts tsconfig.json ./
COPY public ./public
COPY src ./src
ARG VITE_API_BASE_URL
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
RUN npm run build

FROM python:3.13-slim@sha256:608ead88b4be5e5f73e861b3fc7cc07076c9565a907051140a252e4d7be36534
WORKDIR /app
# Regenerate: uv pip compile backend/requirements.txt --generate-hashes --python-version 3.13 -o backend/requirements.lock
RUN --mount=type=bind,source=backend/requirements.lock,target=/tmp/requirements.lock \
    pip install --no-cache-dir --require-hashes -r /tmp/requirements.lock
COPY backend/app ./app
COPY --from=build /app/dist ./static
ARG APP_VERSION=dev
ENV DB_PATH=/data/fondi.db \
    APP_VERSION=$APP_VERSION \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1
# /data is created and chowned BEFORE VOLUME so a new volume inherits that owner and the
# process doesn't need root. A volume left by an older image stays root-owned and needs a
# one-time chown (see docs/DEPLOYMENT.md, Upgrading).
RUN useradd --uid 10001 --no-create-home --shell /usr/sbin/nologin fondi && mkdir -p /data && chown fondi:fondi /data
VOLUME /data
USER fondi
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/health').read()"
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--no-proxy-headers", "--workers", "1"]
