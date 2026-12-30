package api

import (
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"github.com/Geophysicists/Aiji/internal/db"
	"github.com/Geophysicists/Aiji/internal/mail"
	"github.com/Geophysicists/Aiji/internal/models"
)

func maskEmailAddress(raw string) string {
	email := strings.TrimSpace(raw)
	if email == "" {
		return ""
	}
	parts := strings.Split(email, "@")
	if len(parts) != 2 {
		return email
	}
	local, domain := parts[0], parts[1]
	if len(local) <= 2 {
		return local[:1] + "***@" + domain
	}
	return local[:2] + "***@" + domain
}

func hashE2EEAuthProof(proof string) string {
	normalized := strings.ToLower(strings.TrimSpace(proof))
	sum := sha256.Sum256([]byte(normalized))
	return hex.EncodeToString(sum[:])
}

type encryptionStatusResponse struct {
	models.EncryptionStatus
	Encryption      models.EncryptionStatus `json:"encryption"`
	EmailBound      bool                    `json:"emailBound"`
	Email           string                  `json:"email"`
	CanEnable       bool                    `json:"canEnable"`
	CanEnableReason string                  `json:"canEnableReason,omitempty"`
	SmtpConfigured  bool                    `json:"smtpConfigured"`
}

func (s *Server) buildEncryptionStatusResponse(r *http.Request, user *models.UserAccount) (encryptionStatusResponse, error) {
	st, _, err := s.store.GetEncryptionStatus(r.Context(), user.ID)
	if err != nil {
		return encryptionStatusResponse{}, err
	}
	sysCfg, _ := s.store.GetSystemConfigRaw(r.Context(), s.cfg.WxAppID, s.cfg.WxSecret)
	smtpCfg := s.currentSMTPConfig(sysCfg)

	canEnable := true
	canEnableReason := ""
	if user.ID == "default" || strings.EqualFold(user.Username, db.TrialAccountUsername) {
		canEnable = false
		canEnableReason = "公共体验试用账号不支持开启独立端到端加密，请注册个人专属账号后使用"
	}

	emailTrimmed := strings.TrimSpace(user.Email)
	return encryptionStatusResponse{
		EncryptionStatus: st,
		Encryption:       st,
		EmailBound:       emailTrimmed != "",
		Email:            maskEmailAddress(emailTrimmed),
		CanEnable:        canEnable,
		CanEnableReason:  canEnableReason,
		SmtpConfigured:   smtpCfg.IsConfigured(),
	}, nil
}

func (s *Server) handleGetEncryptionStatus(w http.ResponseWriter, r *http.Request) {
	user, err := s.resolveAuthenticatedUser(r)
	if err != nil {
		writeError(w, http.StatusUnauthorized, err.Error())
		return
	}
	resp, err := s.buildEncryptionStatusResponse(r, user)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "读取加密方案状态失败: "+err.Error())
		return
	}
	writeJSON(w, http.StatusOK, resp)
}

