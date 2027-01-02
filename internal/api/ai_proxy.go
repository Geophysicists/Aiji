package api

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"strings"
	"time"
)

type aiChatMessage struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

type aiProxyRequest struct {
	Endpoint string          `json:"endpoint"`
	ApiKey   string          `json:"apiKey"`
	Model    string          `json:"model"`
	Messages []aiChatMessage `json:"messages"`
}

func isDisallowedIP(ip net.IP) bool {
	if ip == nil {
		return true
	}
	if ip.IsLoopback() || ip.IsPrivate() || ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast() || ip.IsMulticast() || ip.IsUnspecified() {
		return true
	}
	// Block carrier-grade NAT 100.64.0.0/10 and cloud metadata 169.254.0.0/16 explicitly
	if ip4 := ip.To4(); ip4 != nil {
		if ip4[0] == 100 && (ip4[1]&0xc0) == 64 {
			return true
		}
		if ip4[0] == 169 && ip4[1] == 254 {
			return true
		}
		if ip4[0] == 0 || ip4[0] == 127 {
			return true
		}
	}
	return false
}

func validatePublicHTTPSURL(raw string) (*url.URL, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return nil, errors.New("请填写 AI 接口地址 (API Endpoint)")
	}
	u, err := url.Parse(trimmed)
	if err != nil || u.Host == "" {
		return nil, errors.New("AI 接口地址格式不正确")
	}
	if strings.ToLower(u.Scheme) != "https" {
		return nil, errors.New("服务端代理仅支持 https:// 公网大模型接口（若使用本地 http://localhost 模型将由浏览器直接连接）")
	}
	host := u.Hostname()
	if host == "" || strings.EqualFold(host, "localhost") || strings.HasSuffix(strings.ToLower(host), ".local") || strings.HasSuffix(strings.ToLower(host), ".internal") {
		return nil, errors.New("禁止填写内网或本机地址作为云端 AI 接口")
	}
	if ip := net.ParseIP(host); ip != nil && isDisallowedIP(ip) {
		return nil, errors.New("禁止访问私有或内网 IP 地址")
	}
	return u, nil
}

// handleUserAIChatProxy provides a strictly stateless CORS relay for a logged-in user's own OpenAI-compatible API.
// Neither the user's API key nor the prompt/response is logged or persisted on the server.
func (s *Server) handleUserAIChatProxy(w http.ResponseWriter, r *http.Request) {
	if _, err := s.requireWriteUserID(r); err != nil {
		writeError(w, http.StatusUnauthorized, err.Error())
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, 2<<20)
	var req aiProxyRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "解析 AI 请求参数失败")
		return
	}

	targetURL, err := validatePublicHTTPSURL(req.Endpoint)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	apiKey := strings.TrimSpace(req.ApiKey)
	if apiKey == "" {
		writeError(w, http.StatusBadRequest, "请填写你自己的 AI API Key")
	}
	if apiKey == "" {
		return
	}
	modelName := strings.TrimSpace(req.Model)
	if modelName == "" {
		modelName = "gpt-4o-mini"
	}
	if len(req.Messages) == 0 || len(req.Messages) > 30 {
		writeError(w, http.StatusBadRequest, "对话消息数量无效")
		return
	}

	upstreamPayload, err := json.Marshal(map[string]any{
		"model":    modelName,
		"messages": req.Messages,
		"stream":   false,
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "序列化请求失败")
		return
	}

	// Custom dialer that re-verifies resolved DNS IPs at connection time to prevent DNS-rebinding SSRF.
	safeDialer := &net.Dialer{Timeout: 12 * time.Second}
	transport := &http.Transport{
		Proxy: nil,
		DialContext: func(ctx context.Context, network, addr string) (net.Conn, error) {
			host, port, splitErr := net.SplitHostPort(addr)
			if splitErr != nil {
				return nil, splitErr
			}
			ips, lookupErr := net.DefaultResolver.LookupIPAddr(ctx, host)
			if lookupErr != nil || len(ips) == 0 {
				return nil, fmt.Errorf("无法解析 AI 接口域名 (%s)", host)
			}
			for _, ipAddr := range ips {
				if isDisallowedIP(ipAddr.IP) {
					return nil, errors.New("安全拦截：目标域名解析到了私有或内网地址")
				}
			}
			return safeDialer.DialContext(ctx, network, net.JoinHostPort(ips[0].IP.String(), port))
		},
		TLSHandshakeTimeout:   12 * time.Second,
		ResponseHeaderTimeout: 55 * time.Second,
	}
	defer transport.CloseIdleConnections()

	client := &http.Client{
		Transport: transport,
		Timeout:   60 * time.Second,
		CheckRedirect: func(redirectReq *http.Request, via []*http.Request) error {
			if len(via) >= 2 {
				return errors.New("重定向次数过多")
			}
			if _, vErr := validatePublicHTTPSURL(redirectReq.URL.String()); vErr != nil {
				return vErr
			}
			return nil
		},
	}

	upReq, err := http.NewRequestWithContext(r.Context(), http.MethodPost, targetURL.String(), bytes.NewReader(upstreamPayload))
	if err != nil {
		writeError(w, http.StatusBadRequest, "构造上游请求失败")
		return
	}
	upReq.Header.Set("Content-Type", "application/json")
	upReq.Header.Set("Accept", "application/json")
	upReq.Header.Set("Authorization", "Bearer "+apiKey)

	resp, err := client.Do(upReq)
	if err != nil {
		writeError(w, http.StatusBadGateway, "连接你配置的 AI 接口失败："+err.Error())
		return
	}
	defer resp.Body.Close()

	rawResp, err := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
	if err != nil {
		writeError(w, http.StatusBadGateway, "读取 AI 接口响应失败")
		return
	}

	var parsed map[string]any
	if err := json.Unmarshal(rawResp, &parsed); err != nil {
		writeError(w, http.StatusBadGateway, fmt.Sprintf("AI 接口返回了非 JSON 响应 (HTTP %d)，请确认接口地址以 /v1/chat/completions 结尾", resp.StatusCode))
		return
	}

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		errDetail := ""
		if errObj, ok := parsed["error"].(map[string]any); ok {
			if msg, ok := errObj["message"].(string); ok {
				errDetail = msg
			}
		} else if msg, ok := parsed["error"].(string); ok {
			errDetail = msg
		} else if msg, ok := parsed["message"].(string); ok {
			errDetail = msg
		}
		if errDetail == "" {
			errDetail = fmt.Sprintf("上游接口返回 HTTP %d", resp.StatusCode)
		}
		writeError(w, http.StatusBadGateway, "AI 接口调用报错："+errDetail)
		return
	}

	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(rawResp)
}
