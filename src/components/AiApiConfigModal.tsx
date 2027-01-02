import React, { useEffect, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Eye,
  EyeOff,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Wifi,
  X,
} from 'lucide-react';
import { aijiApi } from '../services/apiClient';
import { useWorkbench } from '../store/WorkbenchContext';

export interface AiProviderPreset {
  id: string;
  name: string;
  badge?: string;
  endpoint: string;
  defaultModel: string;
  hint: string;
}

export const AI_PROVIDER_PRESETS: AiProviderPreset[] = [
  {
    id: 'siliconflow',
    name: '硅基流动 SiliconFlow',
    badge: '含免费开源模型额度',
    endpoint: 'https://api.siliconflow.cn/v1/chat/completions',
    defaultModel: 'Qwen/Qwen2.5-7B-Instruct',
    hint: '注册硅基流动账号创建个人 API Key，内置多款免费 7B/9B 开源模型，也可切换 DeepSeek-V3 等大模型。',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek 官方',
    badge: '高性价比推荐',
    endpoint: 'https://api.deepseek.com/v1/chat/completions',
    defaultModel: 'deepseek-chat',
    hint: '前往 platform.deepseek.com 创建个人 API Key，中文财务与生活复盘推理能力极强。',
  },
  {
    id: 'dashscope',
    name: '阿里云百炼 (通义千问)',
    endpoint: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions',
    defaultModel: 'qwen-plus',
    hint: '使用阿里云百炼 OpenAI 兼容接口地址，新用户通常赠送免费 Token 体验额度。',
  },
  {
    id: 'openai',
    name: 'OpenAI 官方',
    endpoint: 'https://api.openai.com/v1/chat/completions',
    defaultModel: 'gpt-4o-mini',
    hint: '使用 OpenAI 官方 API Key，推荐轻量快速的 gpt-4o-mini。',
  },
  {
    id: 'moonshot',
    name: '月之暗面 Kimi',
    endpoint: 'https://api.moonshot.cn/v1/chat/completions',
    defaultModel: 'moonshot-v1-8k',
    hint: '前往 platform.moonshot.cn 获取个人 API Key。',
  },
  {
    id: 'ollama',
    name: '本地 Ollama (零费用)',
    endpoint: 'http://localhost:11434/v1/chat/completions',
    defaultModel: 'qwen2.5:7b',
    hint: '连接你自己电脑本地运行的 Ollama 服务（API Key 可随意填 ollama，需开启 OLLAMA_ORIGINS=*）。',
  },
];

/**
 * Automatically completes common base URLs (e.g. https://api.deepseek.com or .../v1)
 * to .../v1/chat/completions while preserving custom paths like /api/v3/chat/completions.
 */
export function normalizeAiEndpoint(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const u = new URL(trimmed);
    const cleanPath = u.pathname.replace(/\/+$/, '');
    if (cleanPath === '') {
      u.pathname = '/v1/chat/completions';
      return u.toString();
    }
    if (cleanPath === '/v1' || cleanPath === '/compatible-mode/v1') {
      u.pathname = `${cleanPath}/chat/completions`;
      return u.toString();
    }
    return trimmed;
  } catch {
    return trimmed;
  }
}

export async function callUserAiCompletion(params: {
  endpoint: string;
  apiKey: string;
  model: string;
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
}): Promise<string> {
  const endpoint = normalizeAiEndpoint(params.endpoint);
  const apiKey = params.apiKey.trim();
  const model = params.model.trim() || 'gpt-4o-mini';

  if (!endpoint || !apiKey) {
    throw new Error('请先填写完整的 API Endpoint 与你自己的 API Key');
  }

  const extractContent = (json: unknown): string => {
    const obj = json as {
      choices?: Array<{ message?: { content?: string } }>;
      error?: { message?: string } | string;
      message?: string;
    };
    const text = obj?.choices?.[0]?.message?.content?.trim();
    if (text) return text;
    const errMsg =
      (typeof obj?.error === 'object' ? obj?.error?.message : obj?.error) ||
      obj?.message ||
      '模型未返回有效文本内容，请核对模型名称是否正确';
    throw new Error(errMsg);
  };

  // 1. Try browser-direct fetch first (supports local localhost Ollama & keeps E2EE traffic direct to provider)
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: params.messages,
        stream: false,
      }),
    });
    const text = await resp.text();
    let parsed: unknown = {};
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      throw new Error(
        `接口返回了非 JSON 内容 (HTTP ${resp.status})，请检查 Endpoint 是否为完整的 /v1/chat/completions 地址`
      );
    }
    if (!resp.ok) {
      const obj = parsed as { error?: { message?: string } | string; message?: string };
      const detail =
        (typeof obj?.error === 'object' ? obj?.error?.message : obj?.error) ||
        obj?.message ||
        `HTTP ${resp.status}`;
      throw new Error(`AI 接口返回错误：${detail}`);
    }
    return extractContent(parsed);
  } catch (directErr) {
    // 2. If browser direct fetch failed due to CORS / network TypeError on an https:// public endpoint,
    // fall back to our stateless Go server CORS relay.
    const isNetworkOrCors = directErr instanceof TypeError;
    if (isNetworkOrCors && endpoint.toLowerCase().startsWith('https://')) {
      const proxied = await aijiApi.aiChatProxy({
        endpoint,
        apiKey,
        model,
        messages: params.messages,
      });
      return extractContent(proxied);
    }
    throw directErr instanceof Error ? directErr : new Error('调用个人 AI 接口失败');
  }
}

