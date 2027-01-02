package api

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"time"

	"github.com/Geophysicists/Aiji/internal/auth"
	"github.com/Geophysicists/Aiji/internal/db"
	"github.com/Geophysicists/Aiji/internal/mail"
	"github.com/Geophysicists/Aiji/internal/models"
)

type adminAuthedHandler func(w http.ResponseWriter, r *http.Request, adminUser *models.UserAccount)

func (s *Server) requireSuperAdmin(next adminAuthedHandler) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		user, err := s.resolveAuthenticatedUser(r)
		if err != nil {
			writeError(w, http.StatusUnauthorized, err.Error())
			return
		}
		if user.Role != "super_admin" {
			writeError(w, http.StatusForbidden, "权限不足：仅超级管理员可访问后台管理系统")
			return
		}
		next(w, r, user)
	}
}

func (s *Server) handleAdminStatus(w http.ResponseWriter, r *http.Request) {
	cnt, err := s.store.CountSuperAdmins(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "读取管理员状态失败")
		return
	}
	initialized := cnt > 0

	user, authErr := s.resolveAuthenticatedUser(r)
	if authErr == nil && user != nil {
		writeJSON(w, http.StatusOK, map[string]any{
			"initialized":   initialized,
			"authenticated": true,
			"isSuperAdmin":  user.Role == "super_admin",
			"user":          user,
		})
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"initialized":   initialized,
		"authenticated": false,
		"isSuperAdmin":  false,
	})
}

func (s *Server) handleAdminBootstrap(w http.ResponseWriter, r *http.Request) {
	cnt, err := s.store.CountSuperAdmins(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "读取管理员状态失败")
		return
	}
	if cnt > 0 {
		writeError(w, http.StatusForbidden, "超级管理员已初始化完成，请直接使用管理员账号登录")
		return
	}

	var body struct {
		SetupToken string `json:"setupToken"`
		Username   string `json:"username"`
		Nickname   string `json:"nickname"`
		Email      string `json:"email"`
		Password   string `json:"password"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	if !auth.VerifyAdminSetupToken(s.cfg.DataDir, s.cfg.AdminSetupToken, body.SetupToken) {
		writeError(w, http.StatusForbidden, "服务端初始化密钥 (Setup Token) 不正确，请前往服务器数据目录 .admin_setup_token 或容器启动日志查看")
		return
	}
	if len(body.Password) < 8 {
		writeError(w, http.StatusBadRequest, "超级管理员密码长度至少需要 8 位")
		return
	}
	var emailNorm string
	if strings.TrimSpace(body.Email) != "" {
		validEmail, err := mail.ValidateEmail(body.Email)
		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		emailNorm = validEmail
	}
	hash, err := auth.HashPassword(body.Password)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "密码加密失败")
		return
	}
	adminUser, err := s.store.BootstrapSuperAdmin(r.Context(), body.Username, hash, strings.TrimSpace(body.Nickname), emailNorm)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	auth.ClearAdminSetupToken(s.cfg.DataDir)

	tok, err := s.authMgr.SignToken(adminUser.ID, adminUser.Username, 30*24*time.Hour)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "签发令牌失败")
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{
		"ok":    true,
		"token": tok,
		"user":  adminUser,
	})
}

func (s *Server) handleAdminOverview(w http.ResponseWriter, r *http.Request, _ *models.UserAccount) {
	users, _ := s.store.ListAdminUsers(r.Context())
	var activeUsers, disabledUsers, verifiedEmailUsers, superAdminCount int
	for _, u := range users {
		if u.Status == "disabled" {
			disabledUsers++
		} else {
			activeUsers++
		}
		if u.EmailVerified {
			verifiedEmailUsers++
		}
		if u.Role == "super_admin" && u.Status == "active" {
			superAdminCount++
		}
	}

	tableStats, _ := s.store.GetAdminTableStats(r.Context())

	// Media uploads scan
	uploadsDir := filepath.Join(s.cfg.DataDir, "uploads")
	entries, _ := os.ReadDir(uploadsDir)
	refs, _ := s.store.GetReferencedUploadFilenames(r.Context())
	var uploadFileCount, orphanFileCount int
	var uploadTotalBytes, orphanBytes int64
	for _, ent := range entries {
		if ent.IsDir() {
			continue
		}
		uploadFileCount++
		var sz int64
		if info, err := ent.Info(); err == nil {
			sz = info.Size()
		}
		uploadTotalBytes += sz
		if !refs[ent.Name()] {
			orphanFileCount++
			orphanBytes += sz
		}
	}

	var mem runtime.MemStats
	runtime.ReadMemStats(&mem)
	sysCfg, _ := s.store.GetSystemConfigRaw(r.Context(), s.cfg.WxAppID, s.cfg.WxSecret)
	smtpCfg := s.currentSMTPConfig(sysCfg)

	writeJSON(w, http.StatusOK, map[string]any{
		"runtime": map[string]any{
			"version":          "2.4.2",
			"goVersion":        runtime.Version(),
			"goroutines":       runtime.NumGoroutine(),
			"allocBytes":       mem.Alloc,
			"sysBytes":         mem.Sys,
			"uptimeSeconds":    int64(time.Since(s.startedAt).Seconds()),
			"dbEngine":         s.store.Driver(),
			"smtpReady":        smtpCfg.IsConfigured(),
			"wechatReady":      sysCfg.WxAppID != "" && sysCfg.WxSecret != "",
			"encryptionAtRest": "AES-256-GCM",
		},
		"users": map[string]any{
			"total":         len(users),
			"active":        activeUsers,
			"disabled":      disabledUsers,
			"emailVerified": verifiedEmailUsers,
			"superAdmins":   superAdminCount,
			"e2eeUsers":     s.store.CountE2EEUsers(r.Context()),
		},
		"media": map[string]any{
			"fileCount":   uploadFileCount,
			"totalBytes":  uploadTotalBytes,
			"orphanCount": orphanFileCount,
			"orphanBytes": orphanBytes,
		},
		"tables": tableStats,
	})
}

func (s *Server) handleAdminListUsers(w http.ResponseWriter, r *http.Request, _ *models.UserAccount) {
	users, err := s.store.ListAdminUsers(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "读取用户列表失败: "+err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"items": users,
	})
}

func (s *Server) handleAdminCreateUser(w http.ResponseWriter, r *http.Request, _ *models.UserAccount) {
	var body struct {
		Username      string `json:"username"`
		Nickname      string `json:"nickname"`
		Email         string `json:"email"`
		EmailVerified bool   `json:"emailVerified"`
		Password      string `json:"password"`
		Role          string `json:"role"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	uname := strings.TrimSpace(body.Username)
	if len(uname) < 2 || len(uname) > 32 || uname == "default" {
		writeError(w, http.StatusBadRequest, "用户名需为 2~32 个字符且不可为 default")
		return
	}
	if len(body.Password) < 6 {
		writeError(w, http.StatusBadRequest, "密码长度至少需要 6 位")
		return
	}
	var emailNorm string
	if strings.TrimSpace(body.Email) != "" {
		validEmail, err := mail.ValidateEmail(body.Email)
		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		emailNorm = validEmail
	}
	role := body.Role
	if role != "super_admin" {
		role = "user"
	}
	hash, err := auth.HashPassword(body.Password)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "密码加密失败")
		return
	}
	user, err := s.store.CreateUser(r.Context(), uname, hash, strings.TrimSpace(body.Nickname), emailNorm, emailNorm != "" && body.EmailVerified, role)
	if err != nil {
		writeError(w, http.StatusConflict, "创建失败：用户名或邮箱已被占用")
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{
		"ok":   true,
		"user": user,
	})
}

