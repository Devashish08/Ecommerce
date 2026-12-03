# Build from the repository root, as the API image:
#   docker build -f frontend/Dockerfile --build-arg NEXT_PUBLIC_API_URL=... .
FROM node:24-bookworm-slim AS build

WORKDIR /src

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

COPY frontend/ ./

# Next.js compiles NEXT_PUBLIC_* values into the pages, so one image serves one
# deployment. All seven are public values of the web app; none is a secret.
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_FIREBASE_API_KEY
ARG NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN
ARG NEXT_PUBLIC_FIREBASE_PROJECT_ID
ARG NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET
ARG NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID
ARG NEXT_PUBLIC_FIREBASE_APP_ID
# The build stops when a value is missing or is a placeholder. Only a local
# trial image sets this to false.
ARG REQUIRE_FRONTEND_HOSTED_ENV=true

ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM gcr.io/distroless/nodejs24-debian12:nonroot

WORKDIR /app

# Without HOSTNAME the server listens only on the container's own name.
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=8080

# The server writes refreshed pages into .next/cache, so it must own .next.
COPY --from=build --chown=nonroot:nonroot /src/.next/standalone ./
# The standalone output leaves these two folders out; the server serves them
# when they are beside it.
COPY --from=build --chown=nonroot:nonroot /src/.next/static ./.next/static
COPY --from=build /src/public ./public

USER nonroot:nonroot
EXPOSE 8080

CMD ["server.js"]
