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
  Moon,
  Package,
  Plus,
  ScanLine,
  Settings,
  ShieldCheck,
  Snowflake,
  Sparkles,
  Sun,
  Wallet,
} from 'lucide-react';
import { WorkbenchProvider, useWorkbench } from './store/WorkbenchContext';
import { GoodsWorkbench } from './components/GoodsWorkbench';
import { SubscriptionsWorkbench } from './components/SubscriptionsWorkbench';
import { LifeFlowWorkbench, LifeFlowSubTab } from './components/LifeFlowWorkbench';
import { ReportsAndAiWorkbench, ReportSubTab } from './components/ReportsAndAiWorkbench';
import { SystemSettingsWorkbench, SystemSubTab } from './components/SystemSettingsWorkbench';
import { QuickActionType, QuickAddCommandModal } from './components/QuickAddCommandModal';
import { OcrImportModal } from './components/OcrImportModal';
import { GoodsEditorModal } from './components/GoodsEditorAndModals';
import { AccountSyncModal } from './components/AccountSyncModal';

type PrimarySection =
  | 'goods'
  | 'wall'
  | 'subs'
  | 'subs_calendar'
  | 'lifeflow'
  | 'reports'
  | 'settings';

const WorkbenchShell: React.FC = () => {
  const {
    activeGoods,
    activeSubscriptions,
    valueRecords,
    seedItems,
    reminders,
    settings,
    toasts,
    syncStatus,
    dbEngine,
    currentUser,
    isAuthenticated,
    updateSettings,
    createBackupDownload,
  } = useWorkbench();

  const [section, setSection] = useState<PrimarySection>('goods');
  const [lifeTab, setLifeTab] = useState<LifeFlowSubTab>('overview');
  const [reportTab, setReportTab] = useState<ReportSubTab>('overview');
  const [systemTab, setSystemTab] = useState<SystemSubTab>('preferences');

  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [showOcrModal, setShowOcrModal] = useState(false);
  const [showQuickGoodsEditor, setShowQuickGoodsEditor] = useState(false);
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [backupBannerDismissed, setBackupBannerDismissed] = useState(false);

  // Global Cmd/Ctrl + K shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowQuickAdd((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleQuickAction = (act: QuickActionType) => {
    switch (act) {
      case 'manual_goods':
        setShowQuickGoodsEditor(true);
        break;
      case 'ocr_goods':
        setShowOcrModal(true);
        break;
      case 'new_sub':
        setSection('subs');
        break;
      case 'value_record':
        setSection('lifeflow');
        setLifeTab('ledger');
        break;
      case 'cooling':
      case 'seed':
        setSection('lifeflow');
        setLifeTab('cooling');
        break;
      case 'time':
        setSection('lifeflow');
        setLifeTab('time');
        break;
      case 'mood':
        setSection('lifeflow');
        setLifeTab('mood');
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
      subtitle: '记录拥有与陪伴，把买回来的成本摊进每一天与每一次真实使用',
    },
    wall: {
      title: '置物墙展览馆',
      subtitle: '自由拖拽、缩放与旋转布置你的桌面装备与私藏全家福',
    },
    subs: {
      title: '周期订阅与永久买断',
      subtitle: '分币种独立管理持续付费服务、试用期提醒与逐笔账单核对',
    },
    subs_calendar: {
      title: '订阅续费日历',
      subtitle: '按月鸟瞰近期续费账期与试用转付费关键节点',
    },
    lifeflow: {
      title: '生活流工作台',
      subtitle: '价值账本 (归/需/否 · 核/睡/幸)、购物冷静池、时间切片与情绪树洞',
    },
    reports: {
      title: '数据报表与 AI 深度复盘',
      subtitle: '12个月净值趋势、11项消费灵魂画像与脱敏自选数据 AI 对话',
    },
    settings: {
      title: '管理、备份与使用指南',
      subtitle: '分类与多币种汇率、统一提醒中心、.aiji/.guifou 备份恢复与 27 章完整说明',
    },
  };

  const activeCoolingCount = seedItems.filter((s) => s.status === 'cooling').length;
  const activeReminderCount = reminders.filter((r) => r.enabled).length;

  return (
    <div className="workbench-shell">
      {/* Left Desktop Sidebar Rail */}
      <aside className="sidebar-rail">
        <div className="brand-header">
          <div className="brand-identity">
            <div className="brand-seal">
              Ai<span>记</span>
            </div>
            <div className="brand-titles">
              <h1>Ai 记 · Aiji</h1>
              <p>物有所归，时有所记</p>
            </div>
          </div>
        </div>

        <button
          id="btn-global-quick-add"
          type="button"
          className="quick-create-trigger"
          onClick={() => setShowQuickAdd(true)}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <Plus size={16} /> 快速记录
          </span>
          <span className="kbd-hint">⌘K</span>
        </button>

        <nav className="nav-scroll" aria-label="主导航">
          <div className="nav-group-label">资产与数字订阅</div>
          <button
            id="nav-goods"
            type="button"
            className={`nav-item-btn ${section === 'goods' ? 'active' : ''}`}
            onClick={() => setSection('goods')}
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
            onClick={() => setSection('wall')}
          >
            <span className="nav-item-left">
              <Frame size={16} /> 置物墙展览
            </span>
          </button>

          <button
            id="nav-subs"
            type="button"
            className={`nav-item-btn ${section === 'subs' ? 'active' : ''}`}
            onClick={() => setSection('subs')}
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
            onClick={() => setSection('subs_calendar')}
          >
            <span className="nav-item-left">
              <Calendar size={16} /> 订阅日历
            </span>
          </button>

          <div className="nav-group-label">生活流与欲望管理</div>
          <button
            id="nav-lifeflow-overview"
            type="button"
            className={`nav-item-btn ${
              section === 'lifeflow' && lifeTab === 'overview' ? 'active' : ''
            }`}
            onClick={() => {
              setSection('lifeflow');
              setLifeTab('overview');
            }}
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
            onClick={() => {
              setSection('lifeflow');
              setLifeTab('ledger');
            }}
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
            onClick={() => {
              setSection('lifeflow');
              setLifeTab('cooling');
            }}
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
            onClick={() => {
              setSection('lifeflow');
              setLifeTab('time');
            }}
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
            onClick={() => {
              setSection('lifeflow');
              setLifeTab('mood');
            }}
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
            onClick={() => {
              setSection('reports');
              setReportTab('overview');
            }}
          >
            <span className="nav-item-left">
              <BarChart3 size={16} /> 报表与灵魂画像
            </span>
          </button>

          <button
            id="nav-ai-chat"
            type="button"
            className={`nav-item-btn ${
              section === 'reports' && reportTab === 'ai_chat' ? 'active' : ''
            }`}
            onClick={() => {
              setSection('reports');
              setReportTab('ai_chat');
            }}
          >
            <span className="nav-item-left">
              <Bot size={16} /> 与 AI 对话复盘
            </span>
          </button>

          <div className="nav-group-label">系统、数据与指南</div>
          <button
            id="nav-reminders"
            type="button"
            className={`nav-item-btn ${
              section === 'settings' && systemTab === 'reminders' ? 'active' : ''
            }`}
            onClick={() => {
              setSection('settings');
              setSystemTab('reminders');
            }}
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
            onClick={() => {
              setSection('settings');
              setSystemTab('backup');
            }}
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
            onClick={() => {
              setSection('settings');
              setSystemTab('preferences');
            }}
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
            onClick={() => {
              setSection('settings');
              setSystemTab('guide');
            }}
          >
            <span className="nav-item-left">
              <BookOpen size={16} /> 使用指南
            </span>
          </button>
        </nav>

        <div className="sidebar-footer">
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Award size={14} /> {settings.userNickname} · <strong className="tabular">{settings.points}</strong> 分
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
        <header className="workbench-topbar">
          <div className="topbar-title-group">
            <h2>{sectionMeta[section].title}</h2>
            <span className="topbar-subtitle">{sectionMeta[section].subtitle}</span>
          </div>

          <div className="topbar-actions">
            <button
              id="btn-account-sync"
              type="button"
              className="btn btn-sm"
              onClick={() => setShowAccountModal(true)}
              title="多端数据库增量同步与私人账号管理"
            >
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  background:
                    syncStatus === 'offline'
                      ? 'var(--color-fou)'
                      : syncStatus === 'syncing'
                      ? 'var(--color-luck)'
                      : 'var(--color-gui)',
                }}
              />
              <Cloud size={14} />
              <span>
                {syncStatus === 'offline'
                  ? '离线缓存'
                  : `${(dbEngine || 'DB').toUpperCase()} · ${
                      isAuthenticated && currentUser ? `@${currentUser.username}` : '云同步'
                    }`}
              </span>
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setShowOcrModal(true)}
            >
              <ScanLine size={14} /> 订单识图
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setSection('reports');
                setReportTab('ai_chat');
              }}
            >
              <Bot size={14} /> AI 复盘
            </button>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => setShowQuickAdd(true)}
            >
              <Plus size={14} /> 快速记录
            </button>
          </div>
        </header>

        <main className="workbench-body">
          {/* Backup Reminder Banner (shown mainly when offline or beyond threshold) */}
          {needsBackupReminder && (
            <div className="backup-banner">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13 }}>
                <ShieldCheck size={17} color="var(--color-gui)" />
                <span>
                  <strong>备份一下，数据更安心：</strong>
                  {syncStatus === 'offline'
                    ? '当前处于浏览器离线缓存模式，建议定期导出 .aiji 备份文件。'
                    : `数据已实时持久化在服务端 ${(dbEngine || 'SQL').toUpperCase()} 数据库，仍建议定期导出一份离线 .aiji 备份包留存。`}
                </span>
              </div>
              <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => createBackupDownload('aiji')}
                >
                  立即导出备份
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() => setBackupBannerDismissed(true)}
                >
                  本次关闭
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

          {section === 'subs' && <SubscriptionsWorkbench initialCalendarMode={false} />}
          {section === 'subs_calendar' && <SubscriptionsWorkbench initialCalendarMode={true} />}

          {section === 'lifeflow' && (
            <LifeFlowWorkbench
              activeSubTab={lifeTab}
              onChangeSubTab={(t) => setLifeTab(t)}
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

      {/* Responsive Mobile Bottom Bar */}
      <nav className="mobile-bottom-nav" aria-label="移动端底部导航">
        <button
          type="button"
          className={`btn-ghost ${section === 'goods' ? 'active' : ''}`}
          style={{ border: 'none', display: 'flex', flexDirection: 'column', alignItems: 'center', fontSize: 11 }}
          onClick={() => setSection('goods')}
        >
          <Package size={18} />
          <span>物品</span>
        </button>
        <button
          type="button"
          className={`btn-ghost ${section === 'subs' ? 'active' : ''}`}
          style={{ border: 'none', display: 'flex', flexDirection: 'column', alignItems: 'center', fontSize: 11 }}
          onClick={() => setSection('subs')}
        >
          <CreditCard size={18} />
          <span>订阅</span>
        </button>
        <button
          type="button"
          className="btn btn-primary"
          style={{ borderRadius: '50%', width: 42, height: 42, padding: 0 }}
          onClick={() => setShowQuickAdd(true)}
          aria-label="快速记录"
        >
          <Plus size={20} />
        </button>
        <button
          type="button"
          className={`btn-ghost ${section === 'lifeflow' ? 'active' : ''}`}
          style={{ border: 'none', display: 'flex', flexDirection: 'column', alignItems: 'center', fontSize: 11 }}
          onClick={() => setSection('lifeflow')}
        >
          <Sparkles size={18} />
          <span>生活流</span>
        </button>
        <button
          type="button"
          className={`btn-ghost ${section === 'reports' ? 'active' : ''}`}
          style={{ border: 'none', display: 'flex', flexDirection: 'column', alignItems: 'center', fontSize: 11 }}
          onClick={() => setSection('reports')}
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
        <AccountSyncModal onClose={() => setShowAccountModal(false)} />
      )}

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
