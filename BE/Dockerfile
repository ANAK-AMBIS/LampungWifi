# Build dari root repo: docker build -f BE/Dockerfile .
FROM node:22-alpine
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=8787

RUN addgroup -g 1001 -S app && adduser -S app -u 1001 -G app

COPY package.json package-lock.json ./
COPY FE/package.json FE/
COPY BE/package.json BE/
RUN npm ci --omit=dev --workspace BE && npm cache clean --force

COPY BE/src ./BE/src
COPY BE/db ./BE/db
COPY BE/scripts ./BE/scripts

USER app
WORKDIR /app/BE
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -qO- http://localhost:8787/api/health || exit 1

CMD ["node", "src/index.js"]
