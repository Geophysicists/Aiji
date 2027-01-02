package api

import (
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/Geophysicists/Aiji/internal/auth"
	"github.com/Geophysicists/Aiji/internal/db"
	"github.com/Geophysicists/Aiji/internal/mail"
	"github.com/Geophysicists/Aiji/internal/models"
)

type Config struct {
	DataDir         string
	RequireAuth     bool
	WxAppID         string
	WxSecret        string
	AdminSetupToken string
	StaticFS        fs.FS // sub-FS rooted at dist/
}

type Server struct {
	store     *db.Store
	authMgr   *auth.Manager
	cfg       Config
	mux       *http.ServeMux
	startedAt time.Time
}

func NewServer(store *db.Store, authMgr *auth.Manager, cfg Config) *Server {
	_ = os.MkdirAll(filepath.Join(cfg.DataDir, "uploads"), 0o755)
	s := &Server{
		store:     store,
		authMgr:   authMgr,
		cfg:       cfg,
		mux:       http.NewServeMux(),
		startedAt: time.Now(),
	}
	s.routes()
	return s
}

func (s *Server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	// Multi-end CORS headers (Web, WeChat Mini Program, Native Mobile Clients)
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
	w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Client-Platform")
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	s.mux.ServeHTTP(w, r)
}

func (s *Server) routes() {
	s.mux.HandleFunc("GET /api/v1/health", s.handleHealth)

	// Auth, Email OTP & Password Recovery
	s.mux.HandleFunc("GET /api/v1/auth/config", s.handleAuthConfig)
	s.mux.HandleFunc("POST /api/v1/auth/send-code", s.handleSendEmailCode)
	s.mux.HandleFunc("POST /api/v1/auth/register", s.handleRegister)
	s.mux.HandleFunc("POST /api/v1/auth/login", s.handleLogin)
	s.mux.HandleFunc("POST /api/v1/auth/reset-password", s.handleResetPassword)
	s.mux.HandleFunc("POST /api/v1/auth/bind-email", s.handleBindEmail)
	s.mux.HandleFunc("POST /api/v1/auth/change-password", s.handleChangePassword)
	s.mux.HandleFunc("POST /api/v1/auth/wechat", s.handleWeChatLogin)
	s.mux.HandleFunc("GET /api/v1/auth/me", s.handleMe)
	s.mux.HandleFunc("GET /api/v1/auth/encryption", s.handleGetEncryptionStatus)
	s.mux.HandleFunc("POST /api/v1/auth/encryption/enable-e2ee", s.handleEnableE2EE)
	s.mux.HandleFunc("POST /api/v1/auth/encryption/update-e2ee-keys", s.handleUpdateE2EEKeys)
	s.mux.HandleFunc("POST /api/v1/auth/encryption/disable-e2ee", s.handleDisableE2EE)

	// Super Admin Console API (/admin)
	s.mux.HandleFunc("GET /api/v1/admin/status", s.handleAdminStatus)
	s.mux.HandleFunc("POST /api/v1/admin/bootstrap", s.handleAdminBootstrap)
	s.mux.HandleFunc("GET /api/v1/admin/overview", s.requireSuperAdmin(s.handleAdminOverview))
	s.mux.HandleFunc("GET /api/v1/admin/users", s.requireSuperAdmin(s.handleAdminListUsers))
	s.mux.HandleFunc("POST /api/v1/admin/users", s.requireSuperAdmin(s.handleAdminCreateUser))
	s.mux.HandleFunc("PATCH /api/v1/admin/users/{id}", s.requireSuperAdmin(s.handleAdminUpdateUser))
	s.mux.HandleFunc("DELETE /api/v1/admin/users/{id}", s.requireSuperAdmin(s.handleAdminDeleteUser))
	s.mux.HandleFunc("GET /api/v1/admin/config", s.requireSuperAdmin(s.handleAdminGetConfig))
	s.mux.HandleFunc("PUT /api/v1/admin/config", s.requireSuperAdmin(s.handleAdminUpdateConfig))
	s.mux.HandleFunc("POST /api/v1/admin/smtp/test", s.requireSuperAdmin(s.handleAdminTestSMTP))
	s.mux.HandleFunc("POST /api/v1/admin/media/cleanup", s.requireSuperAdmin(s.handleAdminCleanupMedia))
	s.mux.HandleFunc("POST /api/v1/admin/public-workspace/reset", s.requireSuperAdmin(s.handleAdminResetPublicWorkspace))
	s.mux.HandleFunc("POST /api/v1/admin/trial-workspace/reset", s.requireSuperAdmin(s.handleAdminResetTrialWorkspace))

	// Full Bootstrap & Atomic Bundle Replace
	s.mux.HandleFunc("GET /api/v1/bootstrap", s.handleBootstrap)
	s.mux.HandleFunc("PUT /api/v1/bundle", s.handleReplaceBundle)
	s.mux.HandleFunc("POST /api/v1/bundle/reset-demo", s.handleResetDemo)

	// Multi-End Incremental Delta Sync (Web / WeChat Mini Program / Mobile App)
	s.mux.HandleFunc("GET /api/v1/sync/pull", s.handleSyncPull)
	s.mux.HandleFunc("POST /api/v1/sync/push", s.handleSyncPush)

	// Cross-device Sync Codes
	s.mux.HandleFunc("POST /api/v1/sync-codes", s.handleCreateSyncCode)
	s.mux.HandleFunc("GET /api/v1/sync-codes/{code}", s.handleGetSyncCode)

	// Media Upload & Delivery (decoupled from JSON DB rows)
	s.mux.HandleFunc("POST /api/v1/media/upload", s.handleMediaUpload)
	s.mux.HandleFunc("GET /uploads/{filename}", s.handleServeUpload)

	// Server-side Unified Due Reminders
	s.mux.HandleFunc("GET /api/v1/reminders/due", s.handleDueReminders)

	// Stateless Per-User AI Chat CORS Relay (never stores or shares API keys)
	s.mux.HandleFunc("POST /api/v1/ai/chat", s.handleUserAIChatProxy)

	// Embedded Frontend SPA fallback (including /admin)
	s.mux.HandleFunc("/", s.handleSPA)
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]any{
		"error": msg,
		"code":  status,
	})
}

