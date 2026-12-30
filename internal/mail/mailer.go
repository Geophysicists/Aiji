package mail

import (
	"crypto/rand"
	"crypto/tls"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"net"
	"net/mail"
	"net/smtp"
	"strings"
	"time"
)

type SMTPConfig struct {
	Host     string
	Port     int
	User     string
	Pass     string
	From     string
	FromName string
	ReplyTo  string
	SSLMode  string // "ssl" (465/2465 implicit TLS), "starttls" (587/2587), "none" (25)
}

func (c SMTPConfig) EffectiveFrom() string {
	if f := strings.TrimSpace(c.From); f != "" {
		return f
	}
	if u := strings.TrimSpace(c.User); strings.Contains(u, "@") {
		return u
	}
	return ""
}

func (c SMTPConfig) ValidateConfig() error {
	host := strings.TrimSpace(c.Host)
	if host == "" {
		return errors.New("请填写 SMTP 服务器地址")
	}
	if c.Port <= 0 || c.Port > 65535 {
		return errors.New("请填写有效的 SMTP 端口号 (1~65535)")
	}
	user := strings.TrimSpace(c.User)
	pass := strings.TrimSpace(c.Pass)
	mode := strings.ToLower(strings.TrimSpace(c.SSLMode))
	if user == "" && mode != "none" {
		return errors.New("请填写 SMTP 登录账号（如邮箱地址，或 Resend 固定账号 resend）")
	}
	if user != "" && pass == "" {
		return errors.New("请填写 SMTP 授权码 / 密码（如 Resend API Key）")
	}
	effFrom := c.EffectiveFrom()
	if effFrom == "" {
		if user != "" && !strings.Contains(user, "@") {
			return fmt.Errorf("当前 SMTP 登录账号「%s」不是邮箱地址，必须填写「发件人显示邮箱」（如 noreply@你的域名）", user)
		}
		return errors.New("请填写发件人显示邮箱")
	}
	if _, err := ValidateEmail(effFrom); err != nil {
		return fmt.Errorf("发件人显示邮箱格式不正确: %w", err)
	}
	if rt := strings.TrimSpace(c.ReplyTo); rt != "" {
		if _, err := ValidateEmail(rt); err != nil {
			return fmt.Errorf("回复接收邮箱 (Reply-To) 格式不正确: %w", err)
		}
	}
	return nil
}

func (c SMTPConfig) IsConfigured() bool {
	return c.ValidateConfig() == nil
}

func ValidateEmail(raw string) (string, error) {
	cleaned := strings.ToLower(strings.TrimSpace(raw))
	if cleaned == "" || len(cleaned) > 128 {
		return "", errors.New("请输入有效的邮箱地址")
	}
	addr, err := mail.ParseAddress(cleaned)
	if err != nil || strings.ToLower(addr.Address) != cleaned || !strings.Contains(cleaned, "@") {
		return "", errors.New("邮箱格式不正确")
	}
	parts := strings.Split(cleaned, "@")
	if len(parts) != 2 || !strings.Contains(parts[1], ".") {
		return "", errors.New("邮箱域名格式不正确")
	}
	return cleaned, nil
}

// loginAuth implements AUTH LOGIN for enterprise/custom SMTP servers that do not advertise AUTH PLAIN.
type loginAuth struct {
	username, password string
}

func newLoginAuth(username, password string) smtp.Auth {
	return &loginAuth{username: username, password: password}
}

func (a *loginAuth) Start(_ *smtp.ServerInfo) (string, []byte, error) {
	return "LOGIN", []byte{}, nil
}

func (a *loginAuth) Next(fromServer []byte, more bool) ([]byte, error) {
	if !more {
		return nil, nil
	}
	prompt := strings.ToLower(strings.TrimSpace(string(fromServer)))
	switch {
	case strings.Contains(prompt, "user"):
		return []byte(a.username), nil
	case strings.Contains(prompt, "pass"):
		return []byte(a.password), nil
	default:
		return nil, fmt.Errorf("未知的 SMTP LOGIN 认证质询: %s", string(fromServer))
	}
}

