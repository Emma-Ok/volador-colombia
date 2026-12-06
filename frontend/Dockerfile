# syntax=docker/dockerfile:1
# Portal (solo frontend). Contexto de build: la RAÍZ del monorepo (lockfile de pnpm y workspace `shared/`); el
# backend no entra en la imagen (es el Worker `volador-api` de Cloudflare). Sirve con nginx las páginas
# prerenderizadas, como antes de la Fase 1; la capacitación con sesión y /api/* solo existen en Cloudflare.

# ---- deps: dependencias de frontend y shared a partir del lockfile de pnpm ----
# node:22 (≥ 22.23.4, lo que exige `engines`) sobre Debian: workerd (astro dev con el adapter) necesita glibc.
FROM node:22-slim AS deps
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /app
# Primero solo los manifiestos: la capa de dependencias se reutiliza mientras no cambie el lockfile.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY shared/package.json shared/
COPY frontend/package.json frontend/
RUN pnpm install --frozen-lockfile --filter frontend...

# ---- dev: servidor de desarrollo con hot reload (sin backend: /api responde 503) ----
FROM deps AS dev
ENV ASTRO_TELEMETRY_DISABLED=1
COPY tsconfig.base.json ./
COPY shared shared
COPY frontend frontend
EXPOSE 4321
CMD ["pnpm", "--filter", "frontend", "dev", "--host", "0.0.0.0"]

# ---- build: astro check + build ----
FROM deps AS build
ENV ASTRO_TELEMETRY_DISABLED=1
COPY tsconfig.base.json ./
COPY shared shared
COPY frontend frontend
RUN pnpm --filter shared check && pnpm --filter frontend check && pnpm --filter frontend build

# ---- prod: sitio estático servido por nginx ----
FROM nginx:1.27-alpine AS prod
COPY frontend/docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/frontend/dist/client /usr/share/nginx/html
EXPOSE 80
