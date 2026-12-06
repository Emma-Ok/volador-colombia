# syntax=docker/dockerfile:1

# ---- deps: dependencias instaladas a partir del lockfile de pnpm ----
# node:22-alpine (≥ 22.23.4, lo que exige `engines`). Corepack activa la versión de pnpm fijada en `packageManager`.
FROM node:22-alpine AS deps
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /app
# Primero solo los manifiestos: la capa de dependencias se reutiliza mientras no cambie el lockfile.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

# ---- dev: servidor de desarrollo con hot reload ----
FROM deps AS dev
ENV ASTRO_TELEMETRY_DISABLED=1
COPY . .
EXPOSE 4321
CMD ["pnpm", "dev", "--host", "0.0.0.0"]

# ---- build: astro check + build estático ----
FROM deps AS build
ENV ASTRO_TELEMETRY_DISABLED=1
COPY . .
RUN pnpm build

# ---- prod: sitio estático servido por nginx ----
FROM nginx:1.27-alpine AS prod
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