func SendVerificationCode(cfg SMTPConfig, siteTitle, toEmail, code, purpose string) error {
	if siteTitle == "" {
		siteTitle = "Ai 记"
	}
	var actionLabel string
	switch purpose {
	case "register":
		actionLabel = "注册新账号"
	case "reset_password":
		actionLabel = "找回并重置登录密码"
	case "bind_email":
		actionLabel = "绑定安全邮箱"
	default:
		actionLabel = "安全身份验证"
	}

	subject := fmt.Sprintf("【%s】%s验证码：%s", siteTitle, actionLabel, code)
	textBody := fmt.Sprintf(
		"%s · 安全验证\n\n你好，你正在进行「%s」操作。\n你的 6 位数字验证码为：%s\n\n验证码有效期为 10 分钟，请勿泄露给他人。如非本人操作，请忽略本邮件。",
		siteTitle, actionLabel, code,
	)
	htmlBody := fmt.Sprintf(`<!DOCTYPE html>
<html lang="zh-CN">
<body style="margin:0;padding:24px;background:#f6f5f2;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'PingFang SC','Microsoft YaHei',sans-serif;color:#1f2328;">
  <div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:14px;padding:28px 26px;border:1px solid #e6e4df;">
    <div style="font-size:18px;font-weight:700;margin-bottom:6px;">%s · 安全验证</div>
    <div style="font-size:13px;color:#666d76;margin-bottom:20px;">心中有数，岁月有记</div>
    <p style="font-size:14px;line-height:1.6;margin:0 0 16px;">你好，你正在进行 <strong>%s</strong> 操作，请在页面输入以下 6 位数字验证码：</p>
    <div style="background:#f4f3ef;border-radius:10px;padding:16px;text-align:center;font-size:28px;font-weight:800;letter-spacing:6px;color:#1f2328;margin-bottom:18px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">%s</div>
    <p style="font-size:12.5px;color:#666d76;line-height:1.6;margin:0;">验证码有效期为 <strong>10 分钟</strong>，请勿泄露给他人。如非本人操作，请忽略本邮件。</p>
  </div>
</body>
</html>`, siteTitle, actionLabel, code)

	return SendMailMessage(cfg, siteTitle, toEmail, subject, textBody, htmlBody)
}

func SendTestMail(cfg SMTPConfig, siteTitle, toEmail string) error {
	if siteTitle == "" {
		siteTitle = "Ai 记"
	}
	nowStr := time.Now().Format("2006-01-02 15:04:05")
	fromAddr := cfg.EffectiveFrom()
	subject := fmt.Sprintf("【%s】自定义 SMTP 邮件服务配置测试成功", siteTitle)
	textBody := fmt.Sprintf(
		"%s · 邮件通道连通测试成功\n\n恭喜！你的自托管工作台 SMTP 发信服务（%s -> %s）已正常连通，现已支持新用户注册邮箱验证码校验与密码找回功能。\n发送时间：%s",
		siteTitle, cfg.Host, fromAddr, nowStr,
	)
	htmlBody := fmt.Sprintf(`<!DOCTYPE html>
<html lang="zh-CN">
<body style="margin:0;padding:24px;background:#f6f5f2;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'PingFang SC',sans-serif;color:#1f2328;">
  <div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:14px;padding:26px;border:1px solid #e6e4df;">
    <h3 style="margin:0 0 12px;font-size:17px;">%s · 邮件通道连通测试成功</h3>
    <p style="font-size:14px;line-height:1.6;color:#444a52;margin:0 0 12px;">恭喜！你的自托管工作台自定义 SMTP 发信服务已正常连通，现已支持新用户注册邮箱验证码校验与密码找回功能。</p>
    <div style="background:#f6f5f2;border-radius:8px;padding:10px 12px;font-size:12.5px;color:#555c66;line-height:1.6;">
      <div><strong>发信服务器：</strong>%s:%d (%s)</div>
      <div><strong>发件人地址：</strong>%s</div>
      <div><strong>发送时间：</strong>%s</div>
    </div>
  </div>
</body>
</html>`, siteTitle, strings.TrimSpace(cfg.Host), cfg.Port, strings.ToUpper(strings.TrimSpace(cfg.SSLMode)), fromAddr, nowStr)

	return SendMailMessage(cfg, siteTitle, toEmail, subject, textBody, htmlBody)
}