const unauthenticatedWriteMessage = "目前未登录账户，修改数据无法保存，请注册账户使用，或者登录试用账号体验"

func (s *Server) currentSMTPConfig(sysCfg models.SystemConfig) mail.SMTPConfig {
	return mail.SMTPConfig{
		Host:     sysCfg.SmtpHost,
		Port:     sysCfg.SmtpPort,
		User:     sysCfg.SmtpUser,
		Pass:     sysCfg.SmtpPass,
		From:     sysCfg.SmtpFrom,
		FromName: sysCfg.SmtpFromName,
		ReplyTo:  sysCfg.SmtpReplyTo,
		SSLMode:  sysCfg.SmtpSSLMode,
	}
}

func (s *Server) resolveAuthenticatedUser(r *http.Request) (*models.UserAccount, error) {
	hdr := strings.TrimSpace(r.Header.Get("Authorization"))
	if !strings.HasPrefix(strings.ToLower(hdr), "bearer ") {
		return nil, errors.New("未登录或缺少身份凭证")
	}
	tok := strings.TrimSpace(hdr[7:])
	if tok == "" {
		return nil, errors.New("未登录或身份凭证为空")
	}
	claims, err := s.authMgr.VerifyToken(tok)
	if err != nil {
		return nil, errors.New("登录状态已过期，请重新登录")
	}
	user, err := s.store.GetUserByID(r.Context(), claims.UserID)
	if err != nil || user.ID == "default" {
		return nil, errors.New("账号不存在或已注销")
	}
	if user.Status == "disabled" {
		return nil, errors.New("该账号已被管理员禁用")
	}
	return user, nil
}

// requireWriteUserID enforces that all data modifications require a logged-in account (or trial account),
// keeping the unauthenticated public showcase strictly read-only.
func (s *Server) requireWriteUserID(r *http.Request) (string, error) {
	hdr := strings.TrimSpace(r.Header.Get("Authorization"))
	if !strings.HasPrefix(strings.ToLower(hdr), "bearer ") || strings.TrimSpace(hdr[7:]) == "" {
		return "", errors.New(unauthenticatedWriteMessage)
	}
	u, err := s.resolveAuthenticatedUser(r)
	if err != nil {
		return "", err
	}
	return u.ID, nil
}

func (s *Server) resolveUser(r *http.Request) (userID string, isAuthenticated bool, err error) {
	hdr := strings.TrimSpace(r.Header.Get("Authorization"))
	if strings.HasPrefix(strings.ToLower(hdr), "bearer ") && strings.TrimSpace(hdr[7:]) != "" {
		u, authErr := s.resolveAuthenticatedUser(r)
		if authErr != nil {
			return "", false, authErr
		}
		return u.ID, true, nil
	}
	sysCfg, _ := s.store.GetSystemConfigRaw(r.Context(), s.cfg.WxAppID, s.cfg.WxSecret)
	if s.cfg.RequireAuth || !sysCfg.AllowPublicWorkspace {
		return "", false, errors.New("站点已开启私有访问保护，请先登录个人账号")
	}
	return "default", false, nil
}

