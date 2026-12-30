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
	"github.com/Geophysicists/Aiji/internal/seal"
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

	dataCipher, err := seal.LoadOrCreate(dataDir, os.Getenv("DATA_ENCRYPTION_KEY"))
	if err != nil {
		log.Fatalf("[aiji] failed to initialize AES-256-GCM data encryption key: %v", err)
	}
	store.SetCipher(dataCipher)
	log.Printf("[aiji] server at-rest encryption active (AES-256-GCM, key_source=%s)", dataCipher.Source)

	if err := store.EnsureDefaultUser(context.Background()); err != nil {
		log.Fatalf("[aiji] failed to initialize default workspace: %v", err)
	}

	if trialHash, err := auth.HashPassword(db.TrialAccountDefaultPass); err == nil {
		if tErr := store.EnsureTrialUser(context.Background(), trialHash); tErr != nil {
			log.Printf("[aiji] warning: failed to provision trial demo user: %v", tErr)
		}
	}

	if migrated, mErr := store.MigrateEncryptAtRest(context.Background()); mErr != nil {
		log.Printf("[aiji] warning: encryption-at-rest migration encountered error (sealed=%d): %v", migrated, mErr)
	} else if migrated > 0 {
		log.Printf("[aiji] migrated %d legacy plaintext database records to AES-256-GCM at-rest encryption", migrated)
	}

	// Optional Super Admin bootstrap via environment variables or one-time Setup Token
	adminCount, _ := store.CountSuperAdmins(context.Background())
	if adminCount == 0 {
		envAdminUser := strings.TrimSpace(os.Getenv("ADMIN_USERNAME"))
		envAdminPass := os.Getenv("ADMIN_PASSWORD")
		envAdminEmail := strings.TrimSpace(os.Getenv("ADMIN_EMAIL"))
		if envAdminUser != "" && len(envAdminPass) >= 8 {
			if hash, err := auth.HashPassword(envAdminPass); err == nil {
				if _, bErr := store.BootstrapSuperAdmin(context.Background(), envAdminUser, hash, "超级管理员", envAdminEmail); bErr == nil {
					auth.ClearAdminSetupToken(dataDir)
					log.Printf("[aiji] bootstrapped initial super_admin '%s' from environment", envAdminUser)
					adminCount = 1
				}
			}
		}
	}
	if adminCount == 0 {
		if tok, err := auth.EnsureAdminSetupToken(dataDir, os.Getenv("ADMIN_SETUP_TOKEN")); err == nil {
			log.Printf("[aiji] no super_admin initialized yet. Visit /admin and use one-time Setup Token stored at %s (or see token: %s)", auth.AdminSetupTokenPath(dataDir), tok)
		}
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
		DataDir:         dataDir,
		RequireAuth:     strings.EqualFold(os.Getenv("REQUIRE_AUTH"), "true"),
		WxAppID:         os.Getenv("WX_APPID"),
		WxSecret:        os.Getenv("WX_SECRET"),
		AdminSetupToken: os.Getenv("ADMIN_SETUP_TOKEN"),
		StaticFS:        staticSub,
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