func SendE2EERecoveryKeyMail(cfg SMTPConfig, siteTitle, toEmail, username, recoveryKey string) error {
	if siteTitle == "" {
		siteTitle = "Ai 记"
	}
	nowStr := time.Now().Format("2006-01-02 15:04:05")
	subject := fmt.Sprintf("【%s】重要请妥善保存：端到端加密应急恢复密钥（仅发送一次）", siteTitle)
	textBody := fmt.Sprintf(
		"%s · 端到端加密（方案二）应急恢复密钥备份\n\n"+
			"账号：%s\n生成时间：%s\n\n"+
			"你已开启端到端零知识加密（方案二）。你的独立加密主密码从未上传至服务器，一旦遗忘，服务器管理员也无法为你解密或找回。\n\n"+
			"以下是系统为你首次生成的唯一「应急恢复密钥」（服务器不会保存此密钥，仅通过本邮件投递一次）：\n\n"+
			"%s\n\n"+
			"【安全须知】\n"+
			"1. 当你遗忘独立加密主密码时，可凭本「应急恢复密钥」无损重设新的独立加密主密码，数据不会丢失。\n"+
			"2. 未来你修改独立加密主密码时，本应急恢复密钥依然长期有效，无需重新生成。\n"+
			"3. 任何同时拥有你账号登录权限与本恢复密钥的人均可解密你的数据，请将本密钥妥善离线保存，并在备份后按需清理邮件。",
		siteTitle, username, nowStr, recoveryKey,
	)
	htmlBody := fmt.Sprintf(`<!DOCTYPE html>
<html lang="zh-CN">
<body style="margin:0;padding:24px;background:#f6f5f2;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'PingFang SC','Microsoft YaHei',sans-serif;color:#1f2328;">
  <div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:14px;padding:28px 26px;border:1px solid #e6e4df;">
    <div style="display:inline-block;background:#fef2f2;color:#b91c1c;border:1px solid #fecaca;border-radius:999px;padding:3px 10px;font-size:12px;font-weight:700;margin-bottom:10px;">零知识端到端加密 · 仅此一份恢复凭证</div>
    <div style="font-size:18px;font-weight:700;margin-bottom:6px;">%s · 应急恢复密钥备份</div>
    <div style="font-size:12.5px;color:#666d76;margin-bottom:18px;">账号：%s &nbsp;|&nbsp; 开启时间：%s</div>
    <p style="font-size:13.5px;line-height:1.65;margin:0 0 14px;color:#333942;">你已为当前账号开启<strong>方案二（端到端零知识加密）</strong>。你的独立加密主密码与本恢复密钥均不会保存在服务器数据库中。当你遗忘独立加密主密码时，这是唯一能够无损恢复并重设加密主密码的凭证：</p>
    <div style="background:#18181b;border-radius:10px;padding:16px 14px;text-align:center;font-size:15px;font-weight:700;letter-spacing:1.2px;color:#fef08a;margin-bottom:18px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;word-break:break-all;">%s</div>
    <div style="background:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:12px 14px;font-size:12.5px;color:#92400e;line-height:1.65;">
      <div><strong>1. 长期有效：</strong>后续修改独立加密主密码时，本应急恢复密钥保持不变、持续有效。</div>
      <div><strong>2. 零知识不可逆：</strong>若同时遗忘「独立加密主密码」与本「应急恢复密钥」，任何人均无法恢复加密数据。</div>
      <div><strong>3. 妥善保管：</strong>持有账号登录权限 + 本恢复密钥即可解密数据，建议抄写或存入密码管理器。</div>
    </div>
  </div>
</body>
</html>`, siteTitle, username, nowStr, recoveryKey)

	return SendMailMessage(cfg, siteTitle, toEmail, subject, textBody, htmlBody)
}

func SendE2EEPasswordChangedMail(cfg SMTPConfig, siteTitle, toEmail, username string, viaRecovery bool) error {
	if siteTitle == "" {
		siteTitle = "Ai 记"
	}
	nowStr := time.Now().Format("2006-01-02 15:04:05")
	methodLabel := "通过验证原独立加密主密码修改"
	if viaRecovery {
		methodLabel = "通过应急恢复密钥重置"
	}
	subject := fmt.Sprintf("【%s】安全提醒：你的端到端独立加密主密码已更新", siteTitle)
	textBody := fmt.Sprintf(
		"%s · 安全提醒\n\n账号：%s\n操作时间：%s\n变更方式：%s\n\n"+
			"你的端到端加密（方案二）「独立加密主密码」已完成更新。请务必牢记新设置的独立加密主密码（服务器不保存该密码），你首次开启时收到的「应急恢复密钥」依然有效。\n如非本人操作，请立即检查账号登录安全。",
		siteTitle, username, nowStr, methodLabel,
	)
	htmlBody := fmt.Sprintf(`<!DOCTYPE html>
<html lang="zh-CN">
<body style="margin:0;padding:24px;background:#f6f5f2;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'PingFang SC',sans-serif;color:#1f2328;">
  <div style="max-width:500px;margin:0 auto;background:#ffffff;border-radius:14px;padding:26px;border:1px solid #e6e4df;">
    <h3 style="margin:0 0 10px;font-size:17px;">%s · 独立加密主密码已更新</h3>
    <p style="font-size:13.5px;line-height:1.65;color:#444a52;margin:0 0 14px;">你的账号端到端加密「独立加密主密码」已变更，服务器未存储新密码明文，请务必妥善保存新密码。首次开启方案二时生成的<strong>应急恢复密钥</strong>保持不变、依然有效。</p>
    <div style="background:#f6f5f2;border-radius:8px;padding:10px 12px;font-size:12.5px;color:#555c66;line-height:1.65;">
      <div><strong>账号：</strong>%s</div>
      <div><strong>变更方式：</strong>%s</div>
      <div><strong>变更时间：</strong>%s</div>
    </div>
  </div>
</body>
</html>`, siteTitle, username, methodLabel, nowStr)

	return SendMailMessage(cfg, siteTitle, toEmail, subject, textBody, htmlBody)
}