/* ---------------- HANDLERS ---------------- */

func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"status":     "ok",
		"app":        "Ai 记 (Aiji)",
		"version":    "2.4.3",
		"serverTime": time.Now().UnixMilli(),
	})
}

func (s *Server) handleAuthConfig(w http.ResponseWriter, r *http.Request) {
	sysCfg, _ := s.store.GetSystemConfigRaw(r.Context(), s.cfg.WxAppID, s.cfg.WxSecret)
	smtpCfg := s.currentSMTPConfig(sysCfg)
	trialAvail := s.store.IsTrialAccountAvailable(r.Context())
	resp := models.PublicAuthConfig{
		SiteTitle:                sysCfg.SiteTitle,
		AllowRegistration:        sysCfg.AllowRegistration,
		AllowPublicWorkspace:     !s.cfg.RequireAuth && sysCfg.AllowPublicWorkspace,
		RequireEmailVerification: sysCfg.RequireEmailVerification,
		SmtpConfigured:           smtpCfg.IsConfigured(),
		TrialEnabled:             trialAvail,
	}
	if trialAvail {
		resp.TrialUsername = db.TrialAccountUsername
		resp.TrialPassword = db.TrialAccountDefaultPass
	}
	writeJSON(w, http.StatusOK, resp)
}

func (s *Server) handleSendEmailCode(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Email   string `json:"email"`
		Purpose string `json:"purpose"` // "register" | "reset_password" | "bind_email"
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	emailNorm, err := mail.ValidateEmail(body.Email)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	purpose := strings.TrimSpace(body.Purpose)
	if purpose != "register" && purpose != "reset_password" && purpose != "bind_email" {
		writeError(w, http.StatusBadRequest, "不支持的验证码用途")
		return
	}

	sysCfg, _ := s.store.GetSystemConfigRaw(r.Context(), s.cfg.WxAppID, s.cfg.WxSecret)
	smtpCfg := s.currentSMTPConfig(sysCfg)
	if !smtpCfg.IsConfigured() {
		writeError(w, http.StatusServiceUnavailable, "站点尚未配置发信邮箱服务 (SMTP)，请管理员先在管理后台配置")
		return
	}

	switch purpose {
	case "register":
		if !sysCfg.AllowRegistration {
			writeError(w, http.StatusForbidden, "站点当前已关闭公开注册")
			return
		}
		taken, err := s.store.IsEmailTaken(r.Context(), emailNorm, "")
		if err != nil {
			writeError(w, http.StatusInternalServerError, "查询邮箱状态失败")
			return
		}
		if taken {
			writeError(w, http.StatusConflict, "该邮箱已被注册，请直接登录或找回密码")
			return
		}
	case "reset_password":
		u, err := s.store.GetUserByEmail(r.Context(), emailNorm)
		if err != nil || u == nil {
			writeError(w, http.StatusNotFound, "未找到绑定该邮箱的账号")
			return
		}
		if u.Status == "disabled" {
			writeError(w, http.StatusForbidden, "该账号已被管理员禁用")
			return
		}
	case "bind_email":
		authedUser, authErr := s.resolveAuthenticatedUser(r)
		if authErr != nil {
			writeError(w, http.StatusUnauthorized, authErr.Error())
			return
		}
		taken, err := s.store.IsEmailTaken(r.Context(), emailNorm, authedUser.ID)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "查询邮箱状态失败")
			return
		}
		if taken {
			writeError(w, http.StatusConflict, "该邮箱已被其他账号绑定")
			return
		}
	}

	code, err := s.store.CreateEmailVerificationCode(r.Context(), emailNorm, purpose)
	if err != nil {
		writeError(w, http.StatusTooManyRequests, err.Error())
		return
	}

	if err := mail.SendVerificationCode(smtpCfg, sysCfg.SiteTitle, emailNorm, code, purpose); err != nil {
		writeError(w, http.StatusBadGateway, "发送验证码邮件失败: "+err.Error())
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"ok":      true,
		"message": "验证码已发送至邮箱，10 分钟内有效",
	})
}

