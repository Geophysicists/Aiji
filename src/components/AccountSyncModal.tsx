import React, { useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  LogIn,
  LogOut,
  RefreshCw,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { useWorkbench } from '../store/WorkbenchContext';

interface Props {
  onClose: () => void;
}

export const AccountSyncModal: React.FC<Props> = ({ onClose }) => {
  const {
    currentUser,
    isAuthenticated,
    syncStatus,
    lastSyncedAt,
    loginAccount,
    registerAccount,
    logoutAccount,
    triggerManualSync,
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

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Cloud size={18} />
            <h3>云同步与个人账号</h3>
          </div>
          <button className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body split-2col">
          {/* Left: Clean User-Facing Cloud Sync Status */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="surface-card" style={{ background: 'var(--bg-subtle)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ fontWeight: 650, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Cloud size={15} /> 云端同步状态
                </span>
                <span className={`badge ${syncStatus === 'offline' ? 'badge-fou' : 'badge-gui'}`}>
                  {syncStatus === 'offline'
                    ? '离线本地缓存中'
                    : syncStatus === 'syncing'
                    ? '正在同步...'
                    : '已实时同步'}
                </span>
              </div>

              <div style={{ fontSize: 13, display: 'flex', flexDirection: 'column', gap: 6 }} className="tabular">
                <div>
                  当前数据空间：
                  <strong>
                    {isAuthenticated && currentUser
                      ? `${currentUser.nickname} (@${currentUser.username})`
                      : '公共体验空间'}
                  </strong>
                </div>
                {lastSyncedAt && (
                  <div style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                    最近同步时间：{new Date(lastSyncedAt).toLocaleString('zh-CN')}
                  </div>
                )}
              </div>

              <div style={{ marginTop: 12, display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => triggerManualSync()}
                >
                  <RefreshCw size={13} /> 立即同步最新数据
                </button>
              </div>
            </div>

            <div className="surface-card" style={{ padding: 14 }}>
              <div style={{ fontWeight: 650, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                <ShieldCheck size={15} /> 独立私人账本与多设备协同
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.65 }}>
                登录个人账号后，你的物品资产、财富与还贷记录、周期订阅、价值账本与置物墙数据将保存在专属独立空间中，在电脑与手机浏览器登录同一账号即可自动保持一致。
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
                      当前账号：@{currentUser.username} · 私人独立空间
                    </div>
                  </div>
                </div>

                <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: 0 }}>
                  你的全部资产、财富账户、订阅账单、价值账本、冷静池、时间切片与置物墙数据已绑定至当前账号，跨设备登录即可实时同步。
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
                  <LogOut size={14} /> 退出当前账号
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
                    <UserPlus size={13} /> 注册个人账号
                  </button>
                </div>

                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                  当前处于公共体验空间。注册个人账号后，你将拥有完全独立隔离的私人账本空间。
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
                  <label className="form-label">登录密码 *（至少 6 位）</label>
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
                      <UserPlus size={14} /> 创建个人账号并开启同步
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
