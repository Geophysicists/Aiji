import React, { useEffect, useState } from 'react';
import {
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Bot,
  Calendar,
  Clock,
  Cloud,
  CreditCard,
  Database,
  Frame,
  Heart,
  Landmark,
  Menu,
  Moon,
  Package,
  Plus,
  ScanLine,
  Settings,
  Shield,
  ShieldCheck,
  Snowflake,
  Sparkles,
  Sun,
  Wallet,
  X,
} from 'lucide-react';
import { WealthAccountKind } from './types/models';
import { WorkbenchProvider, useWorkbench } from './store/WorkbenchContext';
import { GoodsWorkbench } from './components/GoodsWorkbench';
import { SubscriptionsWorkbench } from './components/SubscriptionsWorkbench';
import { WealthWorkbench } from './components/WealthWorkbench';
import { LifeFlowWorkbench, LifeFlowSubTab } from './components/LifeFlowWorkbench';
import { ReportsAndAiWorkbench, ReportSubTab } from './components/ReportsAndAiWorkbench';
import { SystemSettingsWorkbench, SystemSubTab } from './components/SystemSettingsWorkbench';
import { QuickActionType, QuickAddCommandModal } from './components/QuickAddCommandModal';
import { OcrImportModal } from './components/OcrImportModal';
import { GoodsEditorModal } from './components/GoodsEditorAndModals';
import { AccountSyncModal } from './components/AccountSyncModal';
import { AdminConsolePage } from './components/AdminConsolePage';
import { GuestEditPromptModal } from './components/GuestEditPromptModal';
import {
  E2EEDrillModal,
  E2EERecoveryKitModal,
  E2EERedMarqueeBar,
  E2EEUnlockGate,
  EncryptionSecurityModal,
} from './components/EncryptionSecurityModal';

type PrimarySection =
  | 'goods'
  | 'wall'
  | 'wealth'
  | 'subs'
  | 'subs_calendar'
  | 'lifeflow'
  | 'reports'
  | 'settings';

function isAdminPath(pathname: string): boolean {
  return pathname === '/admin' || pathname.startsWith('/admin/');
}

