FROM node:26-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY *.mjs ./
COPY test ./test
RUN npm run typecheck
USER node
ENV PORT=8787 PROBE_INBOX=/data/inbox
EXPOSE 8787
HEALTHCHECK --interval=10s --timeout=4s --start-period=5s CMD wget -T 3 -qO- http://127.0.0.1:8787/health || exit 1
CMD ["node", "server.mjs"]
