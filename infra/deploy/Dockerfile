FROM node:22-bookworm@sha256:63538dfe497cc29dfafdda25ada09b46db68a3f4cc205abf1f5d6bf0913f3384
LABEL org.opencontainers.image.source="https://github.com/ImanuBae/spacex-agent-hub"
WORKDIR /app
RUN chown node:node /app
USER node
COPY --chown=node:node . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm ci --no-audit --no-fund && npm run build
ENV NODE_ENV=production
ENTRYPOINT ["/bin/sh", "/app/infra/deploy/start.sh"]
