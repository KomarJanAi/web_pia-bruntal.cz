# 1. krok: build webu. Astro zkopíruje site/public do site/dist (a postaví případné stránky ze site/src).
FROM node:lts-alpine AS build
ENV ASTRO_TELEMETRY_DISABLED=1
WORKDIR /app/site
COPY site/package.json site/package-lock.json ./
RUN npm ci --no-fund && npm audit --audit-level=high
COPY site/ ./
RUN npm run build

# 2. krok: běhový obraz. Jen nginx a obsah dist – žádný Node, žádné zdrojové soubory.
FROM nginx:stable-alpine
RUN apk add --no-cache curl && rm -rf /usr/share/nginx/html/*
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
RUN nginx -t
COPY --from=build /app/site/dist/ /usr/share/nginx/html/
EXPOSE 3000
