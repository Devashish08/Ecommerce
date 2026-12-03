# One image holds the site and the API, for a host that gives one service.
# Build from the repository root with the Firebase values of
# frontend/.env.production.example as build arguments.
FROM golang:1.27.1-bookworm AS api-build

WORKDIR /src

COPY backend/go.mod backend/go.sum ./
RUN go mod download

COPY backend/ ./
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/ecommerce-api ./cmd/server

FROM node:24-bookworm-slim AS site-build

WORKDIR /src

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

COPY frontend/ ./

# Next.js compiles NEXT_PUBLIC_* values into the pages, so one image serves one
# deployment. All of them are public values of the web app; none is a secret.
ARG NEXT_PUBLIC_FIREBASE_API_KEY
ARG NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN
ARG NEXT_PUBLIC_FIREBASE_PROJECT_ID
ARG NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET
ARG NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID
ARG NEXT_PUBLIC_FIREBASE_APP_ID
ARG NEXT_PUBLIC_PHONE_SIGN_IN_ENABLED
# The build stops when a value is missing or is a placeholder. Only a local
# trial image sets this to false.
ARG REQUIRE_FRONTEND_HOSTED_ENV=true

# The site passes /api to the API in this container, so the browser calls the
# site's own address. Keep the port equal to API_PORT below.
ENV API_PROXY_TARGET=http://127.0.0.1:8081 \
    NEXT_PUBLIC_API_URL=/api \
    NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM gcr.io/distroless/nodejs24-debian12:nonroot

WORKDIR /app

# Without HOSTNAME the site listens only on the container's own name. The
# host sets PORT for the site; the API gets API_PORT from deploy/start.mjs.
# Every API request comes from the site on 127.0.0.1, so the API must trust
# that address to read the visitor's address from a header. Without
# TRUSTED_PLATFORM that is the last address of X-Forwarded-For, the one that
# the host's own front end wrote.
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=8080 \
    API_PORT=8081 \
    API_INTERNAL_URL=http://127.0.0.1:8081/api \
    TRUSTED_PROXIES=127.0.0.1/32

# The site writes refreshed pages into .next/cache, so it must own .next.
COPY --from=site-build --chown=nonroot:nonroot /src/.next/standalone ./
# The standalone output leaves these two folders out; the server serves them
# when they are beside it.
COPY --from=site-build --chown=nonroot:nonroot /src/.next/static ./.next/static
COPY --from=site-build /src/public ./public
COPY --from=api-build /out/ecommerce-api ./ecommerce-api
COPY deploy/start.mjs ./start.mjs

USER nonroot:nonroot
EXPOSE 8080

CMD ["start.mjs"]
