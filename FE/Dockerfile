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

COPY --from=builder /app/FE/.next ./FE/.next
COPY --from=builder /app/FE/public ./FE/public
COPY --from=builder /app/FE/next.config.js ./FE/

USER app
WORKDIR /app/FE
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -qO- http://localhost:3000/ || exit 1

CMD ["npx", "next", "start"]