func (s *Server) handleRegister(w http.ResponseWriter, r *http.Request) {
	sysCfg, _ := s.store.GetSystemConfigRaw(r.Context(), s.cfg.WxAppID, s.cfg.WxSecret)
	if !sysCfg.AllowRegistration {
		writeError(w, http.StatusForbidden, "站点当前已关闭新用户公开注册")
		return
	}

	var body struct {
		Username  string `json:"username"`
		Email     string `json:"email"`
		EmailCode string `json:"emailCode"`
		Password  string `json:"password"`
		Nickname  string `json:"nickname"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	uname := strings.TrimSpace(body.Username)
	if len(uname) < 2 || len(uname) > 32 || uname == "default" {
		writeError(w, http.StatusBadRequest, "用户名需为 2~32 个字符（且不可为 default）")
		return
	}
	if len(body.Password) < 6 {
		writeError(w, http.StatusBadRequest, "密码长度至少需要 6 位")
		return
	}

	emailNorm, err := mail.ValidateEmail(body.Email)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	taken, err := s.store.IsEmailTaken(r.Context(), emailNorm, "")
	if err != nil {
		writeError(w, http.StatusInternalServerError, "校验邮箱失败")
		return
	}
	if taken {
		writeError(w, http.StatusConflict, "该邮箱已被注册，请直接登录或使用邮箱找回密码")
		return
	}

	emailVerified := false
	if sysCfg.RequireEmailVerification {
		if err := s.store.VerifyAndConsumeEmailCode(r.Context(), emailNorm, "register", body.EmailCode); err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		emailVerified = true
	}

	hash, err := auth.HashPassword(body.Password)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "密码加密失败")
		return
	}
	user, err := s.store.CreateUser(r.Context(), uname, hash, strings.TrimSpace(body.Nickname), emailNorm, emailVerified, "user")
	if err != nil {
		writeError(w, http.StatusConflict, "该用户名或邮箱已被注册，请换一个或直接登录")
		return
	}
	tok, err := s.authMgr.SignToken(user.ID, user.Username, 30*24*time.Hour)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "签发令牌失败")
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{
		"token": tok,
		"user":  user,
	})
}

func (s *Server) handleLogin(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Username string `json:"username"`
		Password string `json:"password"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	uname := strings.TrimSpace(body.Username)
	user, hash, err := s.store.GetUserForLogin(r.Context(), uname)
	if err != nil || hash == "" || !auth.CheckPassword(hash, body.Password) {
		writeError(w, http.StatusUnauthorized, "用户名/邮箱或密码错误")
		return
	}
	if user.Status == "disabled" {
		writeError(w, http.StatusForbidden, "该账号已被管理员禁用，请联系站点管理员")
		return
	}
	tok, err := s.authMgr.SignToken(user.ID, user.Username, 30*24*time.Hour)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "签发令牌失败")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"token": tok,
		"user":  user,
	})
}

func (s *Server) handleResetPassword(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Email       string `json:"email"`
		EmailCode   string `json:"emailCode"`
		NewPassword string `json:"newPassword"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	emailNorm, err := mail.ValidateEmail(body.Email)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	if len(body.NewPassword) < 6 {
		writeError(w, http.StatusBadRequest, "新密码长度至少需要 6 位")
		return
	}
	user, err := s.store.GetUserByEmail(r.Context(), emailNorm)
	if err != nil || user == nil {
		writeError(w, http.StatusNotFound, "未找到绑定该邮箱的账号")
		return
	}
	if user.Status == "disabled" {
		writeError(w, http.StatusForbidden, "该账号已被管理员禁用")
		return
	}
	if err := s.store.VerifyAndConsumeEmailCode(r.Context(), emailNorm, "reset_password", body.EmailCode); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	hash, err := auth.HashPassword(body.NewPassword)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "密码加密失败")
		return
	}
	if err := s.store.UpdateUserPassword(r.Context(), user.ID, hash); err != nil {
		writeError(w, http.StatusInternalServerError, "更新密码失败")
		return
	}
	if !user.EmailVerified {
		_ = s.store.BindUserEmail(r.Context(), user.ID, emailNorm, true)
		user.EmailVerified = true
	}
	tok, err := s.authMgr.SignToken(user.ID, user.Username, 30*24*time.Hour)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "签发令牌失败")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":    true,
		"token": tok,
		"user":  user,
	})
}

func (s *Server) handleBindEmail(w http.ResponseWriter, r *http.Request) {
	user, authErr := s.resolveAuthenticatedUser(r)
	if authErr != nil {
		writeError(w, http.StatusUnauthorized, authErr.Error())
		return
	}
	if strings.EqualFold(user.Username, db.TrialAccountUsername) {
		writeError(w, http.StatusForbidden, "公开试用账号不支持绑定个人邮箱，请注册属于你的独立个人账号")
		return
	}
	var body struct {
		Email     string `json:"email"`
		EmailCode string `json:"emailCode"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	emailNorm, err := mail.ValidateEmail(body.Email)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	sysCfg, _ := s.store.GetSystemConfigRaw(r.Context(), s.cfg.WxAppID, s.cfg.WxSecret)
	smtpCfg := s.currentSMTPConfig(sysCfg)
	verified := false
	if smtpCfg.IsConfigured() {
		if err := s.store.VerifyAndConsumeEmailCode(r.Context(), emailNorm, "bind_email", body.EmailCode); err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		verified = true
	}
	if err := s.store.BindUserEmail(r.Context(), user.ID, emailNorm, verified); err != nil {
		writeError(w, http.StatusConflict, err.Error())
		return
	}
	fresh, _ := s.store.GetUserByID(r.Context(), user.ID)
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":   true,
		"user": fresh,
	})
}

