FROM golang:1.25.10-bookworm AS build

WORKDIR /src

COPY backend/go.mod backend/go.sum ./
RUN go mod download

COPY backend/ ./
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/ecommerce-api ./cmd/server

FROM gcr.io/distroless/static-debian12:nonroot

COPY --from=build /out/ecommerce-api /ecommerce-api

USER nonroot:nonroot
EXPOSE 8080

ENTRYPOINT ["/ecommerce-api"]