func (s *Server) handleAdminUpdateUser(w http.ResponseWriter, r *http.Request, adminUser *models.UserAccount) {
	targetID := strings.TrimSpace(r.PathValue("id"))
	if targetID == "" {
		writeError(w, http.StatusBadRequest, "缺少目标用户 ID")
		return
	}
	var body struct {
		Nickname      *string `json:"nickname"`
		Email         *string `json:"email"`
		EmailVerified *bool   `json:"emailVerified"`
		Role          *string `json:"role"`
		Status        *string `json:"status"`
		NewPassword   *string `json:"newPassword"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "请求格式错误")
		return
	}

	var patch db.AdminUserUpdatePatch
	patch.Nickname = body.Nickname
	if body.Email != nil {
		trimmed := strings.TrimSpace(*body.Email)
		if trimmed != "" {
			validEmail, err := mail.ValidateEmail(trimmed)
			if err != nil {
				writeError(w, http.StatusBadRequest, err.Error())
				return
			}
			patch.Email = &validEmail
		} else {
			empty := ""
			patch.Email = &empty
		}
	}
	patch.EmailVerified = body.EmailVerified
	patch.Role = body.Role
	patch.Status = body.Status

	if body.NewPassword != nil && strings.TrimSpace(*body.NewPassword) != "" {
		if len(*body.NewPassword) < 6 {
			writeError(w, http.StatusBadRequest, "重置密码长度至少需要 6 位")
			return
		}
		hash, err := auth.HashPassword(*body.NewPassword)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "密码加密失败")
			return
		}
		patch.PasswordHash = &hash
	}

	updated, err := s.store.UpdateAdminUser(r.Context(), adminUser.ID, targetID, patch)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":   true,
		"user": updated,
	})
}

func (s *Server) handleAdminDeleteUser(w http.ResponseWriter, r *http.Request, adminUser *models.UserAccount) {
	targetID := strings.TrimSpace(r.PathValue("id"))
	if targetID == "" {
		writeError(w, http.StatusBadRequest, "缺少目标用户 ID")
		return
	}
	if err := s.store.DeleteAdminUser(r.Context(), adminUser.ID, targetID); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (s *Server) handleAdminGetConfig(w http.ResponseWriter, r *http.Request, _ *models.UserAccount) {
	cfg, err := s.store.GetSystemConfigMasked(r.Context(), s.cfg.WxAppID, s.cfg.WxSecret)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "读取系统配置失败: "+err.Error())
		return
	}
	writeJSON(w, http.StatusOK, cfg)
}

func (s *Server) handleAdminUpdateConfig(w http.ResponseWriter, r *http.Request, _ *models.UserAccount) {
	var body models.SystemConfig
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "配置参数格式错误")
		return
	}

	// If SMTP host is filled, validate custom SMTP fields (e.g. requiring SmtpFrom when SmtpUser is "resend")
	if strings.TrimSpace(body.SmtpHost) != "" {
		rawExisting, _ := s.store.GetSystemConfigRaw(r.Context(), s.cfg.WxAppID, s.cfg.WxSecret)
		candidate := body
		if candidate.SmtpPass == db.MaskedSecretPlaceholder {
			candidate.SmtpPass = rawExisting.SmtpPass
		}
		if err := s.currentSMTPConfig(candidate).ValidateConfig(); err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
	}

	if err := s.store.UpdateSystemConfig(r.Context(), body, s.cfg.WxAppID, s.cfg.WxSecret); err != nil {
		writeError(w, http.StatusInternalServerError, "保存系统配置失败: "+err.Error())
		return
	}
	masked, _ := s.store.GetSystemConfigMasked(r.Context(), s.cfg.WxAppID, s.cfg.WxSecret)
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":     true,
		"config": masked,
	})
}

func (s *Server) handleAdminTestSMTP(w http.ResponseWriter, r *http.Request, adminUser *models.UserAccount) {
	var body struct {
		ToEmail string               `json:"toEmail"`
		Config  *models.SystemConfig `json:"config,omitempty"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	toEmail := strings.TrimSpace(body.ToEmail)
	if toEmail == "" {
		toEmail = adminUser.Email
	}
	validTo, err := mail.ValidateEmail(toEmail)
	if err != nil {
		writeError(w, http.StatusBadRequest, "请输入用于接收测试邮件的有效收件邮箱地址")
		return
	}

	rawCfg, _ := s.store.GetSystemConfigRaw(r.Context(), s.cfg.WxAppID, s.cfg.WxSecret)
	useCfg := rawCfg
	if body.Config != nil {
		useCfg = *body.Config
		if useCfg.SmtpPass == db.MaskedSecretPlaceholder || (useCfg.SmtpPass == "" && useCfg.SmtpPassSet) {
			useCfg.SmtpPass = rawCfg.SmtpPass
		}
		if useCfg.SiteTitle == "" {
			useCfg.SiteTitle = rawCfg.SiteTitle
		}
	}

	smtpCfg := s.currentSMTPConfig(useCfg)
	if err := smtpCfg.ValidateConfig(); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	if err := mail.SendTestMail(smtpCfg, useCfg.SiteTitle, validTo); err != nil {
		writeError(w, http.StatusBadGateway, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":      true,
		"message": fmt.Sprintf("测试邮件已通过 %s (%s) 成功发送至 %s", strings.TrimSpace(smtpCfg.Host), smtpCfg.EffectiveFrom(), validTo),
	})
}

func (s *Server) handleAdminCleanupMedia(w http.ResponseWriter, r *http.Request, _ *models.UserAccount) {
	uploadsDir := filepath.Join(s.cfg.DataDir, "uploads")
	entries, err := os.ReadDir(uploadsDir)
	if err != nil {
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "deletedCount": 0, "freedBytes": 0})
		return
	}
	refs, err := s.store.GetReferencedUploadFilenames(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "扫描数据库媒体引用失败: "+err.Error())
		return
	}

	var deletedCount int
	var freedBytes int64
	for _, ent := range entries {
		if ent.IsDir() {
			continue
		}
		if !refs[ent.Name()] {
			var sz int64
			if info, err := ent.Info(); err == nil {
				sz = info.Size()
			}
			if os.Remove(filepath.Join(uploadsDir, ent.Name())) == nil {
				deletedCount++
				freedBytes += sz
			}
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":           true,
		"deletedCount": deletedCount,
		"freedBytes":   freedBytes,
	})
}

func (s *Server) handleAdminResetPublicWorkspace(w http.ResponseWriter, r *http.Request, _ *models.UserAccount) {
	if err := s.store.ReplaceFullBundle(r.Context(), "default", db.BuildStarterSeedBundle()); err != nil {
		writeError(w, http.StatusInternalServerError, "重置公共体验空间失败: "+err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (s *Server) handleAdminResetTrialWorkspace(w http.ResponseWriter, r *http.Request, _ *models.UserAccount) {
	if err := s.store.ResetTrialWorkspace(r.Context()); err != nil {
		writeError(w, http.StatusBadRequest, "重置试用账号数据失败: "+err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}
