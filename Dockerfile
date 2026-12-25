# One image for the app and the API: the API serves the built app beside /api.
# Settings come from the environment that runs it. NODE_ENV is one of them and
# is not set here: production turns on TLS to the database, which the local
# Postgres doesn't have. Without it registration is open too, unless
# REGISTRATION_OPEN is false.

# Stage 1: Build the app (into www)
FROM node:24-alpine AS app-build
WORKDIR /app
COPY app/package*.json ./
RUN npm ci
COPY app/ ./
RUN npx ng build --configuration production

# Stage 2: Build the API (into dist)
FROM node:24-alpine AS api-build
WORKDIR /app
COPY api/package*.json ./
RUN npm ci
COPY api/ ./
RUN npm run build

# Stage 3: Runtime dependencies only (no Jest, ESLint or Nest CLI; TypeScript
# stays, as TypeORM's optional ts-node brings it)
FROM node:24-alpine AS runtime-deps
WORKDIR /app
COPY api/package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Stage 4: Production
FROM node:24-alpine AS production
WORKDIR /app
COPY --from=runtime-deps /app/node_modules ./node_modules
COPY --from=api-build /app/dist ./dist
# Where the API looks for the app unless CLIENT_DIR says otherwise
COPY --from=app-build /app/www ./client
# The API starts without the app; an image must not
RUN test -f client/index.html
COPY api/package*.json ./
# The files stay owned by root, so the process can read the app but not change it.
# node (uid 1000) is the official image's unprivileged user.
USER node
# The port without PORT; Cloud Run sets its own
EXPOSE 3100
CMD ["node", "dist/main"]
