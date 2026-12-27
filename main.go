package main

import (
	"context"
	"embed"
	"io/fs"
	"log"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"github.com/Geophysicists/Aiji/internal/api"
	"github.com/Geophysicists/Aiji/internal/auth"
	"github.com/Geophysicists/Aiji/internal/db"
)

//go:embed all:dist
var embeddedDist embed.FS

func getenv(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}

func main() {
	port := getenv("PORT", "8090")
	dataDir := getenv("DATA_DIR", "./data")
	dbDriver := getenv("DB_DRIVER", "sqlite")
	dbURL := getenv("DATABASE_URL", "")
	if dbDriver == "sqlite" && dbURL == "" {
		dbURL = filepath.Join(dataDir, "aiji.db")
	}

	if err := os.MkdirAll(dataDir, 0o755); err != nil {
		log.Fatalf("[aiji] failed to create DATA_DIR (%s): %v", dataDir, err)
	}

	store, err := db.OpenStore(dbDriver, dbURL)
	if err != nil {
		log.Fatalf("[aiji] failed to open %s store: %v", dbDriver, err)
	}
	defer store.Close()

	if err := store.EnsureDefaultUser(context.Background()); err != nil {
		log.Fatalf("[aiji] failed to initialize default workspace: %v", err)
	}

	authMgr, err := auth.NewManager(dataDir, os.Getenv("JWT_SECRET"))
	if err != nil {
		log.Fatalf("[aiji] failed to initialize JWT manager: %v", err)
	}

	staticSub, err := fs.Sub(embeddedDist, "dist")
	if err != nil {
		log.Fatalf("[aiji] failed to mount embedded dist/: %v", err)
	}

	srv := api.NewServer(store, authMgr, api.Config{
		DataDir:     dataDir,
		RequireAuth: strings.EqualFold(os.Getenv("REQUIRE_AUTH"), "true"),
		WxAppID:     os.Getenv("WX_APPID"),
		WxSecret:    os.Getenv("WX_SECRET"),
		StaticFS:    staticSub,
	})

	httpServer := &http.Server{
		Addr:              ":" + port,
		Handler:           srv,
		ReadHeaderTimeout: 10 * time.Second,
	}

	go func() {
		log.Printf("✨ Ai 记 (Aiji) Full-Stack Server listening on :%s (engine=%s, data=%s)", port, store.Driver(), dataDir)
		if err := httpServer.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("[aiji] server error: %v", err)
		}
	}()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGINT, syscall.SIGTERM)
	<-stop

	log.Println("[aiji] shutting down gracefully...")
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_ = httpServer.Shutdown(ctx)
}
