import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  KeyRound,
  LogIn,
  LogOut,
  Mail,
  RefreshCw,
  Shield,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { useWorkbench } from '../store/WorkbenchContext';

interface Props {
  onClose?: () => void;
  standalone?: boolean;
  initialMode?: 'login' | 'register' | 'forgot';
  onOpenAdmin?: () => void;
}

export const AccountSyncModal: React.FC<Props> = ({
  onClose,
  standalone = false,
  initialMode = 'login',
  onOpenAdmin,
}) => {
  const {
    currentUser,
    isAuthenticated,
    authConfig,
    pendingWriteCount,
    lastWriteError,
    retryPendingWrites,
    syncStatus,
    lastSyncedAt,
    loginAccount,
    loginTrialAccount,
    sendVerificationCode,
    registerAccount,
    resetPasswordWithEmail,
    bindUserEmail,
    changeUserPassword,
    logoutAccount,
    triggerManualSync,
    encryptionStatus,
    openEncryptionModal,
  } = useWorkbench();

  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>(initialMode);
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [emailCode, setEmailCode] = useState('');
  const [password, setPassword] = useState('');
  const [nickname, setNickname] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sendingCode, setSendingCode] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  // Logged-in profile actions
  const [showBindEmailForm, setShowBindEmailForm] = useState(false);
  const [bindEmailVal, setBindEmailVal] = useState('');
  const [bindCodeVal, setBindCodeVal] = useState('');
  const [showPwdForm, setShowPwdForm] = useState(false);
  const [oldPwd, setOldPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const handleSendCode = async (
    targetEmail: string,
    purpose: 'register' | 'reset_password' | 'bind_email'
  ) => {
    const trimmed = targetEmail.trim();
    if (!trimmed || !trimmed.includes('@')) return;
    setSendingCode(true);
    try {
      await sendVerificationCode(trimmed, purpose);
      setCooldown(60);
    } catch {
      // toast handled in context
    } finally {
      setSendingCode(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await loginAccount(username, password);
      } else if (mode === 'register') {
        await registerAccount({
          username,
          email,
          emailCode,
          password,
          nickname,
        });
      } else {
        await resetPasswordWithEmail(email, emailCode, password);
      }
      onClose?.();
    } catch {
      // toast handled in context
    } finally {
      setSubmitting(false);
    }
  };

  const handleBindEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await bindUserEmail(bindEmailVal, bindCodeVal);
      setShowBindEmailForm(false);
      setBindEmailVal('');
      setBindCodeVal('');
    } catch {
      // toast handled
    } finally {
      setSubmitting(false);
    }
  };

  const handleChangePwdSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await changeUserPassword(oldPwd, newPwd);
      setShowPwdForm(false);
      setOldPwd('');
      setNewPwd('');
    } catch {
      // toast handled
    } finally {
      setSubmitting(false);
    }
  };

  const panelContent = (
    <div
      className={`modal-panel wide ${standalone ? 'standalone-auth-panel' : ''}`}
      style={standalone ? { maxWidth: 820, width: '100%', margin: '0 auto' } : undefined}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="modal-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Cloud size={18} />
          <h3>{standalone ? `${authConfig.siteTitle || 'Ai 记'} · 登录与个人账号` : '云同步与个人账号'}</h3>
        </div>
        {!standalone && onClose && (
          <button className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        )}
      </div>

      <div className="modal-body split-2col">
        {/* Left: Clean Cloud Sync Status */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="surface-card" style={{ background: 'var(--bg-subtle)' }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 8,
              }}
            >
              <span style={{ fontWeight: 650, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Cloud size={15} /> 云端数据库直连状态
              </span>
              <span
                className={`badge ${
                  syncStatus === 'offline' || Boolean(lastWriteError) ? 'badge-fou' : 'badge-gui'
                }`}
              >
                {pendingWriteCount > 0 && lastWriteError
                  ? `待重试入库 (${pendingWriteCount})`
                  : pendingWriteCount > 0 || syncStatus === 'syncing'
                  ? '正在写入数据库...'
                  : syncStatus === 'offline'
                  ? '数据库连接异常'
                  : '已直连实时落库'}
              </span>
            </div>

            <div
              style={{ fontSize: 13, display: 'flex', flexDirection: 'column', gap: 6 }}
              className="tabular"
            >
              <div>
                当前数据空间：
                <strong>
                  {isAuthenticated && currentUser
                    ? `${currentUser.nickname} (@${currentUser.username})`
                    : standalone
                    ? '需登录个人账号后访问'
                    : '公共体验空间'}
                </strong>
              </div>
              <div style={{ color: 'var(--text-secondary)', fontSize: 12 }}>
                持久化模式：<strong>服务端数据库直存（不落浏览器缓存）</strong>
              </div>
              {pendingWriteCount > 0 && (
                <div style={{ color: 'var(--color-fou)', fontSize: 12 }}>
                  队列中有 {pendingWriteCount} 项修改等待写入数据库
                  {lastWriteError ? `（${lastWriteError}）` : ''}
                </div>
              )}
              {lastSyncedAt && !standalone && (
                <div style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                  最近落库确认：{new Date(lastSyncedAt).toLocaleString('zh-CN')}
                </div>
              )}
            </div>

            {!standalone && (
              <div style={{ marginTop: 12, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {pendingWriteCount > 0 ? (
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => retryPendingWrites()}
                  >
                    <RefreshCw size={13} /> 立即重试写入数据库 ({pendingWriteCount})
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => triggerManualSync()}
                  >
                    <RefreshCw size={13} /> 从数据库拉取最新数据
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="surface-card" style={{ padding: 14 }}>
            <div
              style={{
                fontWeight: 650,
                marginBottom: 8,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <ShieldCheck size={15} /> 数据库事务直存与防丢保护
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.65 }}>
              所有账本记录直接写入云端数据库事务，不再存入浏览器本地缓存；若遇到短暂网络抖动，修改会保留在内存队列中自动重试并在关闭页面前拦截提醒，彻底杜绝未同步丢数据与公用电脑缓存泄露。
            </div>
          </div>
        </div>

        {/* Right: Account Login / Email Verified Register / Forgot Password */}
        <div className="surface-card">
          {isAuthenticated && currentUser ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <CheckCircle2 size={24} color="var(--color-gui)" />
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 700, fontSize: 16 }}>{currentUser.nickname}</span>
                    {currentUser.role === 'super_admin' ? (
                      <span className="badge badge-repay">超级管理员</span>
                    ) : currentUser.username.toLowerCase() ===
                      (authConfig.trialUsername || 'demo').toLowerCase() ? (
                      <span className="badge badge-xu">试用账号 · 非管理员</span>
                    ) : null}
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                    账号：@{currentUser.username} ·{' '}
                    {currentUser.username.toLowerCase() ===
                    (authConfig.trialUsername || 'demo').toLowerCase()
                      ? '公开体验试用空间（普通用户权限）'
                      : '私人独立空间'}
                  </div>
                </div>
              </div>

              {currentUser.username.toLowerCase() ===
              (authConfig.trialUsername || 'demo').toLowerCase() ? (
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: 10,
                    background: 'var(--bg-subtle)',
                    fontSize: 12.5,
                    color: 'var(--text-secondary)',
                    lineHeight: 1.6,
                  }}
                >
                  当前正在使用公共非管理员试用账号体验完整读写落库功能。如需长期保存你的私人数据，请退出试用并注册专属个人账户。
                </div>
              ) : (
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: 10,
                    background: 'var(--bg-subtle)',
                    fontSize: 12.5,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Mail size={14} />
                    <span>
                      安全邮箱：
                      <strong>{currentUser.email || '尚未绑定'}</strong>
                    </span>
                    {currentUser.email && (
                      <span className={`badge ${currentUser.emailVerified ? 'badge-gui' : 'badge-xu'}`}>
                        {currentUser.emailVerified ? '已验证' : '待验证'}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={() => {
                      setShowBindEmailForm((v) => !v);
                      setShowPwdForm(false);
                    }}
                  >
                    {currentUser.email ? '更换邮箱' : '绑定邮箱'}
                  </button>
                </div>
              )}

              {showBindEmailForm && (
                <form
                  onSubmit={handleBindEmailSubmit}
                  style={{
                    padding: 12,
                    borderRadius: 10,
                    border: '1px solid var(--border-subtle)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  <div className="form-field">
                    <label className="form-label">新安全邮箱 *</label>
                    <input
                      type="email"
                      className="input-field"
                      value={bindEmailVal}
                      onChange={(e) => setBindEmailVal(e.target.value)}
                      placeholder="name@example.com"
                      required
                    />
                  </div>
                  {authConfig.smtpConfigured && (
                    <div className="form-field">
                      <label className="form-label">邮箱验证码 *</label>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <input
                          className="input-field"
                          value={bindCodeVal}
                          onChange={(e) => setBindCodeVal(e.target.value)}
                          placeholder="6 位数字验证码"
                          maxLength={6}
                          required
                        />
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ whiteSpace: 'nowrap' }}
                          disabled={sendingCode || cooldown > 0 || !bindEmailVal.includes('@')}
                          onClick={() => handleSendCode(bindEmailVal, 'bind_email')}
                        >
                          {cooldown > 0 ? `${cooldown}s 后重发` : sendingCode ? '发送中...' : '获取验证码'}
                        </button>
                      </div>
                    </div>
                  )}
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button type="submit" className="btn btn-sm btn-primary" disabled={submitting}>
                      确认绑定
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setShowBindEmailForm(false)}
                    >
                      取消
                    </button>
                  </div>
                </form>
              )}

              {showPwdForm && (
                <form
                  onSubmit={handleChangePwdSubmit}
                  style={{
                    padding: 12,
                    borderRadius: 10,
                    border: '1px solid var(--border-subtle)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  <div className="form-field">
                    <label className="form-label">当前密码 *</label>
                    <input
                      type="password"
                      className="input-field"
                      value={oldPwd}
                      onChange={(e) => setOldPwd(e.target.value)}
                      required
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">新密码 *（至少 6 位）</label>
                    <input
                      type="password"
                      className="input-field"
                      value={newPwd}
                      onChange={(e) => setNewPwd(e.target.value)}
                      minLength={6}
                      required
                    />
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button type="submit" className="btn btn-sm btn-primary" disabled={submitting}>
                      保存新密码
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setShowPwdForm(false)}
                    >
                      取消
                    </button>
                  </div>
                </form>
              )}

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 2 }}>
                {currentUser.role === 'super_admin' && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      onClose?.();
                      if (onOpenAdmin) {
                        onOpenAdmin();
                      } else {
                        window.location.href = '/admin';
                      }
                    }}
                  >
                    <Shield size={14} /> 进入后台管理系统
                  </button>
                )}
                {currentUser.username.toLowerCase() ===
                (authConfig.trialUsername || 'demo').toLowerCase() ? (
                  authConfig.allowRegistration && (
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => {
                        logoutAccount();
                        setMode('register');
                      }}
                    >
                      <UserPlus size={14} /> 退出试用并注册个人账号
                    </button>
                  )
                ) : (
                  <>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        onClose?.();
                        openEncryptionModal('overview');
                      }}
                    >
                      <ShieldCheck size={14} />{' '}
                      {encryptionStatus.mode === 'e2ee'
                        ? '加密安全中心（方案二 E2EE）'
                        : '数据加密方案（默认方案一）'}
                    </button>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        setShowPwdForm((v) => !v);
                        setShowBindEmailForm(false);
                      }}
                    >
                      <KeyRound size={14} /> 修改登录密码
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    logoutAccount();
                    onClose?.();
                  }}
                >
                  <LogOut size={14} /> 退出账号
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
              <div className="segmented-bar" style={{ alignSelf: 'flex-start', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`segmented-tab ${mode === 'login' ? 'active' : ''}`}
                  onClick={() => setMode('login')}
                >
                  <LogIn size={13} /> 登录账号
                </button>
                {authConfig.allowRegistration && (
                  <button
                    type="button"
                    className={`segmented-tab ${mode === 'register' ? 'active' : ''}`}
                    onClick={() => setMode('register')}
                  >
                    <UserPlus size={13} /> 注册账号
                  </button>
                )}
                <button
                  type="button"
                  className={`segmented-tab ${mode === 'forgot' ? 'active' : ''}`}
                  onClick={() => setMode('forgot')}
                >
                  <KeyRound size={13} /> 找回密码
                </button>
              </div>

              {authConfig.trialEnabled !== false && (
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: 10,
                    background: 'var(--bg-subtle)',
                    border: '1px dashed var(--border-strong)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 8,
                    fontSize: 12.5,
                  }}
                >
                  <div>
                    <strong>试用账号体验</strong>（非管理员）：账号{' '}
                    <code>{authConfig.trialUsername || 'demo'}</code> · 密码{' '}
                    <code>{authConfig.trialPassword || 'demo123456'}</code>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={submitting}
                    onClick={async () => {
                      setSubmitting(true);
                      try {
                        await loginTrialAccount();
                        onClose?.();
                      } catch {
                        // handled in context
                      } finally {
                        setSubmitting(false);
                      }
                    }}
                  >
                    一键登录试用账号
                  </button>
                </div>
              )}

              {mode === 'login' && (
                <>
                  <div className="form-field">
                    <label className="form-label">用户名或绑定邮箱 *</label>
                    <input
                      className="input-field"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="输入用户名或注册邮箱"
                      required
                    />
                  </div>
                  <div className="form-field">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <label className="form-label">登录密码 *</label>
                      <button
                        type="button"
                        className="btn-ghost"
                        style={{ border: 'none', padding: 0, fontSize: 12, color: 'var(--accent-primary)', cursor: 'pointer' }}
                        onClick={() => setMode('forgot')}
                      >
                        忘记密码？
                      </button>
                    </div>
                    <input
                      type="password"
                      className="input-field"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••"
                      required
                    />
                  </div>
                </>
              )}

              {mode === 'register' && (
                <>
                  <div className="form-grid">
                    <div className="form-field">
                      <label className="form-label">用户名 *</label>
                      <input
                        className="input-field"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="2~32 位字母或数字"
                        required
                      />
                    </div>
                    <div className="form-field">
                      <label className="form-label">显示昵称</label>
                      <input
                        className="input-field"
                        value={nickname}
                        onChange={(e) => setNickname(e.target.value)}
                        placeholder="例如：我的私人账本"
                      />
                    </div>
                  </div>

                  <div className="form-field">
                    <label className="form-label">安全邮箱 *（用于验证码校验与后期找回密码）</label>
                    <input
                      type="email"
                      className="input-field"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@example.com"
                      required
                    />
                  </div>

                  {authConfig.requireEmailVerification && (
                    <div className="form-field">
                      <label className="form-label">邮箱验证码 *</label>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <input
                          className="input-field"
                          value={emailCode}
                          onChange={(e) => setEmailCode(e.target.value)}
                          placeholder="输入 6 位数字验证码"
                          maxLength={6}
                          required
                        />
                        <button
                          type="button"
                          className="btn"
                          style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
                          disabled={sendingCode || cooldown > 0 || !email.includes('@')}
                          onClick={() => handleSendCode(email, 'register')}
                        >
                          {cooldown > 0
                            ? `${cooldown}s 后重发`
                            : sendingCode
                            ? '发送中...'
                            : '发送验证码'}
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="form-field">
                    <label className="form-label">设置登录密码 *（至少 6 位）</label>
                    <input
                      type="password"
                      className="input-field"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••"
                      minLength={6}
                      required
                    />
                  </div>
                </>
              )}

              {mode === 'forgot' && (
                <>
                  <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                    输入注册时绑定的安全邮箱，验证 6 位邮箱验证码后即可重设登录密码。
                  </div>

                  <div className="form-field">
                    <label className="form-label">已绑定的安全邮箱 *</label>
                    <input
                      type="email"
                      className="input-field"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@example.com"
                      required
                    />
                  </div>

                  <div className="form-field">
                    <label className="form-label">邮箱验证码 *</label>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <input
                        className="input-field"
                        value={emailCode}
                        onChange={(e) => setEmailCode(e.target.value)}
                        placeholder="输入 6 位数字验证码"
                        maxLength={6}
                        required
                      />
                      <button
                        type="button"
                        className="btn"
                        style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
                        disabled={sendingCode || cooldown > 0 || !email.includes('@')}
                        onClick={() => handleSendCode(email, 'reset_password')}
                      >
                        {cooldown > 0
                          ? `${cooldown}s 后重发`
                          : sendingCode
                          ? '发送中...'
                          : '发送验证码'}
                      </button>
                    </div>
                  </div>

                  <div className="form-field">
                    <label className="form-label">设置新登录密码 *（至少 6 位）</label>
                    <input
                      type="password"
                      className="input-field"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="输入新密码"
                      minLength={6}
                      required
                    />
                  </div>
                </>
              )}

              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {mode === 'login' ? (
                  <>
                    <LogIn size={14} /> 登录并加载云端数据
                  </>
                ) : mode === 'register' ? (
                  <>
                    <UserPlus size={14} /> 验证邮箱并创建个人账号
                  </>
                ) : (
                  <>
                    <KeyRound size={14} /> 重置密码并登录
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );

  if (standalone) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px 16px',
          background: 'var(--bg-app)',
        }}
      >
        {panelContent}
      </div>
    );
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      {panelContent}
    </div>
  );
};
