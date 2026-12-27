import React, { useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  Copy,
  Database,
  LogIn,
  LogOut,
  RefreshCw,
  Smartphone,
  UserPlus,
  X,
} from 'lucide-react';
import { useWorkbench } from '../store/WorkbenchContext';
import { getAuthToken } from '../services/apiClient';

interface Props {
  onClose: () => void;
}

export const AccountSyncModal: React.FC<Props> = ({ onClose }) => {
  const {
    currentUser,
    isAuthenticated,
    dbEngine,
    syncStatus,
    lastSyncedAt,
    loginAccount,
    registerAccount,
    logoutAccount,
    triggerManualSync,
    notify,
  } = useWorkbench();

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [nickname, setNickname] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await loginAccount(username, password);
      } else {
        await registerAccount(username, password, nickname);
      }
      onClose();
    } catch {
      // toast handled in context
    } finally {
      setSubmitting(false);
    }
  };

  const apiBaseOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const currentJwt = getAuthToken();

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Cloud size={18} />
            <h3>多端云同步与账号空间（Web · 微信小程序 · 手机 APP）</h3>
          </div>
          <button className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div
          className="modal-body"
          style={{ display: 'grid', gridTemplateColumns: '1fr 1.05fr', gap: 22 }}
        >
          {/* Left: Current DB Engine & Multi-End API Endpoints */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="surface-card" style={{ background: 'var(--bg-subtle)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ fontWeight: 650, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Database size={15} /> 服务端数据库实时连接状态
                </span>
                <span className={`badge ${syncStatus === 'offline' ? 'badge-fou' : 'badge-gui'}`}>
                  {syncStatus === 'offline'
                    ? '离线本地缓存中'
                    : syncStatus === 'syncing'
                    ? '增量同步中...'
                    : '已实时同步'}
                </span>
              </div>

              <div style={{ fontSize: 13, display: 'flex', flexDirection: 'column', gap: 6 }} className="tabular">
                <div>
                  当前存储引擎：<strong>{dbEngine ? dbEngine.toUpperCase() : '本地模式'}</strong>（Go 双引擎服务端）
                </div>
                <div>
                  当前数据空间：
                  <strong>
                    {isAuthenticated && currentUser
                      ? `${currentUser.nickname} (@${currentUser.username})`
                      : '默认自托管公共空间 (default)'}
                  </strong>
                </div>
                {lastSyncedAt && (
                  <div style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                    最近同步游标：{new Date(lastSyncedAt).toLocaleString('zh-CN')}
                  </div>
                )}
              </div>

              <div style={{ marginTop: 12, display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => triggerManualSync()}
                >
                  <RefreshCw size={13} /> 立即执行增量拉取同步
                </button>
              </div>
            </div>

            <div className="surface-card" style={{ padding: 14 }}>
              <div style={{ fontWeight: 650, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Smartphone size={15} /> 微信小程序 / 手机 APP 多端同步接入参数
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div>
                  <strong>API 根地址：</strong>
                  <code style={{ marginLeft: 6, background: 'var(--bg-subtle)', padding: '2px 6px', borderRadius: 4 }}>
                    {apiBaseOrigin}/api/v1
                  </code>
                </div>
                <div>
                  <strong>增量拉取：</strong>
                  <code>GET /api/v1/sync/pull?since=&lt;timestamp_ms&gt;</code>
                </div>
                <div>
                  <strong>增量推送：</strong>
                  <code>POST /api/v1/sync/push</code>
                </div>
                <div>
                  <strong>媒体上传：</strong>
                  <code>POST /api/v1/media/upload</code>
                </div>
                <div>
                  <strong>微信登录：</strong>
                  <code>POST /api/v1/auth/wechat</code>
                </div>
                {currentJwt && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ alignSelf: 'flex-start', marginTop: 4 }}
                    onClick={() => {
                      navigator.clipboard?.writeText(currentJwt);
                      notify('已复制当前账号 JWT Bearer Token');
                    }}
                  >
                    <Copy size={12} /> 复制当前账号 Bearer Token
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Right: Account Login / Register / Switch */}
          <div className="surface-card">
            {isAuthenticated && currentUser ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <CheckCircle2 size={24} color="var(--color-gui)" />
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 16 }}>{currentUser.nickname}</div>
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                      登录账号：@{currentUser.username} · 独立加密隔离数据空间
                    </div>
                  </div>
                </div>

                <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: 0 }}>
                  你的全部 13 类资产、订阅账单、价值账本、冷静池、时间切片与置物墙数据已绑定至该独立账号。在任意电脑、手机浏览器、微信小程序或 APP 登录同一账号即可实时增量同步。
                </p>

                <button
                  type="button"
                  className="btn"
                  style={{ alignSelf: 'flex-start' }}
                  onClick={() => {
                    logoutAccount();
                    onClose();
                  }}
                >
                  <LogOut size={14} /> 退出当前账号（切回默认空间）
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="segmented-bar" style={{ alignSelf: 'flex-start' }}>
                  <button
                    type="button"
                    className={`segmented-tab ${mode === 'login' ? 'active' : ''}`}
                    onClick={() => setMode('login')}
                  >
                    <LogIn size={13} /> 登录已有账号
                  </button>
                  <button
                    type="button"
                    className={`segmented-tab ${mode === 'register' ? 'active' : ''}`}
                    onClick={() => setMode('register')}
                  >
                    <UserPlus size={13} /> 注册独立私人账号
                  </button>
                </div>

                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                  当前处于自托管默认演示空间。注册专属私人账号后，你将拥有完全独立隔离的空白账本与多端 JWT 同步身份。
                </div>

                <div className="form-field">
                  <label className="form-label">用户名 *</label>
                  <input
                    className="input-field"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="2~32 位字母、数字或下划线"
                    required
                  />
                </div>

                {mode === 'register' && (
                  <div className="form-field">
                    <label className="form-label">显示昵称</label>
                    <input
                      className="input-field"
                      value={nickname}
                      onChange={(e) => setNickname(e.target.value)}
                      placeholder="例如：我的私人资产库"
                    />
                  </div>
                )}

                <div className="form-field">
                  <label className="form-label">登录密码 *（至少 6 位，Bcrypt 哈希存储）</label>
                  <input
                    type="password"
                    className="input-field"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••"
                    required
                  />
                </div>

                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  {mode === 'login' ? (
                    <>
                      <LogIn size={14} /> 登录并加载云端数据
                    </>
                  ) : (
                    <>
                      <UserPlus size={14} /> 创建独立账号并开启同步
                    </>
                  )}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