interface Props {
  open: boolean;
  onClose: () => void;
}

export const AiApiConfigModal: React.FC<Props> = ({ open, onClose }) => {
  const {
    settings,
    isAuthenticated,
    encryptionStatus,
    updateSettings,
    notify,
  } = useWorkbench();

  const [endpoint, setEndpoint] = useState(settings.aiApiEndpoint || '');
  const [modelName, setModelName] = useState(settings.aiModelName || '');
  const [apiKey, setApiKey] = useState(settings.aiApiKey || '');
  const [showKey, setShowKey] = useState(false);
  const [activeHint, setActiveHint] = useState<string>('');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  useEffect(() => {
    if (open) {
      setEndpoint(settings.aiApiEndpoint || '');
      setModelName(settings.aiModelName || '');
      setApiKey(settings.aiApiKey || '');
      setShowKey(false);
      setTestResult(null);
      setActiveHint('');
    }
  }, [open, settings.aiApiEndpoint, settings.aiModelName, settings.aiApiKey]);

  if (!open) return null;

  const isConfigured = Boolean(settings.aiApiEndpoint?.trim() && settings.aiApiKey?.trim());

  const applyPreset = (p: AiProviderPreset) => {
    setEndpoint(p.endpoint);
    setModelName(p.defaultModel);
    setActiveHint(p.hint);
    setTestResult(null);
  };

  const handleTestConnection = async () => {
    const normUrl = normalizeAiEndpoint(endpoint);
    if (!normUrl || !apiKey.trim()) {
      setTestResult({
        ok: false,
        message: '请先选择上方任一服务商（或填写 API Endpoint）并填入你自己的 API Key',
      });
      return;
    }
    setEndpoint(normUrl);
    setTesting(true);
    setTestResult(null);
    const t0 = Date.now();
    try {
      const reply = await callUserAiCompletion({
        endpoint: normUrl,
        apiKey: apiKey.trim(),
        model: modelName.trim() || 'gpt-4o-mini',
        messages: [
          {
            role: 'user',
            content: '这是一次接口连通性测试，请简短回复“连接成功”四个字即可。',
          },
        ],
      });
      const ms = Date.now() - t0;
      setTestResult({
        ok: true,
        message: `连通成功（耗时 ${ms} ms）！模型回复：「${reply.slice(0, 60)}」`,
      });
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : '接口测试未通过，请检查地址与 API Key',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const normUrl = normalizeAiEndpoint(endpoint);
    const cleanKey = apiKey.trim();
    const cleanModel = modelName.trim();

    if ((normUrl && !cleanKey) || (!normUrl && cleanKey)) {
      setTestResult({
        ok: false,
        message: 'API Endpoint 与个人 API Key 需同时填写；若想使用免费内置量化引擎，请点击左下角「切回免费内置引擎」',
      });
      return;
    }

    updateSettings({
      aiApiEndpoint: normUrl,
      aiModelName: cleanModel,
      aiApiKey: cleanKey,
    });
    if (isAuthenticated) {
      notify(
        normUrl && cleanKey
          ? `已加密保存你的个人独立 AI 接口（模型：${cleanModel || 'gpt-4o-mini'}）`
          : '已切回免费的内置量化规则引擎'
      );
      onClose();
    }
  };

  const handleResetToFreeLocal = () => {
    setEndpoint('');
    setModelName('');
    setApiKey('');
    setTestResult(null);
    updateSettings({
      aiApiEndpoint: '',
      aiModelName: '',
      aiApiKey: '',
    });
    if (isAuthenticated) {
      notify('已清空个人 API Key，恢复使用免费的内置量化复盘引擎', 'info');
      onClose();
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel wide" style={{ maxWidth: 620 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Bot size={18} color="var(--accent-primary)" />
            配置个人独立 AI 大模型接口（OpenAI 兼容）
          </h3>
          <button type="button" className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSave}>
          <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {/* Architecture & Privacy Notice */}
            <div
              style={{
                padding: '11px 13px',
                borderRadius: 10,
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border-subtle)',
                fontSize: 12.5,
                lineHeight: 1.65,
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                <ShieldCheck size={15} color="var(--color-gui)" />
                <span>独立密钥隔离存储 · 免费内置引擎永久兜底</span>
              </div>
              <div style={{ color: 'var(--text-secondary)' }}>
                本工作台采用<strong>「每位用户各自配置独立 API Key」</strong>机制：不配置时可永久免费使用内置量化规则引擎；配置你自己的独立 API 后即可解锁深度多轮语义复盘。你的 API Key 仅保存在你个人账户中（当前受
                <strong>
                  {encryptionStatus.mode === 'e2ee'
                    ? '方案二 · 零知识端到端加密'
                    : '方案一 · 服务端 AES-256-GCM 落盘加密'}
                </strong>
                保护），其他用户不可见。
              </div>
            </div>

            {/* Quick Provider Presets */}
            <div className="form-field">
              <label className="form-label">一键填入主流服务商接口预设（点击后只需填写你自己的 API Key）</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
                {AI_PROVIDER_PRESETS.map((p) => {
                  const selected = normalizeAiEndpoint(endpoint) === p.endpoint;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      className={`pill-chip ${selected ? 'active' : ''}`}
                      onClick={() => applyPreset(p)}
                    >
                      <Sparkles size={11} />
                      <span>{p.name}</span>
                      {p.badge && (
                        <span
                          style={{
                            fontSize: 10.5,
                            padding: '1px 5px',
                            borderRadius: 999,
                            background: 'rgba(22, 163, 74, 0.14)',
                            color: 'var(--color-gui)',
                            fontWeight: 700,
                          }}
                        >
                          {p.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              {activeHint && (
                <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
                  💡 {activeHint}
                </div>
              )}
            </div>

            {/* Endpoint */}
            <div className="form-field">
              <label className="form-label">API Endpoint（支持任意 OpenAI Chat Completions 兼容地址）*</label>
              <input
                className="input-field"
                value={endpoint}
                onChange={(e) => {
                  setEndpoint(e.target.value);
                  setTestResult(null);
                }}
                onBlur={() => {
                  if (endpoint.trim()) {
                    setEndpoint(normalizeAiEndpoint(endpoint));
                  }
                }}
                placeholder="例如：https://api.deepseek.com/v1/chat/completions"
              />
            </div>

            {/* Model + API Key */}
            <div className="form-grid">
              <div className="form-field">
                <label className="form-label">模型名称 (Model) *</label>
                <input
                  className="input-field"
                  value={modelName}
                  onChange={(e) => {
                    setModelName(e.target.value);
                    setTestResult(null);
                  }}
                  placeholder="如 deepseek-chat / Qwen/Qwen2.5-7B-Instruct"
                />
              </div>

              <div className="form-field">
                <label className="form-label">你的个人独立 API Key *</label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    type={showKey ? 'text' : 'password'}
                    className="input-field"
                    style={{ flex: 1, minWidth: 0 }}
                    value={apiKey}
                    onChange={(e) => {
                      setApiKey(e.target.value);
                      setTestResult(null);
                    }}
                    placeholder="sk-..."
                  />
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => setShowKey((v) => !v)}
                    title={showKey ? '隐藏 API Key' : '显示 API Key'}
                  >
                    {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>
            </div>

            {/* Connectivity Test Feedback */}
            {testResult && (
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: testResult.ok
                    ? 'rgba(22, 163, 74, 0.1)'
                    : 'rgba(220, 38, 38, 0.09)',
                  border: `1px solid ${
                    testResult.ok ? 'rgba(22, 163, 74, 0.35)' : 'rgba(220, 38, 38, 0.35)'
                  }`,
                  color: testResult.ok ? 'var(--color-gui)' : '#dc2626',
                  fontSize: 12.5,
                  fontWeight: 600,
                  lineHeight: 1.6,
                }}
              >
                {testResult.message}
              </div>
            )}
          </div>

          <div
            className="modal-footer"
            style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}
          >
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn"
                disabled={testing}
                onClick={handleTestConnection}
              >
                <Wifi size={14} /> {testing ? '正在请求模型测试...' : '测试接口连通性'}
              </button>
              {isConfigured && (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={handleResetToFreeLocal}
                >
                  <RotateCcw size={14} /> 切回免费内置引擎
                </button>
              )}
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn" onClick={onClose}>
                取消
              </button>
              <button type="submit" className="btn btn-primary">
                <CheckCircle2 size={14} /> 保存我的独立 API
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