func (s *Server) handleChangePassword(w http.ResponseWriter, r *http.Request) {
	authedUser, authErr := s.resolveAuthenticatedUser(r)
	if authErr != nil {
		writeError(w, http.StatusUnauthorized, authErr.Error())
		return
	}
	if strings.EqualFold(authedUser.Username, db.TrialAccountUsername) {
		writeError(w, http.StatusForbidden, "公开试用账号不支持修改密码，请注册属于你的独立个人账号")
		return
	}
	var body struct {
		OldPassword string `json:"oldPassword"`
		NewPassword string `json:"newPassword"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	if len(body.NewPassword) < 6 {
		writeError(w, http.StatusBadRequest, "新密码长度至少需要 6 位")
		return
	}
	_, hash, err := s.store.GetUserForLogin(r.Context(), authedUser.Username)
	if err != nil || (hash != "" && !auth.CheckPassword(hash, body.OldPassword)) {
		writeError(w, http.StatusUnauthorized, "当前原密码不正确")
		return
	}
	newHash, err := auth.HashPassword(body.NewPassword)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "密码加密失败")
		return
	}
	if err := s.store.UpdateUserPassword(r.Context(), authedUser.ID, newHash); err != nil {
		writeError(w, http.StatusInternalServerError, "修改密码失败")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (s *Server) handleWeChatLogin(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Code     string `json:"code"`
		Nickname string `json:"nickname"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || strings.TrimSpace(body.Code) == "" {
		writeError(w, http.StatusBadRequest, "缺少微信小程序登录 code")
		return
	}

	sysCfg, _ := s.store.GetSystemConfigRaw(r.Context(), s.cfg.WxAppID, s.cfg.WxSecret)
	var openID string
	if sysCfg.WxAppID != "" && sysCfg.WxSecret != "" {
		wxURL := fmt.Sprintf(
			"https://api.weixin.qq.com/sns/jscode2session?appid=%s&secret=%s&js_code=%s&grant_type=authorization_code",
			url.QueryEscape(sysCfg.WxAppID),
			url.QueryEscape(sysCfg.WxSecret),
			url.QueryEscape(body.Code),
		)
		resp, err := http.Get(wxURL)
		if err != nil {
			writeError(w, http.StatusBadGateway, "连接微信鉴权服务失败")
			return
		}
		defer resp.Body.Close()
		var wxRes struct {
			OpenID  string `json:"openid"`
			ErrCode int    `json:"errcode"`
			ErrMsg  string `json:"errmsg"`
		}
		if err := json.NewDecoder(resp.Body).Decode(&wxRes); err != nil || wxRes.OpenID == "" {
			writeError(w, http.StatusUnauthorized, "微信 code2Session 校验未通过: "+wxRes.ErrMsg)
			return
		}
		openID = wxRes.OpenID
	} else {
		writeError(w, http.StatusServiceUnavailable, "站点尚未配置微信小程序 AppID 与 Secret")
		return
	}

	user, err := s.store.GetOrCreateWeChatUser(r.Context(), openID, body.Nickname)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "创建微信关联用户失败")
		return
	}
	if user.Status == "disabled" {
		writeError(w, http.StatusForbidden, "该账号已被管理员禁用")
		return
	}
	tok, _ := s.authMgr.SignToken(user.ID, user.Username, 30*24*time.Hour)
	writeJSON(w, http.StatusOK, map[string]any{
		"token": tok,
		"user":  user,
	})
}