const WorkbenchShell: React.FC = () => {
  const {
    activeGoods,
    activeSubscriptions,
    activeWealthAccounts,
    valueRecords,
    seedItems,
    reminders,
    settings,
    toasts,
    isBootstrapping,
    bootstrapError,
    pendingWriteCount,
    lastWriteError,
    retryPendingWrites,
    syncStatus,
    currentUser,
    isAuthenticated,
    requireLoginGate,
    encryptionStatus,
    e2eeLocked,
    openEncryptionModal,
    reloadSession,
    updateSettings,
    createBackupDownload,
  } = useWorkbench();

  const [inAdminRoute, setInAdminRoute] = useState<boolean>(() =>
    typeof window !== 'undefined' ? isAdminPath(window.location.pathname) : false
  );

  useEffect(() => {
    const onPop = () => {
      setInAdminRoute(isAdminPath(window.location.pathname));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const openAdminPage = () => {
    window.history.pushState({}, '', '/admin');
    setInAdminRoute(true);
  };

  const leaveAdminPage = () => {
    window.history.pushState({}, '', '/');
    setInAdminRoute(false);
    reloadSession();
  };

  const [section, setSection] = useState<PrimarySection>('goods');
  const [lifeTab, setLifeTab] = useState<LifeFlowSubTab>('overview');
  const [reportTab, setReportTab] = useState<ReportSubTab>('overview');
  const [systemTab, setSystemTab] = useState<SystemSubTab>('preferences');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [showOcrModal, setShowOcrModal] = useState(false);
  const [showQuickGoodsEditor, setShowQuickGoodsEditor] = useState(false);
  const [quickWealthKind, setQuickWealthKind] = useState<WealthAccountKind | null>(null);
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [accountModalMode, setAccountModalMode] = useState<'login' | 'register'>('login');
  const [backupBannerDismissed, setBackupBannerDismissed] = useState(false);

  // Global Cmd/Ctrl + K shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        inAdminRoute ||
        requireLoginGate ||
        e2eeLocked ||
        isBootstrapping ||
        Boolean(bootstrapError)
      ) {
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowQuickAdd((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inAdminRoute, requireLoginGate, e2eeLocked, isBootstrapping, bootstrapError]);

  if (inAdminRoute) {
    return (
      <AdminConsolePage
        onBackToWorkbench={leaveAdminPage}
        onSessionChanged={reloadSession}
      />
    );
  }

  if (isBootstrapping) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'var(--bg-canvas)',
          padding: 24,
        }}
      >
        <div
          className="surface-card"
          style={{
            maxWidth: 400,
            width: '100%',
            padding: 28,
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <Database size={28} color="var(--accent-primary)" />
          <div style={{ fontWeight: 700, fontSize: 16 }}>正在直连云端数据库...</div>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
            正在从服务端数据库实时读取最新账本数据，不使用浏览器缓存副本。
          </div>
        </div>
      </div>
    );
  }

  if (bootstrapError) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'var(--bg-canvas)',
          padding: 24,
        }}
      >
        <div
          className="surface-card"
          style={{
            maxWidth: 440,
            width: '100%',
            padding: 28,
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 14,
          }}
        >
          <Database size={30} color="var(--color-fou)" />
          <div style={{ fontWeight: 700, fontSize: 17 }}>暂时无法连接云端数据库</div>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.65 }}>
            为防止浏览器离线编辑导致未同步数据丢失，系统已禁用浏览器本地缓存模式，待数据库连接恢复后再安全读写（错误详情：{bootstrapError}）。
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => reloadSession()}
          >
            重新连接云端数据库
          </button>
        </div>
      </div>
    );
  }

  if (requireLoginGate && !isAuthenticated) {
    return (
      <>
        <AccountSyncModal standalone onOpenAdmin={openAdminPage} />
        <div className="toast-container">
          {toasts.map((t) => (
            <div key={t.id} className={`toast-pill ${t.type}`}>
              {t.text}
            </div>
          ))}
        </div>
      </>
    );
  }

  if (isAuthenticated && encryptionStatus.mode === 'e2ee' && e2eeLocked) {
    return (
      <>
        <E2EEUnlockGate />
        <E2EERecoveryKitModal />
        <div className="toast-container">
          {toasts.map((t) => (
            <div key={t.id} className={`toast-pill ${t.type}`}>
              {t.text}
            </div>
          ))}
        </div>
      </>
    );
  }

  const navigateTo = (
    nextSection: PrimarySection,
    opts?: { life?: LifeFlowSubTab; report?: ReportSubTab; system?: SystemSubTab }
  ) => {
    setSection(nextSection);
    if (opts?.life) setLifeTab(opts.life);
    if (opts?.report) setReportTab(opts.report);
    if (opts?.system) setSystemTab(opts.system);
    setMobileMenuOpen(false);
  };

  const handleQuickAction = (act: QuickActionType) => {
    switch (act) {
      case 'manual_goods':
        setShowQuickGoodsEditor(true);
        break;
      case 'ocr_goods':
        setShowOcrModal(true);
        break;
      case 'new_wealth':
        setQuickWealthKind('investment');
        navigateTo('wealth');
        break;
      case 'new_sub':
        navigateTo('subs');
        break;
      case 'value_record':
        navigateTo('lifeflow', { life: 'ledger' });
        break;
      case 'cooling':
      case 'seed':
        navigateTo('lifeflow', { life: 'cooling' });
        break;
      case 'time':
        navigateTo('lifeflow', { life: 'time' });
        break;
      case 'mood':
        navigateTo('lifeflow', { life: 'mood' });
        break;
    }
  };

  // Backup threshold check
  const needsBackupReminder =
    !backupBannerDismissed &&
    settings.backupReminderDays > 0 &&
    (!settings.lastBackupAt ||
      Date.now() - settings.lastBackupAt > settings.backupReminderDays * 86400000);

  const sectionMeta: Record<PrimarySection, { title: string; subtitle: string }> = {
    goods: {
      title: '物品资产库',
      subtitle: '量化持有与陪伴周期，将入手成本平摊到每一天与每一次真实使用',
    },
    wall: {
      title: '置物墙展览馆',
      subtitle: '支持触屏与鼠标自由拖拽、缩放与旋转陈列你的桌面装备与私藏器物',
    },
    wealth: {
      title: '财富账户与负债管理',
      subtitle: '统筹理财资金、信用账户与待还贷款分期，打卡还款自动同步价值账本锁定类目',
    },
    subs: {
      title: '周期订阅与永久买断',
      subtitle: '分币种独立管理持续付费契约、试用期提醒与逐笔账单核对',
    },
    subs_calendar: {
      title: '订阅续费日历',
      subtitle: '按月鸟瞰近期续费账期与试用转付费关键节点',
    },
    lifeflow: {
      title: '生活流工作台',
      subtitle: '价值账本（支持日常支出与还贷支出独立筛选）、购物冷静池、时间切片与情绪树洞',
    },
    reports: {
      title: '数据报表与 AI 深度复盘',
      subtitle: '个人资产负债净值、日常/还贷支出报表、11项量化洞察与自选数据 AI 对话',
    },
    settings: {
      title: '系统设置、备份与手册',
      subtitle: '分类与多币种汇率、统一提醒中心、.aiji 离线备份恢复与官方使用手册',
    },
  };

  const activeCoolingCount = seedItems.filter((s) => s.status === 'cooling').length;
  const activeReminderCount = reminders.filter((r) => r.enabled).length;

  return (
    <div className="workbench-shell">
      {/* Mobile Slide-Over Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          className="mobile-drawer-backdrop"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Left Desktop Sidebar / Mobile Drawer Rail */}
      <aside className={`sidebar-rail ${mobileMenuOpen ? 'mobile-open' : ''}`}>
        <div className="brand-header">
          <div className="brand-identity">
            <div className="brand-seal">
              Ai<span>记</span>
            </div>
            <div className="brand-titles">
              <h1>Ai 记 · Aiji</h1>
              <p>心中有数，岁月有记</p>
            </div>
          </div>
          <button
            type="button"
            className="icon-btn mobile-drawer-close"
            style={{ width: 30, height: 30 }}
            onClick={() => setMobileMenuOpen(false)}
            aria-label="关闭菜单"
          >
            <X size={16} />
          </button>
        </div>

        <button
          id="btn-global-quick-add"
          type="button"
          className="quick-create-trigger"
          onClick={() => {
            setMobileMenuOpen(false);
            setShowQuickAdd(true);
          }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <Plus size={16} /> 快速记录
          </span>
          <span className="kbd-hint desktop-only">⌘K</span>
        </button>

        <nav className="nav-scroll" aria-label="主导航">
          <div className="nav-group-label">资产、财富与订阅</div>
          <button
            id="nav-goods"
            type="button"
            className={`nav-item-btn ${section === 'goods' ? 'active' : ''}`}
            onClick={() => navigateTo('goods')}
          >
            <span className="nav-item-left">
              <Package size={16} /> 物品资产库
            </span>
            <span className="nav-badge">{activeGoods.length}</span>
          </button>

          <button
            id="nav-wall"
            type="button"
            className={`nav-item-btn ${section === 'wall' ? 'active' : ''}`}
            onClick={() => navigateTo('wall')}
          >
            <span className="nav-item-left">
              <Frame size={16} /> 置物墙展览
            </span>
          </button>

          <button
            id="nav-wealth"
            type="button"
            className={`nav-item-btn ${section === 'wealth' ? 'active' : ''}`}
            onClick={() => navigateTo('wealth')}
          >
            <span className="nav-item-left">
              <Landmark size={16} /> 财富账户
            </span>
            <span className="nav-badge">{activeWealthAccounts.length}</span>
          </button>

          <button
            id="nav-subs"
            type="button"
            className={`nav-item-btn ${section === 'subs' ? 'active' : ''}`}
            onClick={() => navigateTo('subs')}
          >
            <span className="nav-item-left">
              <CreditCard size={16} /> 订阅与买断
            </span>
            <span className="nav-badge">{activeSubscriptions.length}</span>
          </button>

          <button
            id="nav-subs-calendar"
            type="button"
            className={`nav-item-btn ${section === 'subs_calendar' ? 'active' : ''}`}
            onClick={() => navigateTo('subs_calendar')}
          >
            <span className="nav-item-left">
              <Calendar size={16} /> 订阅日历
            </span>
          </button>

          <div className="nav-group-label">生活流与理性决策</div>
          <button
            id="nav-lifeflow-overview"
            type="button"
            className={`nav-item-btn ${
              section === 'lifeflow' && lifeTab === 'overview' ? 'active' : ''
            }`}
            onClick={() => navigateTo('lifeflow', { life: 'overview' })}
          >
            <span className="nav-item-left">
              <Sparkles size={16} /> 生活流时间线
            </span>
          </button>

          <button
            id="nav-lifeflow-ledger"
            type="button"
            className={`nav-item-btn ${
              section === 'lifeflow' && lifeTab === 'ledger' ? 'active' : ''
            }`}
            onClick={() => navigateTo('lifeflow', { life: 'ledger' })}
          >
            <span className="nav-item-left">
              <Wallet size={16} /> 价值账本
            </span>
            <span className="nav-badge">{valueRecords.length}</span>
          </button>

          <button
            id="nav-lifeflow-cooling"
            type="button"
            className={`nav-item-btn ${
              section === 'lifeflow' && lifeTab === 'cooling' ? 'active' : ''
            }`}
            onClick={() => navigateTo('lifeflow', { life: 'cooling' })}
          >
            <span className="nav-item-left">
              <Snowflake size={16} /> 冷静池 & 种草
            </span>
            {activeCoolingCount > 0 && <span className="nav-badge">{activeCoolingCount}</span>}
          </button>

          <button
            id="nav-lifeflow-time"
            type="button"
            className={`nav-item-btn ${
              section === 'lifeflow' && lifeTab === 'time' ? 'active' : ''
            }`}
            onClick={() => navigateTo('lifeflow', { life: 'time' })}
          >
            <span className="nav-item-left">
              <Clock size={16} /> 时间切片
            </span>
          </button>

          <button
            id="nav-lifeflow-mood"
            type="button"
            className={`nav-item-btn ${
              section === 'lifeflow' && lifeTab === 'mood' ? 'active' : ''
            }`}
            onClick={() => navigateTo('lifeflow', { life: 'mood' })}
          >
            <span className="nav-item-left">
              <Heart size={16} /> 情绪树洞
            </span>
          </button>

          <div className="nav-group-label">分析报表与 AI 复盘</div>
          <button
            id="nav-reports"
            type="button"
            className={`nav-item-btn ${
              section === 'reports' && reportTab !== 'ai_chat' ? 'active' : ''
            }`}
            onClick={() => navigateTo('reports', { report: 'overview' })}
          >
            <span className="nav-item-left">
              <BarChart3 size={16} /> 报表与消费洞察
            </span>
          </button>

          <button
            id="nav-ai-chat"
            type="button"
            className={`nav-item-btn ${
              section === 'reports' && reportTab === 'ai_chat' ? 'active' : ''
            }`}
            onClick={() => navigateTo('reports', { report: 'ai_chat' })}
          >
            <span className="nav-item-left">
              <Bot size={16} /> 与 AI 对话复盘
            </span>
          </button>

          <div className="nav-group-label">系统、数据与手册</div>
          <button
            id="nav-reminders"
            type="button"
            className={`nav-item-btn ${
              section === 'settings' && systemTab === 'reminders' ? 'active' : ''
            }`}
            onClick={() => navigateTo('settings', { system: 'reminders' })}
          >
            <span className="nav-item-left">
              <Bell size={16} /> 提醒管理
            </span>
            {activeReminderCount > 0 && <span className="nav-badge">{activeReminderCount}</span>}
          </button>

          <button
            id="nav-backup"
            type="button"
            className={`nav-item-btn ${
              section === 'settings' && systemTab === 'backup' ? 'active' : ''
            }`}
            onClick={() => navigateTo('settings', { system: 'backup' })}
          >
            <span className="nav-item-left">
              <Database size={16} /> 数据备份恢复
            </span>
          </button>

          <button
            id="nav-settings"
            type="button"
            className={`nav-item-btn ${
              section === 'settings' &&
              systemTab !== 'reminders' &&
              systemTab !== 'backup' &&
              systemTab !== 'guide'
                ? 'active'
                : ''
            }`}
            onClick={() => navigateTo('settings', { system: 'preferences' })}
          >
            <span className="nav-item-left">
              <Settings size={16} /> 偏好与多币种设置
            </span>
          </button>

          <button
            id="nav-guide"
            type="button"
            className={`nav-item-btn ${
              section === 'settings' && systemTab === 'guide' ? 'active' : ''
            }`}
            onClick={() => navigateTo('settings', { system: 'guide' })}
          >
            <span className="nav-item-left">
              <BookOpen size={16} /> 官方使用手册
            </span>
          </button>

          {isAuthenticated && currentUser?.role === 'super_admin' && (
            <button
              id="nav-super-admin"
              type="button"
              className="nav-item-btn"
              onClick={() => {
                setMobileMenuOpen(false);
                openAdminPage();
              }}
            >
              <span className="nav-item-left" style={{ color: 'var(--accent-primary)', fontWeight: 600 }}>
                <Shield size={16} /> 后台管理系统
              </span>
            </button>
          )}
        </nav>

        <div className="sidebar-footer">
          <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
            <Award size={14} />{' '}
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {settings.userNickname}
            </span>{' '}
            · <strong className="tabular">{settings.points}</strong> 分
          </span>
          <button
            type="button"
            className="icon-btn"
            style={{ width: 28, height: 28 }}
            title="切换浅色 / 深色主题"
            onClick={() =>
              updateSettings({
                themeMode: settings.themeMode === 'dark' ? 'light' : 'dark',
              })
            }
          >
            {settings.themeMode === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
          </button>
        </div>
      </aside>

      {/* Main Workbench Area */}
      <div className="workbench-main">
        <E2EERedMarqueeBar />

        <header className="workbench-topbar">
          <div className="topbar-title-group">
            <button
              type="button"
              className="icon-btn mobile-menu-btn"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="打开导航菜单"
            >
              <Menu size={17} />
            </button>
            <h2>{sectionMeta[section].title}</h2>
            <span className="topbar-subtitle">{sectionMeta[section].subtitle}</span>
          </div>

          <div className="topbar-actions">
            {isAuthenticated && (
              <button
                id="btn-encryption-security"
                type="button"
                className="btn btn-sm"
                style={
                  encryptionStatus.mode === 'e2ee'
                    ? {
                        borderColor: 'rgba(220, 38, 38, 0.45)',
                        background: 'rgba(220, 38, 38, 0.08)',
                        color: '#dc2626',
                        fontWeight: 650,
                      }
                    : undefined
                }
                onClick={() => openEncryptionModal('overview')}
                title="数据加密方案与零知识安全中心（方案一 / 方案二并存自选）"
              >
                <ShieldCheck
                  size={14}
                  color={encryptionStatus.mode === 'e2ee' ? '#dc2626' : 'var(--color-gui)'}
                />
                <span>{encryptionStatus.mode === 'e2ee' ? '方案二 E2EE' : '方案一加密'}</span>
              </button>
            )}
            <button
              id="btn-account-sync"
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setAccountModalMode('login');
                setShowAccountModal(true);
              }}
              title="云端数据库直连状态与私人账号空间"
            >
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  flexShrink: 0,
                  background:
                    syncStatus === 'offline' || Boolean(lastWriteError)
                      ? 'var(--color-fou)'
                      : !isAuthenticated || syncStatus === 'syncing' || pendingWriteCount > 0
                      ? 'var(--color-luck)'
                      : 'var(--color-gui)',
                }}
              />
              <Cloud size={14} />
              <span>
                {pendingWriteCount > 0 && lastWriteError
                  ? `待重试入库(${pendingWriteCount})`
                  : pendingWriteCount > 0 || syncStatus === 'syncing'
                  ? '写入库中...'
                  : syncStatus === 'offline'
                  ? '连接异常'
                  : isAuthenticated && currentUser
                  ? `@${currentUser.username}`
                  : '未登录 · 只读'}
              </span>
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setShowOcrModal(true)}
              title="电商订单截图批量 OCR 识图入库"
            >
              <ScanLine size={14} /> <span>识图</span>
            </button>
            <button
              type="button"
              className="icon-btn mobile-menu-btn"
              style={{ display: 'none' }}
              title="系统设置"
              onClick={() => navigateTo('settings')}
            >
              <Settings size={15} />
            </button>
            <button
              type="button"
              className="btn btn-sm desktop-only"
              onClick={() => navigateTo('reports', { report: 'ai_chat' })}
            >
              <Bot size={14} /> AI 复盘
            </button>
            <button
              type="button"
              className="btn btn-sm btn-primary desktop-only"
              onClick={() => setShowQuickAdd(true)}
            >
              <Plus size={14} /> 快速记录
            </button>
          </div>
        </header>

        <main className="workbench-body">
          {/* Uncommitted Database Write Guard Banner */}
          {pendingWriteCount > 0 && lastWriteError && (
            <div
              className="backup-banner"
              style={{
                borderColor: 'var(--color-fou)',
                background: 'rgba(220, 38, 38, 0.08)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13 }}>
                <Database size={17} color="var(--color-fou)" style={{ flexShrink: 0 }} />
                <span>
                  <strong style={{ color: 'var(--color-fou)' }}>
                    有 {pendingWriteCount} 项修改尚未写入云端数据库：
                  </strong>
                  系统不使用浏览器缓存兜底，已在当前页面内存中保留你的修改并每 4 秒自动重试（原因：{lastWriteError}）。在入库成功前请勿关闭或刷新本页！
                </span>
              </div>
              <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => retryPendingWrites()}
                >
                  立即重试写入数据库
                </button>
              </div>
            </div>
          )}

          {/* Backup Reminder Banner */}
          {needsBackupReminder && (
            <div className="backup-banner">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13 }}>
                <ShieldCheck size={17} color="var(--color-gui)" style={{ flexShrink: 0 }} />
                <span>
                  <strong>定期离线备份提示：</strong>
                  数据已全部直连存储于服务端数据库中，仍建议定期导出一份离线 .aiji 快照本地留存。
                </span>
              </div>
              <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => createBackupDownload('aiji')}
                >
                  导出 .aiji 备份
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() => setBackupBannerDismissed(true)}
                >
                  稍后提醒
                </button>
              </div>
            </div>
          )}

          {section === 'goods' && (
            <GoodsWorkbench
              key="goods-standard"
              onOpenOcrModal={() => setShowOcrModal(true)}
              initialWallMode={false}
            />
          )}

          {section === 'wall' && (
            <GoodsWorkbench
              key="goods-wall"
              onOpenOcrModal={() => setShowOcrModal(true)}
              initialWallMode={true}
            />
          )}

          {section === 'wealth' && (
            <WealthWorkbench
              initialOpenKind={quickWealthKind}
              onConsumeInitialOpen={() => setQuickWealthKind(null)}
              onJumpToValueLedger={() => navigateTo('lifeflow', { life: 'ledger' })}
            />
          )}

          {section === 'subs' && <SubscriptionsWorkbench initialCalendarMode={false} />}
          {section === 'subs_calendar' && <SubscriptionsWorkbench initialCalendarMode={true} />}

          {section === 'lifeflow' && (
            <LifeFlowWorkbench
              activeSubTab={lifeTab}
              onChangeSubTab={(t) => setLifeTab(t)}
              onJumpToWealth={() => navigateTo('wealth')}
            />
          )}

          {section === 'reports' && (
            <ReportsAndAiWorkbench key={reportTab} initialTab={reportTab} />
          )}

          {section === 'settings' && (
            <SystemSettingsWorkbench key={systemTab} initialTab={systemTab} />
          )}
        </main>
      </div>

      {/* Responsive Mobile Bottom Bar (Goods, Wealth, Subs, Quick Add FAB, LifeFlow, Reports) */}
      <nav className="mobile-bottom-nav" aria-label="移动端底部导航">
        <button
          type="button"
          className={`mobile-nav-tab ${section === 'goods' || section === 'wall' ? 'active' : ''}`}
          onClick={() => navigateTo('goods')}
        >
          <Package size={18} />
          <span>物品</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-tab ${section === 'wealth' ? 'active' : ''}`}
          onClick={() => navigateTo('wealth')}
        >
          <Landmark size={18} />
          <span>财富</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-tab ${
            section === 'subs' || section === 'subs_calendar' ? 'active' : ''
          }`}
          onClick={() => navigateTo('subs')}
        >
          <CreditCard size={18} />
          <span>订阅</span>
        </button>
        <button
          type="button"
          className="mobile-nav-fab"
          onClick={() => setShowQuickAdd(true)}
          aria-label="快速记录"
        >
          <Plus size={20} />
        </button>
        <button
          type="button"
          className={`mobile-nav-tab ${section === 'lifeflow' ? 'active' : ''}`}
          onClick={() => navigateTo('lifeflow')}
        >
          <Sparkles size={18} />
          <span>生活流</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-tab ${section === 'reports' ? 'active' : ''}`}
          onClick={() => navigateTo('reports')}
        >
          <BarChart3 size={18} />
          <span>报表</span>
        </button>
      </nav>

      {/* Global Modals */}
      {showQuickAdd && (
        <QuickAddCommandModal
          onSelect={handleQuickAction}
          onClose={() => setShowQuickAdd(false)}
        />
      )}

      {showOcrModal && <OcrImportModal onClose={() => setShowOcrModal(false)} />}

      {showQuickGoodsEditor && (
        <GoodsEditorModal
          initialItem={null}
          onClose={() => setShowQuickGoodsEditor(false)}
        />
      )}

      {showAccountModal && (
        <AccountSyncModal
          initialMode={accountModalMode}
          onClose={() => setShowAccountModal(false)}
          onOpenAdmin={openAdminPage}
        />
      )}

      <EncryptionSecurityModal />
      <E2EERecoveryKitModal />
      <E2EEDrillModal />

      <GuestEditPromptModal
        onOpenRegister={() => {
          setAccountModalMode('register');
          setShowAccountModal(true);
        }}
        onOpenLogin={() => {
          setAccountModalMode('login');
          setShowAccountModal(true);
        }}
      />

      {/* Toast Notifications */}
      <div className="toast-container">
        {toasts.map((t) => (
          <div key={t.id} className={`toast-pill ${t.type}`}>
            {t.text}
          </div>
        ))}
      </div>
    </div>
  );
};

export default function App() {
  return (
    <WorkbenchProvider>
      <WorkbenchShell />
    </WorkbenchProvider>
  );
}
