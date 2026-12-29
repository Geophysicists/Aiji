package auth

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"time"

	"golang.org/x/crypto/bcrypt"
)

type Claims struct {
	UserID   string `json:"sub"`
	Username string `json:"usr"`
	Exp      int64  `json:"exp"`
	Iat      int64  `json:"iat"`
}

type Manager struct {
	secret []byte
}

func NewManager(dataDir, envSecret string) (*Manager, error) {
	if envSecret != "" {
		return &Manager{secret: []byte(envSecret)}, nil
	}
	secretFile := filepath.Join(dataDir, ".jwt_secret")
	if raw, err := os.ReadFile(secretFile); err == nil && len(strings.TrimSpace(string(raw))) >= 32 {
		return &Manager{secret: []byte(strings.TrimSpace(string(raw)))}, nil
	}
	buf := make([]byte, 32)
	if _, err := rand.Read(buf); err != nil {
		return nil, err
	}
	hexStr := hex.EncodeToString(buf)
	_ = os.MkdirAll(dataDir, 0o755)
	_ = os.WriteFile(secretFile, []byte(hexStr), 0o600)
	return &Manager{secret: []byte(hexStr)}, nil
}

func HashPassword(plain string) (string, error) {
	b, err := bcrypt.GenerateFromPassword([]byte(plain), bcrypt.DefaultCost)
	if err != nil {
		return "", err
	}
	return string(b), nil
}

func CheckPassword(hash, plain string) bool {
	return bcrypt.CompareHashAndPassword([]byte(hash), []byte(plain)) == nil
}

func (m *Manager) SignToken(userID, username string, ttl time.Duration) (string, error) {
	header := base64.RawURLEncoding.EncodeToString([]byte(`{"alg":"HS256","typ":"JWT"}`))
	now := time.Now().Unix()
	claimsJSON, err := json.Marshal(Claims{
		UserID:   userID,
		Username: username,
		Iat:      now,
		Exp:      now + int64(ttl.Seconds()),
	})
	if err != nil {
		return "", err
	}
	payload := base64.RawURLEncoding.EncodeToString(claimsJSON)
	unsigned := header + "." + payload
	sig := m.sign(unsigned)
	return unsigned + "." + sig, nil
}

func (m *Manager) VerifyToken(token string) (*Claims, error) {
	parts := strings.Split(token, ".")
	if len(parts) != 3 {
		return nil, errors.New("invalid token format")
	}
	unsigned := parts[0] + "." + parts[1]
	expected := m.sign(unsigned)
	if !hmac.Equal([]byte(parts[2]), []byte(expected)) {
		return nil, errors.New("invalid token signature")
	}
	raw, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return nil, err
	}
	var c Claims
	if err := json.Unmarshal(raw, &c); err != nil {
		return nil, err
	}
	if time.Now().Unix() > c.Exp {
		return nil, errors.New("token expired")
	}
	return &c, nil
}

func (m *Manager) sign(unsigned string) string {
	mac := hmac.New(sha256.New, m.secret)
	mac.Write([]byte(unsigned))
	return base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}

func AdminSetupTokenPath(dataDir string) string {
	return filepath.Join(dataDir, ".admin_setup_token")
}

func EnsureAdminSetupToken(dataDir, envToken string) (string, error) {
	if t := strings.TrimSpace(envToken); len(t) >= 8 {
		_ = os.MkdirAll(dataDir, 0o755)
		_ = os.WriteFile(AdminSetupTokenPath(dataDir), []byte(t+"\n"), 0o600)
		return t, nil
	}
	p := AdminSetupTokenPath(dataDir)
	if raw, err := os.ReadFile(p); err == nil {
		if t := strings.TrimSpace(string(raw)); len(t) >= 8 {
			return t, nil
		}
	}
	buf := make([]byte, 12)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	tok := "AIJI-ADMIN-" + strings.ToUpper(hex.EncodeToString(buf)[:16])
	_ = os.MkdirAll(dataDir, 0o755)
	if err := os.WriteFile(p, []byte(tok+"\n"), 0o600); err != nil {
		return "", err
	}
	return tok, nil
}

func VerifyAdminSetupToken(dataDir, envToken, candidate string) bool {
	cand := strings.TrimSpace(candidate)
	if len(cand) < 8 {
		return false
	}
	if t := strings.TrimSpace(envToken); len(t) >= 8 {
		if hmac.Equal([]byte(t), []byte(cand)) {
			return true
		}
	}
	raw, err := os.ReadFile(AdminSetupTokenPath(dataDir))
	if err != nil {
		return false
	}
	stored := strings.TrimSpace(string(raw))
	return len(stored) >= 8 && hmac.Equal([]byte(stored), []byte(cand))
}

func ClearAdminSetupToken(dataDir string) {
	_ = os.Remove(AdminSetupTokenPath(dataDir))
}

