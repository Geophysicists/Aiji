// Package seal implements the default "Scheme 1" server-side transparent
// at-rest encryption (AES-256-GCM) used for every business row, user setting,
// sync-code snapshot and system secret written to SQLite / PostgreSQL.
//
// The 256-bit master key never lives inside the database: it is read from the
// DATA_ENCRYPTION_KEY environment variable, or generated once and persisted to
// $DATA_DIR/.data_encryption_key with 0600 permissions.
package seal

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

const (
	// ServerPrefix marks values sealed by the server master key (Scheme 1).
	ServerPrefix = "srv:v1:"
	// E2EEPrefix marks zero-knowledge ciphertext produced in the browser (Scheme 2).
	E2EEPrefix = "e2ee:v1:"

	keyFileName = ".data_encryption_key"
	aadLabel    = "aiji-at-rest-v1"
)

type Cipher struct {
	aead   cipher.AEAD
	Source string
}

func decodeKey(raw string) []byte {
	s := strings.TrimSpace(raw)
	if len(s) == 64 {
		if b, err := hex.DecodeString(s); err == nil {
			return b
		}
	}
	for _, enc := range []*base64.Encoding{base64.StdEncoding, base64.RawStdEncoding, base64.URLEncoding, base64.RawURLEncoding} {
		if b, err := enc.DecodeString(s); err == nil && len(b) == 32 {
			return b
		}
	}
	return nil
}

// KeyFilePath returns where the auto-generated master key is stored.
func KeyFilePath(dataDir string) string {
	return filepath.Join(dataDir, keyFileName)
}

// LoadOrCreate loads the 256-bit master key from env or key file, generating a new one on first boot.
func LoadOrCreate(dataDir, envKey string) (*Cipher, error) {
	var key []byte
	source := ""
	if strings.TrimSpace(envKey) != "" {
		key = decodeKey(envKey)
		if len(key) != 32 {
			return nil, errors.New("DATA_ENCRYPTION_KEY 必须是 32 字节密钥（64 位十六进制或 Base64）")
		}
		source = "env:DATA_ENCRYPTION_KEY"
	} else {
		path := KeyFilePath(dataDir)
		b, err := os.ReadFile(path)
		switch {
		case err == nil:
			key = decodeKey(string(b))
			if len(key) != 32 {
				return nil, fmt.Errorf("数据加密主密钥文件 %s 内容无效", path)
			}
		case os.IsNotExist(err):
			key = make([]byte, 32)
			if _, rErr := rand.Read(key); rErr != nil {
				return nil, rErr
			}
			if wErr := os.WriteFile(path, []byte(hex.EncodeToString(key)+"\n"), 0o600); wErr != nil {
				return nil, fmt.Errorf("写入数据加密主密钥失败: %w", wErr)
			}
		default:
			return nil, err
		}
		_ = os.Chmod(path, 0o600)
		source = "file:" + path
	}

	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	aead, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	return &Cipher{aead: aead, Source: source}, nil
}

// Encrypt seals plaintext into "srv:v1:<base64(nonce|ciphertext|tag)>".
func (c *Cipher) Encrypt(plain []byte) (string, error) {
	nonce := make([]byte, c.aead.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return "", err
	}
	ct := c.aead.Seal(nil, nonce, plain, []byte(aadLabel))
	return ServerPrefix + base64.StdEncoding.EncodeToString(append(nonce, ct...)), nil
}

// Decrypt opens a "srv:v1:" value. Legacy plaintext (no prefix) is returned unchanged
// so pre-v2.4 rows keep working until the startup migration seals them.
func (c *Cipher) Decrypt(value string) ([]byte, error) {
	if !strings.HasPrefix(value, ServerPrefix) {
		return []byte(value), nil
	}
	raw, err := base64.StdEncoding.DecodeString(value[len(ServerPrefix):])
	if err != nil {
		return nil, fmt.Errorf("密文格式损坏: %w", err)
	}
	ns := c.aead.NonceSize()
	if len(raw) < ns+c.aead.Overhead() {
		return nil, errors.New("密文长度无效")
	}
	plain, err := c.aead.Open(nil, raw[:ns], raw[ns:], []byte(aadLabel))
	if err != nil {
		return nil, errors.New("服务端数据解密失败：数据加密主密钥不匹配或数据被篡改")
	}
	return plain, nil
}

func IsServerSealed(v string) bool { return strings.HasPrefix(v, ServerPrefix) }
func IsE2EE(v string) bool         { return strings.HasPrefix(v, E2EEPrefix) && len(v) > len(E2EEPrefix)+16 }
