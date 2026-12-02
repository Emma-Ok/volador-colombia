# syntax=docker/dockerfile:1

# ---- deps: dependencias instaladas a partir del lockfile ----
FROM node:22-alpine AS deps
WORKDIR /app
COPY package*.json ./
RUN npm ci

# ---- dev: servidor de desarrollo con hot reload ----
FROM deps AS dev
ENV ASTRO_TELEMETRY_DISABLED=1
COPY . .
EXPOSE 4321
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]

# ---- build: astro check + build estático ----
FROM deps AS build
ENV ASTRO_TELEMETRY_DISABLED=1
COPY . .
RUN npm run build

# ---- prod: sitio estático servido por nginx ----
FROM nginx:1.27-alpine AS prod
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
