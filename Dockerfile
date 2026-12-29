# Bun only installs the locked libraries. Node runs the TypeScript source directly, without a build.
FROM oven/bun:1.3.14-slim AS dependencies

WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production

FROM node:26.15.1-trixie-slim AS runtime

LABEL org.opencontainers.image.title="OpenSchola API" \
      org.opencontainers.image.source="https://github.com/sciencelab-ltd/schola-portal-api" \
      org.opencontainers.image.licenses="AGPL-3.0-or-later"

# Debian publishes security fixes before the base image is rebuilt with them.
# The runtime never installs packages, and image scans report the libraries bundled with npm.
RUN apt-get update \
    && apt-get upgrade --yes \
    && rm -rf /var/lib/apt/lists/* /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx

ENV NODE_ENV=production
WORKDIR /app
COPY --from=dependencies /app/node_modules ./node_modules
COPY package.json LICENSE ./
COPY src ./src

USER node
EXPOSE 1114

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.SERVER_PORT || 1114}/health`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]

CMD ["node", "src/main.ts"]