func (s *Server) handleMe(w http.ResponseWriter, r *http.Request) {
	hdr := strings.TrimSpace(r.Header.Get("Authorization"))
	if strings.HasPrefix(strings.ToLower(hdr), "bearer ") && strings.TrimSpace(hdr[7:]) != "" {
		u, err := s.resolveAuthenticatedUser(r)
		if err != nil {
			writeError(w, http.StatusUnauthorized, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"authenticated": true,
			"user":          u,
		})
		return
	}
	sysCfg, _ := s.store.GetSystemConfigRaw(r.Context(), s.cfg.WxAppID, s.cfg.WxSecret)
	if s.cfg.RequireAuth || !sysCfg.AllowPublicWorkspace {
		writeJSON(w, http.StatusOK, map[string]any{
			"authenticated": false,
			"requireLogin":  true,
			"allowRegister": sysCfg.AllowRegistration,
			"emailVerify":   sysCfg.RequireEmailVerification,
		})
		return
	}
	user, err := s.store.GetUserByID(r.Context(), "default")
	if err != nil {
		writeError(w, http.StatusNotFound, "默认空间不存在")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"authenticated": false,
		"user":          user,
	})
}

func (s *Server) handleBootstrap(w http.ResponseWriter, r *http.Request) {
	uid, _, err := s.resolveUser(r)
	if err != nil {
		writeError(w, http.StatusUnauthorized, err.Error())
		return
	}
	bundle, err := s.store.GetFullBundle(r.Context(), uid)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "读取数据库失败: "+err.Error())
		return
	}
	writeJSON(w, http.StatusOK, bundle)
}

func (s *Server) handleReplaceBundle(w http.ResponseWriter, r *http.Request) {
	uid, err := s.requireWriteUserID(r)
	if err != nil {
		writeError(w, http.StatusUnauthorized, err.Error())
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 32<<20)
	var b models.PersistedBundle
	if err := json.NewDecoder(r.Body).Decode(&b); err != nil {
		writeError(w, http.StatusBadRequest, "解析数据包失败: "+err.Error())
		return
	}
	if err := s.store.ReplaceFullBundle(r.Context(), uid, b); err != nil {
		if strings.Contains(err.Error(), "加密") {
			writeError(w, http.StatusConflict, err.Error())
			return
		}
		writeError(w, http.StatusInternalServerError, "写入数据库失败: "+err.Error())
		return
	}
	fresh, err := s.store.GetFullBundle(r.Context(), uid)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, fresh)
}

func (s *Server) handleResetDemo(w http.ResponseWriter, r *http.Request) {
	uid, err := s.requireWriteUserID(r)
	if err != nil {
		writeError(w, http.StatusUnauthorized, err.Error())
		return
	}
	if s.store.GetEncryptionMode(r.Context(), uid) == db.EncryptionModeE2EE {
		writeError(w, http.StatusConflict, "当前处于方案二（端到端加密），服务端无法直接写入示例数据，请先切回方案一后再重置")
		return
	}
	if err := s.store.ReplaceFullBundle(r.Context(), uid, db.BuildStarterSeedBundle()); err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	fresh, err := s.store.GetFullBundle(r.Context(), uid)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, fresh)
}

func (s *Server) handleSyncPull(w http.ResponseWriter, r *http.Request) {
	uid, _, err := s.resolveUser(r)
	if err != nil {
		writeError(w, http.StatusUnauthorized, err.Error())
		return
	}
	since, _ := strconv.ParseInt(r.URL.Query().Get("since"), 10, 64)
	delta, err := s.store.PullDelta(r.Context(), uid, since)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "拉取增量同步数据失败: "+err.Error())
		return
	}
	writeJSON(w, http.StatusOK, delta)
}

func (s *Server) handleSyncPush(w http.ResponseWriter, r *http.Request) {
	uid, err := s.requireWriteUserID(r)
	if err != nil {
		writeError(w, http.StatusUnauthorized, err.Error())
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 16<<20)
	var req models.SyncPushRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "解析增量同步载荷失败: "+err.Error())
		return
	}
	committedAt, err := s.store.PushDelta(r.Context(), uid, req)
	if err != nil {
		if strings.Contains(err.Error(), "只读") {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		if strings.Contains(err.Error(), "加密") {
			writeError(w, http.StatusConflict, err.Error())
			return
		}
		writeError(w, http.StatusInternalServerError, "增量同步落库失败: "+err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":         true,
		"serverTime": committedAt,
	})
}

