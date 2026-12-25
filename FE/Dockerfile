# Build dari root repo: docker build -f FE/Dockerfile .
# ---- Build Stage ----
FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
COPY FE/package.json FE/
COPY BE/package.json BE/
RUN npm ci --workspace FE

COPY FE ./FE
ARG API_SERVER_URL=http://be:8787
ENV API_SERVER_URL=$API_SERVER_URL
RUN npm run build --workspace FE

# ---- Production Stage ----
FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

RUN addgroup -g 1001 -S app && adduser -S app -u 1001 -G app

COPY package.json package-lock.json ./
COPY FE/package.json FE/
COPY BE/package.json BE/
RUN npm ci --omit=dev --workspace FE && npm cache clean --force

# Next menulis cache halaman dan gambar ke .next saat berjalan.
COPY --from=builder --chown=app:app /app/FE/.next ./FE/.next
COPY --from=builder /app/FE/public ./FE/public
COPY --from=builder /app/FE/next.config.js /app/FE/server.js ./FE/
COPY --from=builder /app/FE/src/lib ./FE/src/lib

USER app
WORKDIR /app/FE
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -qO- http://localhost:3000/ || exit 1

CMD ["node", "server.js"]