func (s *Server) handleEnableE2EE(w http.ResponseWriter, r *http.Request) {
	user, err := s.resolveAuthenticatedUser(r)
	if err != nil {
		writeError(w, http.StatusUnauthorized, err.Error())
		return
	}
	if user.ID == "default" || strings.EqualFold(user.Username, db.TrialAccountUsername) {
		writeError(w, http.StatusForbidden, "公共体验试用账号不支持开启独立端到端加密，请注册个人专属账号后使用")
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, 32<<20)
	var body struct {
		KdfSalt             string                 `json:"kdfSalt"`
		KdfIterations       int64                  `json:"kdfIterations"`
		WrappedDekPass      string                 `json:"wrappedDekPass"`
		WrappedDekRecovery  string                 `json:"wrappedDekRecovery"`
		AuthProof           string                 `json:"authProof"`
		RecoveryKeyForEmail string                 `json:"recoveryKeyForEmail"`
		Bundle              models.PersistedBundle `json:"bundle"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "解析端到端加密初始化载荷失败: "+err.Error())
		return
	}

	salt := strings.TrimSpace(body.KdfSalt)
	wrapPass := strings.TrimSpace(body.WrappedDekPass)
	wrapRec := strings.TrimSpace(body.WrappedDekRecovery)
	proof := strings.TrimSpace(body.AuthProof)
	if len(salt) < 16 || body.KdfIterations < 100000 || body.KdfIterations > 2000000 {
		writeError(w, http.StatusBadRequest, "密钥派生参数无效")
		return
	}
	if !strings.HasPrefix(wrapPass, "w1:") || !strings.HasPrefix(wrapRec, "w1:") || len(proof) < 32 {
		writeError(w, http.StatusBadRequest, "密钥信封装载格式无效")
		return
	}

	meta := models.EncryptionStatus{
		Mode:               db.EncryptionModeE2EE,
		ServerAtRest:       "AES-256-GCM",
		KdfSalt:            salt,
		KdfIterations:      body.KdfIterations,
		WrappedDekPass:     wrapPass,
		WrappedDekRecovery: wrapRec,
	}
	authHash := hashE2EEAuthProof(proof)

	if err := s.store.EnableE2EE(r.Context(), user.ID, meta, authHash, body.Bundle); err != nil {
		if errors.Is(err, db.ErrE2EEAlreadyOn) || strings.Contains(err.Error(), "加密") {
			writeError(w, http.StatusConflict, err.Error())
			return
		}
		writeError(w, http.StatusInternalServerError, "开启端到端加密失败: "+err.Error())
		return
	}

	// One-time best-effort email delivery of the newly generated recovery key (never persisted on server).
	emailSent := false
	emailError := ""
	recoveryKeyTransient := strings.TrimSpace(body.RecoveryKeyForEmail)
	body.RecoveryKeyForEmail = ""

	emailTrimmed := strings.TrimSpace(user.Email)
	if emailTrimmed != "" && recoveryKeyTransient != "" {
		sysCfg, _ := s.store.GetSystemConfigRaw(r.Context(), s.cfg.WxAppID, s.cfg.WxSecret)
		smtpCfg := s.currentSMTPConfig(sysCfg)
		if smtpCfg.IsConfigured() {
			if mErr := mail.SendE2EERecoveryKeyMail(smtpCfg, sysCfg.SiteTitle, emailTrimmed, user.Username, recoveryKeyTransient); mErr != nil {
				emailError = mErr.Error()
			} else {
				emailSent = true
			}
		} else {
			emailError = "站点尚未配置 SMTP 邮件服务，未能自动发送恢复密钥邮件，请务必手动下载或复制保存"
		}
	} else if emailTrimmed == "" {
		emailError = "当前账号尚未绑定邮箱，未能自动发送备份邮件，请务必手动下载或复制保存恢复密钥"
	}
	recoveryKeyTransient = ""

	encResp, _ := s.buildEncryptionStatusResponse(r, user)
	freshBundle, err := s.store.GetFullBundle(r.Context(), user.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "读取加密后数据包失败: "+err.Error())
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"ok":          true,
		"emailSent":   emailSent,
		"emailError":  emailError,
		"maskedEmail": maskEmailAddress(emailTrimmed),
		"encryption":  encResp,
		"bundle":      freshBundle,
	})
}

func (s *Server) handleUpdateE2EEKeys(w http.ResponseWriter, r *http.Request) {
	user, err := s.resolveAuthenticatedUser(r)
	if err != nil {
		writeError(w, http.StatusUnauthorized, err.Error())
		return
	}

	var body struct {
		AuthProof      string `json:"authProof"`
		WrappedDekPass string `json:"wrappedDekPass"`
		ViaRecovery    bool   `json:"viaRecovery"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	wrapPass := strings.TrimSpace(body.WrappedDekPass)
	proof := strings.TrimSpace(body.AuthProof)
	if !strings.HasPrefix(wrapPass, "w1:") || len(proof) < 32 {
		writeError(w, http.StatusBadRequest, "密钥信封装载格式无效")
		return
	}

	st, expectedHash, err := s.store.GetEncryptionStatus(r.Context(), user.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "读取加密状态失败")
		return
	}
	if st.Mode != db.EncryptionModeE2EE || expectedHash == "" {
		writeError(w, http.StatusConflict, db.ErrE2EENotEnabled.Error())
		return
	}
	gotHash := hashE2EEAuthProof(proof)
	if subtle.ConstantTimeCompare([]byte(expectedHash), []byte(gotHash)) != 1 {
		writeError(w, http.StatusForbidden, db.ErrE2EEAuthMismatch.Error())
		return
	}

	if err := s.store.UpdateE2EEPasswordWrap(r.Context(), user.ID, wrapPass); err != nil {
		writeError(w, http.StatusInternalServerError, "更新独立加密主密码信封失败: "+err.Error())
		return
	}

	emailSent := false
	if emailTrimmed := strings.TrimSpace(user.Email); emailTrimmed != "" {
		sysCfg, _ := s.store.GetSystemConfigRaw(r.Context(), s.cfg.WxAppID, s.cfg.WxSecret)
		smtpCfg := s.currentSMTPConfig(sysCfg)
		if smtpCfg.IsConfigured() {
			if err := mail.SendE2EEPasswordChangedMail(smtpCfg, sysCfg.SiteTitle, emailTrimmed, user.Username, body.ViaRecovery); err == nil {
				emailSent = true
			}
		}
	}

	encResp, _ := s.buildEncryptionStatusResponse(r, user)
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":         true,
		"emailSent":  emailSent,
		"encryption": encResp,
	})
}

func (s *Server) handleDisableE2EE(w http.ResponseWriter, r *http.Request) {
	user, err := s.resolveAuthenticatedUser(r)
	if err != nil {
		writeError(w, http.StatusUnauthorized, err.Error())
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, 32<<20)
	var body struct {
		AuthProof string                 `json:"authProof"`
		Bundle    models.PersistedBundle `json:"bundle"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "解析数据包失败: "+err.Error())
		return
	}

	st, expectedHash, err := s.store.GetEncryptionStatus(r.Context(), user.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "读取加密状态失败")
		return
	}
	if st.Mode != db.EncryptionModeE2EE || expectedHash == "" {
		writeError(w, http.StatusConflict, db.ErrE2EENotEnabled.Error())
		return
	}
	gotHash := hashE2EEAuthProof(body.AuthProof)
	if subtle.ConstantTimeCompare([]byte(expectedHash), []byte(gotHash)) != 1 {
		writeError(w, http.StatusForbidden, db.ErrE2EEAuthMismatch.Error())
		return
	}

	if err := s.store.DisableE2EE(r.Context(), user.ID, body.Bundle); err != nil {
		if strings.Contains(err.Error(), "加密") {
			writeError(w, http.StatusConflict, err.Error())
			return
		}
		writeError(w, http.StatusInternalServerError, "切回方案一失败: "+err.Error())
		return
	}

	encResp, _ := s.buildEncryptionStatusResponse(r, user)
	freshBundle, err := s.store.GetFullBundle(r.Context(), user.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "读取解密后数据包失败: "+err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":         true,
		"encryption": encResp,
		"bundle":     freshBundle,
	})
}