func (s *Server) handleCreateSyncCode(w http.ResponseWriter, r *http.Request) {
	uid, err := s.requireWriteUserID(r)
	if err != nil {
		writeError(w, http.StatusUnauthorized, err.Error())
		return
	}
	if s.store.GetEncryptionMode(r.Context(), uid) == db.EncryptionModeE2EE {
		writeError(w, http.StatusConflict, "端到端加密模式下不支持云端同步码，请使用本地备份文件")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 32<<20)
	var body struct {
		SyncCode   string `json:"syncCode"`
		Name       string `json:"name"`
		BundleJSON string `json:"bundleJson"`
		ItemCount  int64  `json:"itemCount"`
		SizeBytes  int64  `json:"sizeBytes"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.SyncCode == "" || body.BundleJSON == "" {
		writeError(w, http.StatusBadRequest, "同步码参数不完整")
		return
	}
	if err := s.store.SaveSyncCode(r.Context(), body.SyncCode, uid, body.Name, body.BundleJSON, body.ItemCount, body.SizeBytes); err != nil {
		writeError(w, http.StatusInternalServerError, "保存云端同步码失败: "+err.Error())
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{
		"ok":       true,
		"syncCode": body.SyncCode,
	})
}

func (s *Server) handleGetSyncCode(w http.ResponseWriter, r *http.Request) {
	code := strings.TrimSpace(r.PathValue("code"))
	if code == "" {
		writeError(w, http.StatusBadRequest, "同步码为空")
		return
	}
	raw, err := s.store.GetSyncCodeBundle(r.Context(), code)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			writeError(w, http.StatusNotFound, "未找到该云端同步码")
			return
		}
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte(raw))
}

func (s *Server) handleMediaUpload(w http.ResponseWriter, r *http.Request) {
	if _, err := s.requireWriteUserID(r); err != nil {
		writeError(w, http.StatusUnauthorized, err.Error())
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 12<<20)

	var imgBytes []byte
	ext := ".png"

	ct := r.Header.Get("Content-Type")
	if strings.HasPrefix(ct, "multipart/form-data") {
		file, hdr, err := r.FormFile("file")
		if err != nil {
			writeError(w, http.StatusBadRequest, "读取上传图片失败")
			return
		}
		defer file.Close()
		imgBytes, err = io.ReadAll(file)
		if err != nil {
			writeError(w, http.StatusBadRequest, "读取文件内容失败")
			return
		}
		e := strings.ToLower(filepath.Ext(hdr.Filename))
		if e == ".jpg" || e == ".jpeg" || e == ".png" || e == ".webp" || e == ".gif" {
			ext = e
		}
	} else {
		var body struct {
			DataURL string `json:"dataUrl"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil || !strings.HasPrefix(body.DataURL, "data:image/") {
			writeError(w, http.StatusBadRequest, "请上传有效的图片文件或 data:image Base64")
			return
		}
		comma := strings.Index(body.DataURL, ",")
		if comma < 0 {
			writeError(w, http.StatusBadRequest, "Base64 格式无效")
			return
		}
		meta := body.DataURL[:comma]
		if strings.Contains(meta, "image/jpeg") {
			ext = ".jpg"
		} else if strings.Contains(meta, "image/webp") {
			ext = ".webp"
		}
		decoded, err := base64.StdEncoding.DecodeString(body.DataURL[comma+1:])
		if err != nil {
			writeError(w, http.StatusBadRequest, "解码 Base64 失败")
			return
		}
		imgBytes = decoded
	}

	if len(imgBytes) == 0 {
		writeError(w, http.StatusBadRequest, "图片内容为空")
		return
	}

	sum := sha256.Sum256(imgBytes)
	hashHex := hex.EncodeToString(sum[:])[:24]
	fileName := hashHex + ext
	destPath := filepath.Join(s.cfg.DataDir, "uploads", fileName)
	if _, err := os.Stat(destPath); os.IsNotExist(err) {
		if err := os.WriteFile(destPath, imgBytes, 0o644); err != nil {
			writeError(w, http.StatusInternalServerError, "写入媒体存储失败")
			return
		}
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"url":  "./uploads/" + fileName,
		"path": "/uploads/" + fileName,
		"hash": hashHex,
		"size": len(imgBytes),
	})
}