func wrapBase64Lines(raw []byte) string {
	encoded := base64.StdEncoding.EncodeToString(raw)
	var b strings.Builder
	for i := 0; i < len(encoded); i += 76 {
		end := i + 76
		if end > len(encoded) {
			end = len(encoded)
		}
		b.WriteString(encoded[i:end])
		b.WriteString("\r\n")
	}
	return b.String()
}

func generateMessageID(fromAddr string) string {
	domain := "localhost"
	if idx := strings.LastIndex(fromAddr, "@"); idx != -1 && idx+1 < len(fromAddr) {
		domain = fromAddr[idx+1:]
	}
	randBytes := make([]byte, 8)
	_, _ = rand.Read(randBytes)
	return fmt.Sprintf("<%d.%s@%s>", time.Now().UnixNano(), hex.EncodeToString(randBytes), domain)
}

func SendHTMLMail(cfg SMTPConfig, senderName, toEmail, subject, htmlBody string) error {
	return SendMailMessage(cfg, senderName, toEmail, subject, "", htmlBody)
}

func SendMailMessage(cfg SMTPConfig, fallbackSenderName, toEmail, subject, textBody, htmlBody string) error {
	if err := cfg.ValidateConfig(); err != nil {
		return err
	}
	fromAddr, err := ValidateEmail(cfg.EffectiveFrom())
	if err != nil {
		return fmt.Errorf("发件人显示邮箱地址无效: %w", err)
	}
	cleanTo, err := ValidateEmail(toEmail)
	if err != nil {
		return err
	}

	displayName := strings.TrimSpace(cfg.FromName)
	if displayName == "" {
		displayName = strings.TrimSpace(fallbackSenderName)
	}
	if displayName == "" {
		displayName = "Ai 记"
	}

	fromHeader := (&mail.Address{Name: displayName, Address: fromAddr}).String()
	encodedSubject := "=?UTF-8?B?" + base64.StdEncoding.EncodeToString([]byte(subject)) + "?="

	randBoundaryBytes := make([]byte, 12)
	_, _ = rand.Read(randBoundaryBytes)
	boundary := "AijiMimeBoundary_" + hex.EncodeToString(randBoundaryBytes)

	headers := []string{
		fmt.Sprintf("From: %s", fromHeader),
		fmt.Sprintf("To: %s", cleanTo),
	}
	if rt := strings.TrimSpace(cfg.ReplyTo); rt != "" {
		if validRT, rtErr := ValidateEmail(rt); rtErr == nil {
			headers = append(headers, fmt.Sprintf("Reply-To: %s", validRT))
		}
	}
	headers = append(
		headers,
		fmt.Sprintf("Subject: %s", encodedSubject),
		fmt.Sprintf("Date: %s", time.Now().Format(time.RFC1123Z)),
		fmt.Sprintf("Message-ID: %s", generateMessageID(fromAddr)),
		"MIME-Version: 1.0",
	)

	var bodyBuilder strings.Builder
	if strings.TrimSpace(textBody) != "" {
		headers = append(headers, fmt.Sprintf(`Content-Type: multipart/alternative; boundary="%s"`, boundary))
		bodyBuilder.WriteString(fmt.Sprintf("--%s\r\n", boundary))
		bodyBuilder.WriteString("Content-Type: text/plain; charset=UTF-8\r\n")
		bodyBuilder.WriteString("Content-Transfer-Encoding: base64\r\n\r\n")
		bodyBuilder.WriteString(wrapBase64Lines([]byte(textBody)))
		bodyBuilder.WriteString(fmt.Sprintf("\r\n--%s\r\n", boundary))
		bodyBuilder.WriteString("Content-Type: text/html; charset=UTF-8\r\n")
		bodyBuilder.WriteString("Content-Transfer-Encoding: base64\r\n\r\n")
		bodyBuilder.WriteString(wrapBase64Lines([]byte(htmlBody)))
		bodyBuilder.WriteString(fmt.Sprintf("\r\n--%s--\r\n", boundary))
	} else {
		headers = append(
			headers,
			"Content-Type: text/html; charset=UTF-8",
			"Content-Transfer-Encoding: base64",
		)
		bodyBuilder.WriteString(wrapBase64Lines([]byte(htmlBody)))
	}

	msg := []byte(strings.Join(headers, "\r\n") + "\r\n\r\n" + bodyBuilder.String())

	host := strings.TrimSpace(cfg.Host)
	addr := net.JoinHostPort(host, fmt.Sprintf("%d", cfg.Port))
	mode := strings.ToLower(strings.TrimSpace(cfg.SSLMode))
	if mode == "" {
		if cfg.Port == 465 || cfg.Port == 2465 {
			mode = "ssl"
		} else {
			mode = "starttls"
		}
	}

	dialer := &net.Dialer{Timeout: 15 * time.Second}
	tlsCfg := &tls.Config{ServerName: host}

	authenticateClient := func(client *smtp.Client) error {
		user := strings.TrimSpace(cfg.User)
		pass := strings.TrimSpace(cfg.Pass)
		if user == "" && pass == "" {
			return nil
		}
		ok, mechs := client.Extension("AUTH")
		upperMechs := strings.ToUpper(mechs)
		var authImpl smtp.Auth
		if ok && strings.Contains(upperMechs, "LOGIN") && !strings.Contains(upperMechs, "PLAIN") {
			authImpl = newLoginAuth(user, pass)
		} else {
			authImpl = smtp.PlainAuth("", user, pass, host)
		}
		if err := client.Auth(authImpl); err != nil {
			return fmt.Errorf("SMTP 认证未通过，请检查登录账号（如 resend）或授权码/API Key: %w", err)
		}
		return nil
	}

	deliver := func(client *smtp.Client) error {
		if err := authenticateClient(client); err != nil {
			return err
		}
		if err := client.Mail(fromAddr); err != nil {
			return fmt.Errorf("发件人地址 (%s) 被服务器拒绝，请确认该域名邮箱已在服务商处验证通过: %w", fromAddr, err)
		}
		if err := client.Rcpt(cleanTo); err != nil {
			return fmt.Errorf("收件人地址 (%s) 被服务器拒绝: %w", cleanTo, err)
		}
		wc, err := client.Data()
		if err != nil {
			return fmt.Errorf("SMTP DATA 阶段失败: %w", err)
		}
		if _, err := wc.Write(msg); err != nil {
			_ = wc.Close()
			return fmt.Errorf("写入邮件正文失败: %w", err)
		}
		if err := wc.Close(); err != nil {
			return fmt.Errorf("邮件投递被服务器拒绝: %w", err)
		}
		// Message accepted (250 OK). Ignore benign TLS close_notify / EOF errors on QUIT.
		_ = client.Quit()
		return nil
	}

	if mode == "ssl" {
		conn, err := tls.DialWithDialer(dialer, "tcp", addr, tlsCfg)
		if err != nil {
			return fmt.Errorf("连接 SMTP SSL/TLS 服务器 (%s) 失败: %w", addr, err)
		}
		_ = conn.SetDeadline(time.Now().Add(25 * time.Second))
		client, err := smtp.NewClient(conn, host)
		if err != nil {
			_ = conn.Close()
			return fmt.Errorf("初始化 SMTP 客户端失败: %w", err)
		}
		defer client.Close()
		return deliver(client)
	}

	conn, err := dialer.Dial("tcp", addr)
	if err != nil {
		return fmt.Errorf("连接 SMTP 服务器 (%s) 失败: %w", addr, err)
	}
	_ = conn.SetDeadline(time.Now().Add(25 * time.Second))
	client, err := smtp.NewClient(conn, host)
	if err != nil {
		_ = conn.Close()
		return fmt.Errorf("初始化 SMTP 客户端失败: %w", err)
	}
	defer client.Close()

	if mode == "starttls" {
		if ok, _ := client.Extension("STARTTLS"); !ok {
			return fmt.Errorf("服务器 (%s) 未开启 STARTTLS 支持，若使用 465 端口请切换为 SSL / TLS 加密模式", addr)
		}
		if err := client.StartTLS(tlsCfg); err != nil {
			return fmt.Errorf("升级 STARTTLS 加密连接失败: %w", err)
		}
	}
	return deliver(client)
}
