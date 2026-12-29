import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  CheckCircle2,
  Copy,
  Database,
  HardDrive,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  Mail,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings,
  Shield,
  ShieldAlert,
  Smartphone,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  X,
} from 'lucide-react';
import {
  AdminOverviewPayload,
  AdminUserSummary,
  aijiApi,
  getAuthToken,
  setAuthToken,
  SystemConfig,
  UserAccount,
} from '../services/apiClient';

interface Props {
  onBackToWorkbench: () => void;
  onSessionChanged?: () => Promise<void> | void;
}

type AdminTab = 'overview' | 'users' | 'mail_policy' | 'integrations';

const SMTP_PRESETS: Array<{
  label: string;
  host: string;
  port: number;
  ssl: 'ssl' | 'starttls';
  hint: string;
}> = [
  { label: 'QQ 邮箱', host: 'smtp.qq.com', port: 465, ssl: 'ssl', hint: '密码栏请填写 QQ 邮箱 16 位 SMTP 授权码' },
  { label: '腾讯企业邮', host: 'smtp.exmail.qq.com', port: 465, ssl: 'ssl', hint: '开启客户端专用密码后填入' },
  { label: '163 网易邮箱', host: 'smtp.163.com', port: 465, ssl: 'ssl', hint: '密码栏请填写 163 邮箱 SMTP 授权密码' },
  { label: '阿里企业邮箱', host: 'smtp.qiye.aliyun.com', port: 465, ssl: 'ssl', hint: '使用完整邮箱地址作为发信账号' },
  { label: 'Gmail', host: 'smtp.gmail.com', port: 465, ssl: 'ssl', hint: '需开启两步验证并使用 Google 应用专用密码' },
  { label: 'Outlook / 365', host: 'smtp.office365.com', port: 587, ssl: 'starttls', hint: '端口 587 · STARTTLS 模式' },
];

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDuration(sec: number): string {
  const days = Math.floor(sec / 86400);
  const hours = Math.floor((sec % 86400) / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  if (days > 0) return `${days}天 ${hours}小时 ${mins}分`;
  if (hours > 0) return `${hours}小时 ${mins}分`;
  return `${Math.max(1, mins)}分钟`;
}

export const AdminConsolePage: React.FC<Props> = ({ onBackToWorkbench, onSessionChanged }) => {
  const [loading, setLoading] = useState(true);
  const [initialized, setInitialized] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [adminUser, setAdminUser] = useState<UserAccount | null>(null);
  const [banner, setBanner] = useState<{ text: string; type: 'success' | 'error' | 'info' } | null>(
    null
  );

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [overview, setOverview] = useState<AdminOverviewPayload | null>(null);
  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [sysConfig, setSysConfig] = useState<SystemConfig | null>(null);
  const [userSearch, setUserSearch] = useState('');

  // Bootstrap form (!initialized)
  const [setupToken, setSetupToken] = useState('');
  const [bootUsername, setBootUsername] = useState('admin');
  const [bootNickname, setBootNickname] = useState('超级管理员');
  const [bootEmail, setBootEmail] = useState('');
  const [bootPassword, setBootPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Admin Login form
  const [loginUser, setLoginUser] = useState('');
  const [loginPass, setLoginPass] = useState('');

  // User Create / Edit modals
  const [showCreateUser, setShowCreateUser] = useState(false);
  const [newUname, setNewUname] = useState('');
  const [newNick, setNewNick] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newEmailVer, setNewEmailVer] = useState(true);
  const [newPass, setNewPass] = useState('');
  const [newRole, setNewRole] = useState<'user' | 'super_admin'>('user');

  const [editingUser, setEditingUser] = useState<AdminUserSummary | null>(null);
  const [editNick, setEditNick] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editEmailVer, setEditEmailVer] = useState(false);
  const [editRole, setEditRole] = useState<'user' | 'super_admin'>('user');
  const [editStatus, setEditStatus] = useState<'active' | 'disabled'>('active');
  const [editNewPass, setEditNewPass] = useState('');

  // Test email target
  const [testEmailTo, setTestEmailTo] = useState('');
  const [testingSmtp, setTestingSmtp] = useState(false);
  const [savingCfg, setSavingCfg] = useState(false);

  const showNotice = useCallback(
    (text: string, type: 'success' | 'error' | 'info' = 'success') => {
      setBanner({ text, type });
      setTimeout(() => {
        setBanner((prev) => (prev?.text === text ? null : prev));
      }, 4500);
    },
    []
  );

  const loadAdminDashboardData = useCallback(async () => {
    try {
      const [ov, us, cfg] = await Promise.all([
        aijiApi.admin.overview(),
        aijiApi.admin.listUsers(),
        aijiApi.admin.getConfig(),
      ]);
      setOverview(ov);
      setUsers(us.items || []);
      setSysConfig(cfg);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : '加载管理数据失败', 'error');
    }
  }, [showNotice]);

  const checkStatus = useCallback(async () => {
    setLoading(true);
    try {
      const st = await aijiApi.admin.status();
      setInitialized(st.initialized);
      setAuthenticated(st.authenticated);
      setIsSuperAdmin(st.isSuperAdmin);
      setAdminUser(st.user || null);
      if (st.user?.email) {
        setTestEmailTo((prev) => prev || st.user?.email || '');
      }
      if (st.initialized && st.authenticated && st.isSuperAdmin) {
        await loadAdminDashboardData();
      }
    } catch (err) {
      showNotice(err instanceof Error ? err.message : '检查后台状态失败', 'error');
    } finally {
      setLoading(false);
    }
  }, [loadAdminDashboardData, showNotice]);

  useEffect(() => {
    checkStatus();
  }, [checkStatus]);

  const handleBootstrapSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await aijiApi.admin.bootstrap({
        setupToken,
        username: bootUsername,
        nickname: bootNickname,
        email: bootEmail,
        password: bootPassword,
      });
      setAuthToken(res.token);
      await onSessionChanged?.();
      showNotice(`超级管理员 @${res.user.username} 初始化完成！`);
      await checkStatus();
    } catch (err) {
      showNotice(err instanceof Error ? err.message : '初始化失败', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await aijiApi.login(loginUser, loginPass);
      setAuthToken(res.token);
      await onSessionChanged?.();
      await checkStatus();
      if (res.user.role !== 'super_admin') {
        showNotice('该账号不是超级管理员，无权访问管理后台', 'error');
      } else {
        showNotice(`欢迎进入管理后台，${res.user.nickname}`);
      }
    } catch (err) {
      showNotice(err instanceof Error ? err.message : '登录失败', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateUserSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await aijiApi.admin.createUser({
        username: newUname,
        nickname: newNick,
        email: newEmail,
        emailVerified: newEmailVer,
        password: newPass,
        role: newRole,
      });
      showNotice(`已创建用户 @${newUname}`);
      setShowCreateUser(false);
      setNewUname('');
      setNewNick('');
      setNewEmail('');
      setNewPass('');
      setNewRole('user');
      await loadAdminDashboardData();
    } catch (err) {
      showNotice(err instanceof Error ? err.message : '创建用户失败', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const openEditModal = (u: AdminUserSummary) => {
    setEditingUser(u);
    setEditNick(u.nickname);
    setEditEmail(u.email || '');
    setEditEmailVer(Boolean(u.emailVerified));
    setEditRole(u.role === 'super_admin' ? 'super_admin' : 'user');
    setEditStatus(u.status === 'disabled' ? 'disabled' : 'active');
    setEditNewPass('');
  };

  const handleUpdateUserSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setSubmitting(true);
    try {
      await aijiApi.admin.updateUser(editingUser.id, {
        nickname: editNick,
        email: editEmail,
        emailVerified: editEmailVer,
        role: editRole,
        status: editStatus,
        newPassword: editNewPass.trim() ? editNewPass.trim() : undefined,
      });
      showNotice(`已更新用户 @${editingUser.username}`);
      setEditingUser(null);
      await loadAdminDashboardData();
    } catch (err) {
      showNotice(err instanceof Error ? err.message : '更新用户失败', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickToggleStatus = async (u: AdminUserSummary) => {
    const nextStatus = u.status === 'disabled' ? 'active' : 'disabled';
    try {
      await aijiApi.admin.updateUser(u.id, { status: nextStatus });
      showNotice(
        `已${nextStatus === 'disabled' ? '禁用' : '启用'}账号 @${u.username}`
      );
      await loadAdminDashboardData();
    } catch (err) {
      showNotice(err instanceof Error ? err.message : '操作失败', 'error');
    }
  };

  const handleDeleteUser = async (u: AdminUserSummary) => {
    if (
      !window.confirm(
        `确定彻底删除用户 @${u.username} 及其名下全部资产、财富、订阅与账本数据吗？此操作不可恢复！`
      )
    ) {
      return;
    }
    try {
      await aijiApi.admin.deleteUser(u.id);
      showNotice(`已彻底删除用户 @${u.username}`);
      await loadAdminDashboardData();
    } catch (err) {
      showNotice(err instanceof Error ? err.message : '删除失败', 'error');
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sysConfig) return;
    setSavingCfg(true);
    try {
      const res = await aijiApi.admin.updateConfig(sysConfig);
      setSysConfig(res.config);
      await onSessionChanged?.();
      showNotice('系统策略与邮件服务配置已保存生效');
      await loadAdminDashboardData();
    } catch (err) {
      showNotice(err instanceof Error ? err.message : '保存配置失败', 'error');
    } finally {
      setSavingCfg(false);
    }
  };

  const handleSendTestEmail = async () => {
    if (!sysConfig) return;
    setTestingSmtp(true);
    try {
      const res = await aijiApi.admin.testSmtp(testEmailTo, sysConfig);
      showNotice(res.message);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : '发送测试邮件失败', 'error');
    } finally {
      setTestingSmtp(false);
    }
  };

  const handleCleanupMedia = async () => {
    try {
      const res = await aijiApi.admin.cleanupMedia();
      showNotice(
        `清理完成：共移除 ${res.deletedCount} 个无引用孤立图片，释放 ${formatBytes(res.freedBytes)}`
      );
      await loadAdminDashboardData();
    } catch (err) {
      showNotice(err instanceof Error ? err.message : '清理失败', 'error');
    }
  };

  const handleResetPublicDemo = async () => {
    if (!window.confirm('确定将未登录公共体验空间的数据重置为初始演示数据吗？（不影响任何注册用户的私人数据）')) {
      return;
    }
    try {
      await aijiApi.admin.resetPublicWorkspace();
      showNotice('公共体验空间演示数据已重置');
      await loadAdminDashboardData();
    } catch (err) {
      showNotice(err instanceof Error ? err.message : '重置失败', 'error');
    }
  };

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.username.toLowerCase().includes(q) ||
        u.nickname.toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q)
    );
  }, [users, userSearch]);

  const apiOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const currentJwt = getAuthToken();

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg-app)', color: 'var(--text-primary)' }}>
      {/* Admin Top Header */}
      <header
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 40,
          background: 'var(--bg-surface)',
          borderBottom: '1px solid var(--border-subtle)',
          padding: '12px 20px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: 10,
              background: 'var(--accent-primary)',
              color: '#fff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Shield size={18} />
          </div>
          <div>
            <div style={{ fontWeight: 750, fontSize: 16 }}>Ai 记 · 超级管理员后台</div>
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              独立系统管理控制台 · 仅超级管理员可访问
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-sm" onClick={onBackToWorkbench}>
            <ArrowLeft size={14} /> 返回前台工作台
          </button>
          {authenticated && isSuperAdmin && (
            <>
              <button type="button" className="btn btn-sm" onClick={loadAdminDashboardData}>
                <RefreshCw size={13} /> 刷新数据
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setAuthToken(null);
                  onSessionChanged?.();
                  checkStatus();
                }}
              >
                <LogOut size={13} /> 退出管理登录
              </button>
            </>
          )}
        </div>
      </header>

      {/* Top Notice Toast */}
      {banner && (
        <div style={{ maxWidth: 1180, margin: '14px auto 0', padding: '0 16px' }}>
          <div
            className="surface-card"
            style={{
              padding: '10px 14px',
              borderLeft: `4px solid ${
                banner.type === 'error' ? 'var(--color-fou)' : 'var(--color-gui)'
              }`,
              fontSize: 13,
              fontWeight: 500,
            }}
          >
            {banner.text}
          </div>
        </div>
      )}

      <main style={{ maxWidth: 1180, margin: '0 auto', padding: '20px 16px 64px' }}>
        {loading ? (
          <div className="surface-card" style={{ padding: 48, textAlign: 'center', color: 'var(--text-muted)' }}>
            正在校验超级管理员权限...
          </div>
        ) : !initialized ? (
          /* 1. FIRST-TIME SUPER ADMIN SETUP (Protected by Server Setup Token) */
          <div className="surface-card" style={{ maxWidth: 520, margin: '28px auto', padding: 26 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
              <Shield size={22} color="var(--accent-primary)" />
              <h2 style={{ margin: 0, fontSize: 19 }}>首次初始化超级管理员</h2>
            </div>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.6, marginTop: 0 }}>
              检测到站点尚未创建超级管理员。为防止外部访客抢注，请输入服务器端持久化目录中的一次性初始化密钥（位于服务器数据目录{' '}
              <code>.admin_setup_token</code> 文件或容器启动日志中）。初始化完成后该密钥将自动销毁。
            </p>

            <form onSubmit={handleBootstrapSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
              <div className="form-field">
                <label className="form-label">服务端初始化密钥 (Setup Token) *</label>
                <input
                  className="input-field"
                  value={setupToken}
                  onChange={(e) => setSetupToken(e.target.value)}
                  placeholder="AIJI-ADMIN-XXXXXXXXXXXXXXXX"
                  required
                />
              </div>

              <div className="form-grid">
                <div className="form-field">
                  <label className="form-label">管理员用户名 *（若填已有账号将直接升级）</label>
                  <input
                    className="input-field"
                    value={bootUsername}
                    onChange={(e) => setBootUsername(e.target.value)}
                    required
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">显示名称</label>
                  <input
                    className="input-field"
                    value={bootNickname}
                    onChange={(e) => setBootNickname(e.target.value)}
                  />
                </div>
              </div>

              <div className="form-field">
                <label className="form-label">管理员安全邮箱（推荐填写，用于测试发信及找回密码）</label>
                <input
                  type="email"
                  className="input-field"
                  value={bootEmail}
                  onChange={(e) => setBootEmail(e.target.value)}
                  placeholder="admin@example.com"
                />
              </div>

              <div className="form-field">
                <label className="form-label">设置超级管理员密码 *（至少 8 位）</label>
                <input
                  type="password"
                  className="input-field"
                  value={bootPassword}
                  onChange={(e) => setBootPassword(e.target.value)}
                  minLength={8}
                  required
                />
              </div>

              <button type="submit" className="btn btn-primary" disabled={submitting}>
                <Shield size={15} /> 完成初始化并进入后台
              </button>
            </form>
          </div>
        ) : !authenticated ? (
          /* 2. SUPER ADMIN LOGIN GATE */
          <div className="surface-card" style={{ maxWidth: 440, margin: '36px auto', padding: 26 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <Lock size={20} color="var(--accent-primary)" />
              <h2 style={{ margin: 0, fontSize: 18 }}>超级管理员身份验证</h2>
            </div>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 0 }}>
              请使用拥有超级管理员权限的账号登录后台管理系统。
            </p>
            <form onSubmit={handleAdminLoginSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="form-field">
                <label className="form-label">管理员用户名或邮箱 *</label>
                <input
                  className="input-field"
                  value={loginUser}
                  onChange={(e) => setLoginUser(e.target.value)}
                  placeholder="输入管理员用户名或邮箱"
                  required
                />
              </div>
              <div className="form-field">
                <label className="form-label">管理员密码 *</label>
                <input
                  type="password"
                  className="input-field"
                  value={loginPass}
                  onChange={(e) => setLoginPass(e.target.value)}
                  placeholder="••••••••"
                  required
                />
              </div>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                <LogIn size={14} /> 登录管理后台
              </button>
            </form>
          </div>
        ) : !isSuperAdmin ? (
          /* 3. 403 FORBIDDEN FOR REGULAR USERS */
          <div
            className="surface-card"
            style={{ maxWidth: 480, margin: '36px auto', padding: 28, textAlign: 'center' }}
          >
            <ShieldAlert size={40} color="var(--color-fou)" style={{ marginBottom: 10 }} />
            <h2 style={{ margin: '0 0 8px', fontSize: 19 }}>403 · 仅超级管理员可访问</h2>
            <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
              当前登录账号 <strong>@{adminUser?.username}</strong> 为普通用户权限，无法访问站点后台管理页面。
            </p>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 10, marginTop: 18 }}>
              <button type="button" className="btn" onClick={onBackToWorkbench}>
                <ArrowLeft size={14} /> 返回我的工作台
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setAuthToken(null);
                  onSessionChanged?.();
                  checkStatus();
                }}
              >
                切换超级管理员账号
              </button>
            </div>
          </div>
        ) : (
          /* 4. AUTHORIZED SUPER ADMIN CONSOLE */
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            {/* Segmented Navigation */}
            <div className="segmented-bar" style={{ alignSelf: 'flex-start', flexWrap: 'wrap' }}>
              <button
                type="button"
                className={`segmented-tab ${activeTab === 'overview' ? 'active' : ''}`}
                onClick={() => setActiveTab('overview')}
              >
                <Activity size={14} /> 运行概览与存储维护
              </button>
              <button
                type="button"
                className={`segmented-tab ${activeTab === 'users' ? 'active' : ''}`}
                onClick={() => setActiveTab('users')}
              >
                <Users size={14} /> 用户与权限管理 ({users.length})
              </button>
              <button
                type="button"
                className={`segmented-tab ${activeTab === 'mail_policy' ? 'active' : ''}`}
                onClick={() => setActiveTab('mail_policy')}
              >
                <Mail size={14} /> 站点策略与邮箱 SMTP
              </button>
              <button
                type="button"
                className={`segmented-tab ${activeTab === 'integrations' ? 'active' : ''}`}
                onClick={() => setActiveTab('integrations')}
              >
                <Smartphone size={14} /> 多端接入与密钥（仅超管可见）
              </button>
            </div>

            {/* TAB 1: OVERVIEW & STORAGE */}
            {activeTab === 'overview' && overview && (
              <>
                <div className="summary-strip">
                  <div className="stat-card">
                    <div className="stat-label">
                      <span>注册用户总数</span>
                      <span className="badge badge-gui">活跃 {overview.users.active}</span>
                    </div>
                    <div className="stat-value tabular">{overview.users.total}</div>
                    <div className="stat-sub">
                      已验证邮箱 {overview.users.emailVerified} 人 · 超管 {overview.users.superAdmins} 人
                    </div>
                  </div>

                  <div className="stat-card">
                    <div className="stat-label">
                      <span>数据库与运行状态</span>
                      <span className="badge badge-core">
                        {overview.runtime.dbEngine.toUpperCase()}
                      </span>
                    </div>
                    <div className="stat-value tabular">
                      {formatBytes(overview.runtime.allocBytes)}
                    </div>
                    <div className="stat-sub">
                      版本 v{overview.runtime.version} · 已稳定运行{' '}
                      {formatDuration(overview.runtime.uptimeSeconds)}
                    </div>
                  </div>

                  <div className="stat-card">
                    <div className="stat-label">
                      <span>上传图片存储 (/uploads)</span>
                      <span className="badge badge-xu">{overview.media.fileCount} 个文件</span>
                    </div>
                    <div className="stat-value tabular">
                      {formatBytes(overview.media.totalBytes)}
                    </div>
                    <div className="stat-sub">
                      孤立未引用文件：{overview.media.orphanCount} 个 (
                      {formatBytes(overview.media.orphanBytes)})
                    </div>
                  </div>

                  <div className="stat-card">
                    <div className="stat-label">
                      <span>外部通道状态</span>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
                      <span
                        className={`badge ${
                          overview.runtime.smtpReady ? 'badge-gui' : 'badge-fou'
                        }`}
                      >
                        SMTP 邮件：{overview.runtime.smtpReady ? '已就绪' : '未配置'}
                      </span>
                      <span
                        className={`badge ${
                          overview.runtime.wechatReady ? 'badge-gui' : 'badge-xu'
                        }`}
                      >
                        微信小程序：{overview.runtime.wechatReady ? '已配置' : '未配置'}
                      </span>
                    </div>
                    <div className="stat-sub" style={{ marginTop: 8 }}>
                      {overview.runtime.goVersion} · 协程数 {overview.runtime.goroutines}
                    </div>
                  </div>
                </div>

                <div className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: 10,
                    }}
                  >
                    <div>
                      <h3 style={{ margin: 0, fontSize: 16, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <Database size={16} /> 全站数据表实时行数统计
                      </h3>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        仅统计有效记录（不含已软删除的墓碑记录）
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <button type="button" className="btn btn-sm" onClick={handleCleanupMedia}>
                        <HardDrive size={13} /> 清理无引用孤立图片 ({overview.media.orphanCount})
                      </button>
                      <button type="button" className="btn btn-sm" onClick={handleResetPublicDemo}>
                        <RefreshCw size={13} /> 重置公共体验空间数据
                      </button>
                    </div>
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))',
                      gap: 10,
                    }}
                  >
                    {overview.tables.map((t) => (
                      <div
                        key={t.table}
                        style={{
                          padding: '10px 12px',
                          borderRadius: 10,
                          background: 'var(--bg-subtle)',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                        }}
                      >
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 600 }}>{t.label}</div>
                          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            <code>{t.table}</code>
                          </div>
                        </div>
                        <strong className="tabular" style={{ fontSize: 16 }}>
                          {t.rows}
                        </strong>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            {/* TAB 2: USER & PERMISSION MANAGEMENT */}
            {activeTab === 'users' && (
              <div className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 10,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: '1 1 240px', maxWidth: 380 }}>
                    <Search size={15} color="var(--text-muted)" />
                    <input
                      className="input-field"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="搜索用户名、昵称或绑定邮箱..."
                    />
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => setShowCreateUser(true)}
                  >
                    <UserPlus size={14} /> 手动新建用户
                  </button>
                </div>

                {filteredUsers.length === 0 ? (
                  <div style={{ padding: 32, textAlign: 'center', color: 'var(--text-muted)' }}>
                    暂无匹配的注册用户
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {filteredUsers.map((u) => {
                      const isSelf = u.id === adminUser?.id;
                      return (
                        <div
                          key={u.id}
                          style={{
                            padding: '13px 15px',
                            borderRadius: 12,
                            border: '1px solid var(--border-subtle)',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            flexWrap: 'wrap',
                            gap: 12,
                            opacity: u.status === 'disabled' ? 0.6 : 1,
                          }}
                        >
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <strong style={{ fontSize: 14.5 }}>{u.nickname}</strong>
                              <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                                @{u.username}
                              </span>
                              {u.role === 'super_admin' ? (
                                <span className="badge badge-repay">超级管理员</span>
                              ) : (
                                <span className="badge badge-neutral">普通用户</span>
                              )}
                              {u.status === 'disabled' && (
                                <span className="badge badge-fou">已禁用</span>
                              )}
                              {isSelf && <span className="badge badge-gui">当前登录</span>}
                            </div>

                            <div
                              style={{ fontSize: 12, color: 'var(--text-secondary)', display: 'flex', gap: 12, flexWrap: 'wrap' }}
                              className="tabular"
                            >
                              <span>
                                邮箱：{u.email || '未绑定'}{' '}
                                {u.email && (u.emailVerified ? '✓已验证' : '(未验证)')}
                              </span>
                              <span>
                                注册于：{new Date(u.createdAt).toLocaleDateString('zh-CN')}
                              </span>
                              <span>
                                数据量：物品 {u.goodsCount} · 财富 {u.wealthCount} · 订阅 {u.subsCount} · 账本 {u.ledgerCount}
                              </span>
                            </div>
                          </div>

                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => openEditModal(u)}
                            >
                              <Settings size={13} /> 编辑 / 重置密码
                            </button>
                            {!isSelf && (
                              <>
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  onClick={() => handleQuickToggleStatus(u)}
                                >
                                  {u.status === 'disabled' ? (
                                    <>
                                      <UserCheck size={13} /> 启用
                                    </>
                                  ) : (
                                    <>
                                      <UserX size={13} /> 禁用
                                    </>
                                  )}
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  style={{ color: 'var(--color-fou)' }}
                                  onClick={() => handleDeleteUser(u)}
                                >
                                  <Trash2 size={13} /> 删除
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: SITE POLICY & SMTP EMAIL SERVICE */}
            {activeTab === 'mail_policy' && sysConfig && (
              <form
                onSubmit={handleSaveConfig}
                style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
              >
                <div className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <h3 style={{ margin: 0, fontSize: 16 }}>站点访问与注册安全策略</h3>

                  <div className="form-field" style={{ maxWidth: 360 }}>
                    <label className="form-label">站点名称（用于邮件标题与登录页展示）</label>
                    <input
                      className="input-field"
                      value={sysConfig.siteTitle}
                      onChange={(e) =>
                        setSysConfig({ ...sysConfig, siteTitle: e.target.value })
                      }
                    />
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontSize: 13.5 }}>
                      <input
                        type="checkbox"
                        checked={sysConfig.allowRegistration}
                        onChange={(e) =>
                          setSysConfig({ ...sysConfig, allowRegistration: e.target.checked })
                        }
                      />
                      <span>
                        <strong>允许新用户公开注册</strong>（关闭后仅超级管理员可在后台手动创建账号）
                      </span>
                    </label>

                    <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontSize: 13.5 }}>
                      <input
                        type="checkbox"
                        checked={sysConfig.requireEmailVerification}
                        onChange={(e) =>
                          setSysConfig({
                            ...sysConfig,
                            requireEmailVerification: e.target.checked,
                          })
                        }
                      />
                      <span>
                        <strong>注册时强制要求 6 位邮箱验证码校验</strong>（开启前请先在下方配置并测试通过 SMTP 发信服务）
                      </span>
                    </label>

                    <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontSize: 13.5 }}>
                      <input
                        type="checkbox"
                        checked={sysConfig.allowPublicWorkspace}
                        onChange={(e) =>
                          setSysConfig({
                            ...sysConfig,
                            allowPublicWorkspace: e.target.checked,
                          })
                        }
                      />
                      <span>
                        <strong>允许未登录访客浏览公共体验空间</strong>（关闭后访问首页将强制要求先登录个人账号）
                      </span>
                    </label>
                  </div>
                </div>

                <div className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: 16 }}>SMTP 发信邮箱配置（注册验证码与找回密码）</h3>
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 4 }}>
                      点击下方常用邮箱服务商可一键填入服务器地址与 SSL 端口：
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {SMTP_PRESETS.map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        className="pill-chip"
                        onClick={() => {
                          setSysConfig({
                            ...sysConfig,
                            smtpHost: p.host,
                            smtpPort: p.port,
                            smtpSslMode: p.ssl,
                          });
                          showNotice(`${p.label}预设已填入：${p.hint}`, 'info');
                        }}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>

                  <div className="form-grid">
                    <div className="form-field">
                      <label className="form-label">SMTP 服务器地址</label>
                      <input
                        className="input-field"
                        value={sysConfig.smtpHost}
                        onChange={(e) =>
                          setSysConfig({ ...sysConfig, smtpHost: e.target.value })
                        }
                        placeholder="例如：smtp.qq.com"
                      />
                    </div>
                    <div className="form-field">
                      <label className="form-label">端口</label>
                      <input
                        type="number"
                        className="input-field"
                        value={sysConfig.smtpPort}
                        onChange={(e) =>
                          setSysConfig({
                            ...sysConfig,
                            smtpPort: Number(e.target.value) || 465,
                          })
                        }
                      />
                    </div>
                    <div className="form-field">
                      <label className="form-label">加密模式</label>
                      <select
                        className="select-field"
                        value={sysConfig.smtpSslMode}
                        onChange={(e) =>
                          setSysConfig({
                            ...sysConfig,
                            smtpSslMode: e.target.value as SystemConfig['smtpSslMode'],
                          })
                        }
                      >
                        <option value="ssl">SSL / TLS 加密（推荐，常规 465 端口）</option>
                        <option value="starttls">STARTTLS 升级加密（常规 587 端口）</option>
                        <option value="none">无加密（内网 25 端口）</option>
                      </select>
                    </div>
                    <div className="form-field">
                      <label className="form-label">SMTP 登录账号（发信邮箱）</label>
                      <input
                        className="input-field"
                        value={sysConfig.smtpUser}
                        onChange={(e) =>
                          setSysConfig({ ...sysConfig, smtpUser: e.target.value })
                        }
                        placeholder="yourname@qq.com"
                      />
                    </div>
                    <div className="form-field">
                      <label className="form-label">
                        SMTP 授权码 / 密码 {sysConfig.smtpPassSet ? '（已配置，留默认星号则保持不变）' : ''}
                      </label>
                      <input
                        type="password"
                        className="input-field"
                        value={sysConfig.smtpPass || ''}
                        onChange={(e) =>
                          setSysConfig({ ...sysConfig, smtpPass: e.target.value })
                        }
                        placeholder="输入邮箱 SMTP 授权码"
                      />
                    </div>
                    <div className="form-field">
                      <label className="form-label">发件人显示邮箱（留空则同登录账号）</label>
                      <input
                        className="input-field"
                        value={sysConfig.smtpFrom}
                        onChange={(e) =>
                          setSysConfig({ ...sysConfig, smtpFrom: e.target.value })
                        }
                        placeholder="默认与 SMTP 登录账号一致"
                      />
                    </div>
                  </div>

                  <div
                    style={{
                      padding: 12,
                      borderRadius: 10,
                      background: 'var(--bg-subtle)',
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      gap: 10,
                    }}
                  >
                    <input
                      type="email"
                      className="input-field"
                      style={{ maxWidth: 280 }}
                      value={testEmailTo}
                      onChange={(e) => setTestEmailTo(e.target.value)}
                      placeholder="输入用于接收测试邮件的邮箱"
                    />
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={testingSmtp || !testEmailTo.includes('@')}
                      onClick={handleSendTestEmail}
                    >
                      <Send size={13} /> {testingSmtp ? '正在发送测试邮件...' : '发送测试邮件'}
                    </button>
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      可先点击测试验证连通性，再点击下方保存配置
                    </span>
                  </div>
                </div>

                <div>
                  <button type="submit" className="btn btn-primary" disabled={savingCfg}>
                    <CheckCircle2 size={15} /> {savingCfg ? '保存中...' : '保存全部策略与邮件配置'}
                  </button>
                </div>
              </form>
            )}

            {/* TAB 4: MULTI-END API & WECHAT KEYS (SUPER ADMIN ONLY) */}
            {activeTab === 'integrations' && sysConfig && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <h3 style={{ margin: 0, fontSize: 16 }}>
                    多端同步接口参数（仅超级管理员后台可见，已从公开前端隐藏）
                  </h3>
                  <div
                    style={{
                      fontSize: 13,
                      color: 'var(--text-secondary)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <div>
                      <strong>API 根地址：</strong>
                      <code style={{ marginLeft: 8, padding: '2px 8px', background: 'var(--bg-subtle)', borderRadius: 4 }}>
                        {apiOrigin}/api/v1
                      </code>
                    </div>
                    <div>
                      <strong>增量拉取：</strong> <code>GET /api/v1/sync/pull?since=&lt;timestamp_ms&gt;</code>
                    </div>
                    <div>
                      <strong>增量推送：</strong> <code>POST /api/v1/sync/push</code>
                    </div>
                    <div>
                      <strong>媒体去重上传：</strong> <code>POST /api/v1/media/upload</code>
                    </div>
                    <div>
                      <strong>微信小程序登录：</strong> <code>POST /api/v1/auth/wechat</code>
                    </div>
                    {currentJwt && (
                      <div style={{ marginTop: 4 }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => {
                            navigator.clipboard?.writeText(currentJwt);
                            showNotice('已复制当前管理员账号 Bearer Token');
                          }}
                        >
                          <Copy size={13} /> 复制当前管理员 Bearer Token
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <form
                  onSubmit={handleSaveConfig}
                  className="surface-card"
                  style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
                >
                  <h3 style={{ margin: 0, fontSize: 16 }}>微信小程序一键登录密钥配置</h3>
                  <div className="form-grid">
                    <div className="form-field">
                      <label className="form-label">微信小程序 AppID</label>
                      <input
                        className="input-field"
                        value={sysConfig.wxAppId}
                        onChange={(e) =>
                          setSysConfig({ ...sysConfig, wxAppId: e.target.value })
                        }
                        placeholder="wx..."
                      />
                    </div>
                    <div className="form-field">
                      <label className="form-label">
                        微信小程序 AppSecret {sysConfig.wxSecretSet ? '（已配置）' : ''}
                      </label>
                      <input
                        type="password"
                        className="input-field"
                        value={sysConfig.wxSecret || ''}
                        onChange={(e) =>
                          setSysConfig({ ...sysConfig, wxSecret: e.target.value })
                        }
                        placeholder="输入小程序密钥"
                      />
                    </div>
                  </div>
                  <div>
                    <button type="submit" className="btn btn-primary" disabled={savingCfg}>
                      <CheckCircle2 size={14} /> 保存小程序密钥配置
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        )}
      </main>

      {/* CREATE USER MODAL */}
      {showCreateUser && (
        <div className="modal-backdrop" onClick={() => setShowCreateUser(false)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>手动新建用户账号</h3>
              <button className="icon-btn" onClick={() => setShowCreateUser(false)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleCreateUserSubmit} className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="form-grid">
                <div className="form-field">
                  <label className="form-label">用户名 *</label>
                  <input
                    className="input-field"
                    value={newUname}
                    onChange={(e) => setNewUname(e.target.value)}
                    required
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">显示昵称</label>
                  <input
                    className="input-field"
                    value={newNick}
                    onChange={(e) => setNewNick(e.target.value)}
                  />
                </div>
              </div>
              <div className="form-field">
                <label className="form-label">绑定安全邮箱</label>
                <input
                  type="email"
                  className="input-field"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="name@example.com"
                />
              </div>
              <div className="form-grid">
                <div className="form-field">
                  <label className="form-label">初始登录密码 *（至少 6 位）</label>
                  <input
                    type="password"
                    className="input-field"
                    value={newPass}
                    onChange={(e) => setNewPass(e.target.value)}
                    minLength={6}
                    required
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">角色权限</label>
                  <select
                    className="select-field"
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as 'user' | 'super_admin')}
                  >
                    <option value="user">普通用户</option>
                    <option value="super_admin">超级管理员</option>
                  </select>
                </div>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={newEmailVer}
                  onChange={(e) => setNewEmailVer(e.target.checked)}
                />
                将该邮箱标记为已验证（允许直接用于找回密码）
              </label>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
                <button type="button" className="btn" onClick={() => setShowCreateUser(false)}>
                  取消
                </button>
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  <Plus size={14} /> 创建账号
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT USER / RESET PASSWORD MODAL */}
      {editingUser && (
        <div className="modal-backdrop" onClick={() => setEditingUser(null)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>编辑用户 @{editingUser.username}</h3>
              <button className="icon-btn" onClick={() => setEditingUser(null)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleUpdateUserSubmit} className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="form-grid">
                <div className="form-field">
                  <label className="form-label">显示昵称</label>
                  <input
                    className="input-field"
                    value={editNick}
                    onChange={(e) => setEditNick(e.target.value)}
                    required
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">绑定邮箱</label>
                  <input
                    type="email"
                    className="input-field"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    placeholder="未绑定"
                  />
                </div>
              </div>

              <div className="form-grid">
                <div className="form-field">
                  <label className="form-label">角色权限</label>
                  <select
                    className="select-field"
                    value={editRole}
                    onChange={(e) => setEditRole(e.target.value as 'user' | 'super_admin')}
                    disabled={editingUser.id === adminUser?.id}
                  >
                    <option value="user">普通用户</option>
                    <option value="super_admin">超级管理员</option>
                  </select>
                </div>
                <div className="form-field">
                  <label className="form-label">账号状态</label>
                  <select
                    className="select-field"
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as 'active' | 'disabled')}
                    disabled={editingUser.id === adminUser?.id}
                  >
                    <option value="active">正常启用</option>
                    <option value="disabled">禁用封停</option>
                  </select>
                </div>
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={editEmailVer}
                  onChange={(e) => setEditEmailVer(e.target.checked)}
                />
                邮箱已验证
              </label>

              <div className="form-field">
                <label className="form-label">
                  <KeyRound size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                  强制重置登录密码（留空则不修改原密码）
                </label>
                <input
                  type="password"
                  className="input-field"
                  value={editNewPass}
                  onChange={(e) => setEditNewPass(e.target.value)}
                  placeholder="输入至少 6 位新密码"
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
                <button type="button" className="btn" onClick={() => setEditingUser(null)}>
                  取消
                </button>
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  保存更改
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