func (s *Server) handleServeUpload(w http.ResponseWriter, r *http.Request) {
	fname := filepath.Base(r.PathValue("filename"))
	if fname == "" || fname == "." || fname == ".." {
		http.NotFound(w, r)
		return
	}
	full := filepath.Join(s.cfg.DataDir, "uploads", fname)
	if _, err := os.Stat(full); err != nil {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	http.ServeFile(w, r, full)
}

func nextMonthlyDueISO(ref time.Time, dueDay int) string {
	if dueDay < 1 {
		dueDay = 1
	}
	if dueDay > 31 {
		dueDay = 31
	}
	clampDate := func(y int, m time.Month, d int) time.Time {
		lastDay := time.Date(y, m+1, 0, 0, 0, 0, 0, time.UTC).Day()
		if d > lastDay {
			d = lastDay
		}
		return time.Date(y, m, d, 0, 0, 0, 0, time.UTC)
	}
	y, m, _ := ref.Date()
	cand := clampDate(y, m, dueDay)
	todayUTC := time.Date(y, m, ref.Day(), 0, 0, 0, 0, time.UTC)
	if cand.Before(todayUTC) {
		cand = clampDate(y, m+1, dueDay)
	}
	return cand.Format("2006-01-02")
}

func (s *Server) handleDueReminders(w http.ResponseWriter, r *http.Request) {
	uid, _, err := s.resolveUser(r)
	if err != nil {
		writeError(w, http.StatusUnauthorized, err.Error())
		return
	}
	bundle, err := s.store.GetFullBundle(r.Context(), uid)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}

	now := time.Now()
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
	type DueAlert struct {
		RuleID     int64  `json:"ruleId"`
		SourceType string `json:"sourceType"`
		EventType  string `json:"eventType"`
		Title      string `json:"title"`
		TargetDate string `json:"targetDate"`
		DaysLeft   int    `json:"daysLeft"`
	}
	var alerts []DueAlert

	for _, rule := range bundle.Reminders {
		if !rule.Enabled {
			continue
		}
		var title, targetISO string
		if rule.SourceType == "goods" {
			for _, g := range bundle.Goods {
				if g.ID == rule.SourceID && g.DeleteDate == nil && g.WarrantyDate != nil {
					title = g.Name
					targetISO = *g.WarrantyDate
					break
				}
			}
		} else if rule.SourceType == "wealth" {
			for _, wa := range bundle.WealthAccounts {
				if wa.ID == rule.SourceID && wa.DeleteDate == nil && wa.Status == "active" {
					title = wa.Name
					if wa.Kind == "investment" && wa.MaturityDate != nil && *wa.MaturityDate != "" {
						targetISO = *wa.MaturityDate
					} else if (wa.Kind == "credit" || wa.Kind == "loan") && wa.DueDay != nil && *wa.DueDay >= 1 {
						if (wa.Kind == "credit" && wa.UsedBalance > 0) || (wa.Kind == "loan" && wa.RemainingPrincipal > 0) {
							targetISO = nextMonthlyDueISO(today, int(*wa.DueDay))
						}
					}
					break
				}
			}
		} else {
			for _, sub := range bundle.Subscriptions {
				if sub.ID == rule.SourceID && sub.DeleteDate == nil && sub.Status == "active" {
					title = sub.Name
					if rule.EventType == "trial_end" && sub.TrialEndDate != nil {
						targetISO = *sub.TrialEndDate
					} else if sub.NextBillingDate != nil {
						targetISO = *sub.NextBillingDate
					}
					break
				}
			}
		}
		if targetISO == "" {
			continue
		}
		tDate, err := time.Parse("2006-01-02", targetISO)
		if err != nil {
			continue
		}
		daysLeft := int(tDate.Sub(today).Hours() / 24)
		if daysLeft >= 0 && int64(daysLeft) <= rule.DaysBefore {
			alerts = append(alerts, DueAlert{
				RuleID:     rule.ID,
				SourceType: rule.SourceType,
				EventType:  rule.EventType,
				Title:      title,
				TargetDate: targetISO,
				DaysLeft:   daysLeft,
			})
		}
	}

	if alerts == nil {
		alerts = []DueAlert{}
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"dueCount": len(alerts),
		"items":    alerts,
	})
}

func (s *Server) handleSPA(w http.ResponseWriter, r *http.Request) {
	if s.cfg.StaticFS == nil {
		writeJSON(w, http.StatusOK, map[string]string{"message": "Ai 记 (Aiji) API Server Running"})
		return
	}
	cleanPath := strings.TrimPrefix(filepath.Clean(r.URL.Path), "/")
	if cleanPath == "" || cleanPath == "." {
		cleanPath = "index.html"
	}

	if f, err := s.cfg.StaticFS.Open(cleanPath); err == nil {
		st, statErr := f.Stat()
		_ = f.Close()
		if statErr == nil && !st.IsDir() {
			if strings.HasPrefix(cleanPath, "assets/") || strings.HasPrefix(cleanPath, "icons/") {
				w.Header().Set("Cache-Control", "public, max-age=604800")
			}
			http.FileServer(http.FS(s.cfg.StaticFS)).ServeHTTP(w, r)
			return
		}
	}

	// SPA History API fallback -> index.html
	indexBytes, err := fs.ReadFile(s.cfg.StaticFS, "index.html")
	if err != nil {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(indexBytes)
}
