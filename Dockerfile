# Stage 1: Build Frontend SPA
FROM node:22-alpine AS web-builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html tsconfig.json vite.config.ts ./
COPY public ./public
COPY src ./src
RUN npm run build

# Stage 2: Build Pure-Go Static Server (embedding dist/)
FROM golang:1.24-alpine AS go-builder
WORKDIR /app
ENV GOTOOLCHAIN=auto
COPY go.mod go.sum ./
RUN go mod download
COPY main.go ./
COPY internal ./internal
COPY --from=web-builder /app/dist ./dist
RUN CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w" -o /aiji-server .

# Stage 3: Minimal Production Runtime (~22MB)
FROM alpine:3.21
RUN apk --no-cache add ca-certificates tzdata
ENV TZ=Asia/Shanghai \
    PORT=8090 \
    DATA_DIR=/data \
    DB_DRIVER=sqlite
WORKDIR /app
COPY --from=go-builder /aiji-server /usr/local/bin/aiji-server
VOLUME ["/data"]
EXPOSE 8090
ENTRYPOINT ["/usr/local/bin/aiji-server"]
