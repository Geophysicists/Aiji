package mail

import (
	"crypto/tls"
	"encoding/base64"
	"errors"
	"fmt"
	"net"
	"net/mail"
	"net/smtp"
	"strings"
	"time"
)

type SMTPConfig struct {
	Host    string
	Port    int
	User    string
	Pass    string
	From    string
	SSLMode string // "ssl" (465 implicit TLS), "starttls" (587), "none" (25)
}

func (c SMTPConfig) IsConfigured() bool {
	return strings.TrimSpace(c.Host) != "" && c.Port > 0 && strings.TrimSpace(c.User) != "" && strings.TrimSpace(c.Pass) != ""
}

func ValidateEmail(raw string) (string, error) {
	cleaned := strings.ToLower(strings.TrimSpace(raw))
	if cleaned == "" || len(cleaned) > 128 {
		return "", errors.New("请输入有效的邮箱地址")
	}
	addr, err := mail.ParseAddress(cleaned)
	if err != nil || addr.Address != cleaned || !strings.Contains(cleaned, "@") {
		return "", errors.New("邮箱格式不正确")
	}
	parts := strings.Split(cleaned, "@")
	if len(parts) != 2 || !strings.Contains(parts[1], ".") {
		return "", errors.New("邮箱域名格式不正确")
	}
	return cleaned, nil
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

	return SendHTMLMail(cfg, siteTitle, toEmail, subject, htmlBody)
}

func SendTestMail(cfg SMTPConfig, siteTitle, toEmail string) error {
	if siteTitle == "" {
		siteTitle = "Ai 记"
	}
	subject := fmt.Sprintf("【%s】SMTP 邮件服务配置测试成功", siteTitle)
	htmlBody := fmt.Sprintf(`<!DOCTYPE html>
<html lang="zh-CN">
<body style="margin:0;padding:24px;background:#f6f5f2;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'PingFang SC',sans-serif;color:#1f2328;">
  <div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:14px;padding:26px;border:1px solid #e6e4df;">
    <h3 style="margin:0 0 12px;font-size:17px;">%s · 邮件通道连通测试成功</h3>
    <p style="font-size:14px;line-height:1.6;color:#444a52;margin:0;">恭喜！你的自托管工作台 SMTP 发信服务已正常连通，现已支持新用户注册邮箱验证码校验与密码找回功能。</p>
    <p style="font-size:12px;color:#888e96;margin:16px 0 0;">发送时间：%s</p>
  </div>
</body>
</html>`, siteTitle, time.Now().Format("2006-01-02 15:04:05"))

	return SendHTMLMail(cfg, siteTitle, toEmail, subject, htmlBody)
}

func SendHTMLMail(cfg SMTPConfig, senderName, toEmail, subject, htmlBody string) error {
	if !cfg.IsConfigured() {
		return errors.New("SMTP 发信服务尚未配置完成")
	}
	fromAddr := strings.TrimSpace(cfg.From)
	if fromAddr == "" {
		fromAddr = strings.TrimSpace(cfg.User)
	}
	if _, err := ValidateEmail(fromAddr); err != nil {
		return fmt.Errorf("发件人邮箱地址无效: %w", err)
	}
	if _, err := ValidateEmail(toEmail); err != nil {
		return err
	}

	encodedSender := "=?UTF-8?B?" + base64.StdEncoding.EncodeToString([]byte(senderName)) + "?="
	encodedSubject := "=?UTF-8?B?" + base64.StdEncoding.EncodeToString([]byte(subject)) + "?="
	encodedBody := base64.StdEncoding.EncodeToString([]byte(htmlBody))

	// Wrap base64 body at 76 chars per RFC 2045
	var wrappedBody strings.Builder
	for i := 0; i < len(encodedBody); i += 76 {
		end := i + 76
		if end > len(encodedBody) {
			end = len(encodedBody)
		}
		wrappedBody.WriteString(encodedBody[i:end])
		wrappedBody.WriteString("\r\n")
	}

	headers := []string{
		fmt.Sprintf("From: %s <%s>", encodedSender, fromAddr),
		fmt.Sprintf("To: <%s>", toEmail),
		fmt.Sprintf("Subject: %s", encodedSubject),
		fmt.Sprintf("Date: %s", time.Now().Format(time.RFC1123Z)),
		"MIME-Version: 1.0",
		"Content-Type: text/html; charset=UTF-8",
		"Content-Transfer-Encoding: base64",
	}
	msg := []byte(strings.Join(headers, "\r\n") + "\r\n\r\n" + wrappedBody.String())

	host := strings.TrimSpace(cfg.Host)
	addr := net.JoinHostPort(host, fmt.Sprintf("%d", cfg.Port))
	mode := strings.ToLower(strings.TrimSpace(cfg.SSLMode))
	if mode == "" {
		if cfg.Port == 465 {
			mode = "ssl"
		} else {
			mode = "starttls"
		}
	}

	dialer := &net.Dialer{Timeout: 12 * time.Second}
	tlsCfg := &tls.Config{ServerName: host}
	auth := smtp.PlainAuth("", strings.TrimSpace(cfg.User), cfg.Pass, host)

	if mode == "ssl" {
		conn, err := tls.DialWithDialer(dialer, "tcp", addr, tlsCfg)
		if err != nil {
			return fmt.Errorf("连接 SMTP SSL 服务器失败: %w", err)
		}
		_ = conn.SetDeadline(time.Now().Add(20 * time.Second))
		client, err := smtp.NewClient(conn, host)
		if err != nil {
			_ = conn.Close()
			return fmt.Errorf("初始化 SMTP 客户端失败: %w", err)
		}
		defer client.Close()

		if err := client.Auth(auth); err != nil {
			return fmt.Errorf("SMTP 认证失败，请检查账号或授权码: %w", err)
		}
		if err := client.Mail(fromAddr); err != nil {
			return err
		}
		if err := client.Rcpt(toEmail); err != nil {
			return err
		}
		wc, err := client.Data()
		if err != nil {
			return err
		}
		if _, err := wc.Write(msg); err != nil {
			_ = wc.Close()
			return err
		}
		if err := wc.Close(); err != nil {
			return err
		}
		return client.Quit()
	}

	conn, err := dialer.Dial("tcp", addr)
	if err != nil {
		return fmt.Errorf("连接 SMTP 服务器失败: %w", err)
	}
	_ = conn.SetDeadline(time.Now().Add(20 * time.Second))
	client, err := smtp.NewClient(conn, host)
	if err != nil {
		_ = conn.Close()
		return fmt.Errorf("初始化 SMTP 客户端失败: %w", err)
	}
	defer client.Close()

	if mode == "starttls" {
		if ok, _ := client.Extension("STARTTLS"); ok {
			if err := client.StartTLS(tlsCfg); err != nil {
				return fmt.Errorf("升级 STARTTLS 失败: %w", err)
			}
		}
	}
	if ok, _ := client.Extension("AUTH"); ok {
		if err := client.Auth(auth); err != nil {
			return fmt.Errorf("SMTP 认证失败，请检查账号或授权码: %w", err)
		}
	}
	if err := client.Mail(fromAddr); err != nil {
		return err
	}
	if err := client.Rcpt(toEmail); err != nil {
		return err
	}
	wc, err := client.Data()
	if err != nil {
		return err
	}
	if _, err := wc.Write(msg); err != nil {
		_ = wc.Close()
		return err
	}
	if err := wc.Close(); err != nil {
		return err
	}
	return client.Quit()
}
