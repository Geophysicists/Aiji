import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Award,
  Bell,
  BookOpen,
  Check,
  Coins,
  Database,
  Download,
  FolderKanban,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { AccentThemeId, CurrencyCode, ReminderRule } from '../types/models';
import { useWorkbench } from '../store/WorkbenchContext';
import { CURRENCIES, nextMonthlyDueISO } from '../utils/calculators';
import { USER_GUIDE_CHAPTERS } from '../data/guideContent';
import { resolveIconUrl } from '../data/iconCatalog';
import { ImagePickerAndEditorModal } from './ImagePickerAndEditorModal';
import { AiApiConfigModal } from './AiApiConfigModal';

export type SystemSubTab =
  | 'reminders'
  | 'categories_currency'
  | 'preferences'
  | 'backup'
  | 'missions'
  | 'guide';

interface Props {
  initialTab?: SystemSubTab;
}

const ACCENT_THEMES: Array<{ id: AccentThemeId; label: string; swatch: string }> = [
  { id: 'inkwell', label: '墨水井 (经典炭墨)', swatch: '#21201D' },
  { id: 'vermilion', label: '朱砂印 (东方暖红)', swatch: '#C84B31' },
  { id: 'forest', label: '松石绿 (自然清新)', swatch: '#266B56' },
  { id: 'morandi', label: '莫兰迪 (静谧灰青)', swatch: '#5B6E68' },
  { id: 'ocean', label: '深海蓝 (理性秩序)', swatch: '#23588E' },
  { id: 'custom', label: '自定义主题色', swatch: '#8C5A3C' },
];

const MISSIONS = [
  { id: 'first_goods', title: '记录第一件在用物品', desc: '开启长期主义器物陪伴之旅', pts: 50 },
  { id: 'first_wealth', title: '建立第一个财富或待还负债账户', desc: '理清个人真实资产负债表与还款节奏', pts: 50 },
  { id: 'first_sub', title: '梳理第一项周期订阅或买断软件', desc: '看清每一笔持续发生的数字支出', pts: 50 },
  { id: 'first_value', title: '记一笔值 / 需 / 耗价值账本', desc: '审视消费是否真正服务于生活', pts: 30 },
  { id: 'first_cooling', title: '把一件冲动想买的商品放入冷静池', desc: '给钱包留出 24 小时理性缓冲期', pts: 40 },
  { id: 'first_time', title: '记录一段滋养成长的时间切片', desc: '看见时间的复利投向', pts: 20 },
  { id: 'first_mood', title: '记录或封存一段当下情绪', desc: '珍藏美好感悟，翻篇无谓烦恼', pts: 20 },
  { id: 'first_backup', title: '创建并下载一份本地 .aiji 备份', desc: '养成妥善保管离线副本的习惯', pts: 70 },
  { id: 'daily_checkin', title: '今日理性生活复盘签到', desc: '花三分钟回顾物、钱与时间', pts: 20 },
];

export const SystemSettingsWorkbench: React.FC<Props> = ({ initialTab = 'preferences' }) => {
  const {
    settings,
    exchangeRates,
    goods,
    subscriptions,
    wealthAccounts,
    goodsCategories,
    reminders,
    backupSnapshots,
    encryptionStatus,
    openEncryptionModal,
    updateSettings,
    updateExchangeRate,
    refreshLiveExchangeRates,
    saveGoodsCategory,
    deleteGoodsCategory,
    reorderGoodsCategories,
    updateReminderRule,
    deleteReminderRule,
    cleanInvalidReminders,
    resyncReminders,
    claimMission,
    createBackupDownload,
    importBackupFile,
    importFromSyncCode,
    resetToDemoData,
    clearAllData,
    notify,
  } = useWorkbench();

  const [tab, setTab] = useState<SystemSubTab>(initialTab);
  const [showAiConfigModal, setShowAiConfigModal] = useState(false);

  // Category creation state
  const [newCatTitle, setNewCatTitle] = useState('');
  const [newCatIcon, setNewCatIcon] = useState('digital_1.png');
  const [showCatIconPicker, setShowCatIconPicker] = useState(false);

  // Backup & Sync state
  const [syncCodeInput, setSyncCodeInput] = useState('');

  // Guide search state
  const [guideQuery, setGuideQuery] = useState('');
  const [activeChapterId, setActiveChapterId] = useState(USER_GUIDE_CHAPTERS[0]?.id || 'ch_1');

  const filteredChapters = useMemo(() => {
    const q = guideQuery.trim().toLowerCase();
    if (!q) return USER_GUIDE_CHAPTERS;
    return USER_GUIDE_CHAPTERS.filter(
      (ch) => ch.title.toLowerCase().includes(q) || ch.body.toLowerCase().includes(q)
    );
  }, [guideQuery]);

  const currentChapter =
    filteredChapters.find((c) => c.id === activeChapterId) || filteredChapters[0];

  const resolveReminderTarget = (sourceType: ReminderRule['sourceType'], sourceId: number) => {
    if (sourceType === 'goods') {
      const g = goods.find((x) => x.id === sourceId && !x.deleteDate);
      return g ? { name: g.name, date: g.warrantyDate || '未设置日期' } : null;
    }
    if (sourceType === 'wealth') {
      const w = wealthAccounts.find((x) => x.id === sourceId && !x.deleteDate);
      if (!w) return null;
      const dateLabel =
        w.kind === 'investment'
          ? w.maturityDate || '未设置到期日'
          : w.dueDay
          ? `每月 ${w.dueDay} 日 (下期 ${nextMonthlyDueISO(w.dueDay)})`
          : '未设置还款日';
      return { name: w.name, date: dateLabel };
    }
    const s = subscriptions.find((x) => x.id === sourceId && !x.deleteDate);
    return s
      ? {
          name: s.name,
          date: s.trialEndDate || s.nextBillingDate || '未设置日期',
        }
      : null;
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="filter-toolbar" style={{ marginBottom: 0 }}>
        <div className="segmented-bar">
          <button
            type="button"
            className={`segmented-tab ${tab === 'preferences' ? 'active' : ''}`}
            onClick={() => setTab('preferences')}
          >
            <Palette size={14} /> 主题、显示与核算
          </button>
          <button
            type="button"
            className={`segmented-tab ${tab === 'categories_currency' ? 'active' : ''}`}
            onClick={() => setTab('categories_currency')}
          >
            <FolderKanban size={14} /> 分类与多币种汇率
          </button>
          <button
            type="button"
            className={`segmented-tab ${tab === 'reminders' ? 'active' : ''}`}
            onClick={() => setTab('reminders')}
          >
            <Bell size={14} /> 提醒管理 ({reminders.length})
          </button>
          <button
            type="button"
            className={`segmented-tab ${tab === 'backup' ? 'active' : ''}`}
            onClick={() => setTab('backup')}
          >
            <Database size={14} /> 数据备份恢复
          </button>
          <button
            type="button"
            className={`segmented-tab ${tab === 'missions' ? 'active' : ''}`}
            onClick={() => setTab('missions')}
          >
            <Award size={14} /> 任务与积分 ({settings.points})
          </button>
          <button
            type="button"
            className={`segmented-tab ${tab === 'guide' ? 'active' : ''}`}
            onClick={() => setTab('guide')}
          >
            <BookOpen size={14} /> 官方使用手册
          </button>
        </div>
      </div>

      {/* 1. THEME, DISPLAY & ACCOUNTING PREFERENCES */}
      {tab === 'preferences' && (
        <div className="split-2col">
          <div className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <h3 style={{ margin: 0, fontSize: 16 }}>主题配色与首页显示偏好</h3>

            <div className="form-field">
              <label className="form-label">明暗外观模式</label>
              <div className="segmented-bar" style={{ alignSelf: 'flex-start' }}>
                {(
                  [
                    ['light', '浅色纸感'],
                    ['dark', '深邃暗黑'],
                    ['system', '跟随系统'],
                  ] as const
                ).map(([m, label]) => (
                  <button
                    key={m}
                    type="button"
                    className={`segmented-tab ${settings.themeMode === m ? 'active' : ''}`}
                    onClick={() => updateSettings({ themeMode: m })}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="form-field">
              <label className="form-label">工作台主题印色</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {ACCENT_THEMES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`pill-chip ${settings.accentTheme === t.id ? 'active' : ''}`}
                    onClick={() => updateSettings({ accentTheme: t.id })}
                  >
                    <span
                      style={{
                        width: 11,
                        height: 11,
                        borderRadius: '50%',
                        background:
                          t.id === 'custom' ? settings.customAccentHex : t.swatch,
                      }}
                    />
                    {t.label}
                  </button>
                ))}
              </div>
              {settings.accentTheme === 'custom' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6 }}>
                  <input
                    type="color"
                    value={settings.customAccentHex}
                    onChange={(e) => updateSettings({ customAccentHex: e.target.value })}
                  />
                  <span className="tabular">{settings.customAccentHex}</span>
                </div>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {[
                ['showGoodsIcon', '显示物品图标与插画'],
                ['showPurchaseDate', '列表显示购买年月日'],
                ['showWarrantyCountdown', '显示保修到期倒计时标签'],
                ['formatDaysAsYMD', '陪伴天数格式化为「X年X个月X天」'],
              ].map(([key, label]) => (
                <label
                  key={key}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '8px 12px',
                    borderRadius: 10,
                    background: 'var(--bg-subtle)',
                  }}
                >
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(settings[key as keyof typeof settings])}
                    onChange={(e) => updateSettings({ [key]: e.target.checked })}
                  />
                </label>
              ))}
            </div>
          </div>

          <div className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <h3 style={{ margin: 0, fontSize: 16 }}>资产核算口径与可选大模型接口</h3>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <label
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: 'var(--bg-subtle)',
                }}
              >
                <div>
                  <div style={{ fontWeight: 600 }}>退役资产计入核算</div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                    开启后，首页总净资产与报表总额将包含已退役物品
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.includeRetiredInTotal}
                  onChange={(e) => updateSettings({ includeRetiredInTotal: e.target.checked })}
                />
              </label>

              <label
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: 'var(--bg-subtle)',
                }}
              >
                <div>
                  <div style={{ fontWeight: 600 }}>以折旧价计算（扣除二手出售价）</div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                    物品价格 = (原价 + 附加费 - 收益 - 出售价)，日均成本同步扣减
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.calculateWithDepreciation}
                  onChange={(e) =>
                    updateSettings({ calculateWithDepreciation: e.target.checked })
                  }
                />
              </label>
            </div>

            <div className="form-field">
              <label className="form-label">工作台昵称</label>
              <input
                className="input-field"
                value={settings.userNickname}
                onChange={(e) => updateSettings({ userNickname: e.target.value })}
              />
            </div>

            <div
              style={{
                padding: 13,
                borderRadius: 10,
                border: '1px solid var(--border-subtle)',
                background: 'var(--bg-subtle)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <div style={{ fontWeight: 600, fontSize: 13 }}>
                  个人独立 AI 大模型接口（每位用户独立配置 · 加密入库）
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => setShowAiConfigModal(true)}
                >
                  <Sparkles size={13} /> 一键预设与连通测试
                </button>
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)', lineHeight: 1.6 }}>
                不配置时所有用户均可永久免费使用内置量化规则引擎兜底；建议配置你自己的独立 API Key（支持 DeepSeek、硅基流动、通义千问、OpenAI 等），随你的账号加密隔离保存，其他用户不可见。
              </div>
              <input
                className="input-field"
                placeholder="API Endpoint，如 https://api.deepseek.com/v1/chat/completions"
                value={settings.aiApiEndpoint}
                onChange={(e) => updateSettings({ aiApiEndpoint: e.target.value })}
              />
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <input
                  className="input-field"
                  style={{ flex: '1 1 160px', minWidth: 0 }}
                  placeholder="Model，如 deepseek-chat / Qwen/Qwen2.5-7B-Instruct"
                  value={settings.aiModelName}
                  onChange={(e) => updateSettings({ aiModelName: e.target.value })}
                />
                <input
                  type="password"
                  className="input-field"
                  style={{ flex: '1 1 160px', minWidth: 0 }}
                  placeholder="你的个人独立 API Key（加密保存）"
                  value={settings.aiApiKey}
                  onChange={(e) => updateSettings({ aiApiKey: e.target.value })}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. CATEGORIES & MULTI-CURRENCY EXCHANGE RATES */}
      {tab === 'categories_currency' && (
        <div className="split-2col">
          <div className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <h3 style={{ margin: 0, fontSize: 16 }}>物品分类管理（支持排序与自定义图标）</h3>

            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="goods-thumb"
                style={{ width: 38, height: 38 }}
                onClick={() => setShowCatIconPicker(true)}
                title="选择分类图标"
              >
                <img src={resolveIconUrl(newCatIcon)} alt="" />
              </button>
              <input
                className="input-field"
                style={{ flex: '1 1 160px', minWidth: 0 }}
                value={newCatTitle}
                onChange={(e) => setNewCatTitle(e.target.value)}
                placeholder="输入新分类名称，如：摄影器材、露营..."
              />
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  if (newCatTitle.trim()) {
                    saveGoodsCategory({ title: newCatTitle, iconName: newCatIcon });
                    setNewCatTitle('');
                  }
                }}
              >
                <Plus size={14} /> 新建
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {goodsCategories.map((c, idx) => (
                <div
                  key={c.id}
                  style={{
                    padding: '8px 12px',
                    borderRadius: 10,
                    border: '1px solid var(--border-subtle)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                    <img
                      src={resolveIconUrl(c.iconName)}
                      alt={c.title}
                      style={{ width: 26, height: 26, objectFit: 'contain' }}
                    />
                    <strong>{c.title}</strong>
                  </div>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 28, height: 28 }}
                      disabled={idx === 0}
                      onClick={() => {
                        const ids = goodsCategories.map((x) => x.id);
                        [ids[idx - 1], ids[idx]] = [ids[idx], ids[idx - 1]];
                        reorderGoodsCategories(ids);
                      }}
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 28, height: 28 }}
                      disabled={idx === goodsCategories.length - 1}
                      onClick={() => {
                        const ids = goodsCategories.map((x) => x.id);
                        [ids[idx + 1], ids[idx]] = [ids[idx], ids[idx + 1]];
                        reorderGoodsCategories(ids);
                      }}
                    >
                      <ArrowDown size={13} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 28, height: 28 }}
                      onClick={() => {
                        if (
                          window.confirm(
                            `确定删除分类「${c.title}」吗？其中的物品不会删除，将转为「未分类」。`
                          )
                        ) {
                          deleteGoodsCategory(c.id);
                        }
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <h3 style={{ margin: 0, fontSize: 16 }}>
                <Coins size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                基础货币与多币种参考汇率表
              </h3>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => refreshLiveExchangeRates()}
              >
                <RefreshCw size={13} /> 获取实时参考汇率
              </button>
            </div>

            <div className="form-field">
              <label className="form-label">全局物品资产汇总基础货币</label>
              <select
                className="select-field"
                value={settings.baseCurrency}
                onChange={(e) =>
                  updateSettings({ baseCurrency: e.target.value as CurrencyCode })
                }
              >
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} · {c.name} ({c.symbol})
                  </option>
                ))}
              </select>
              <span className="form-hint">
                切换基础货币只影响物品汇总、报表与长小票合计，不改写单件物品原始购买币种与金额；订阅保持分币种独立展示。
              </span>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(185px, 1fr))',
                gap: 8,
              }}
            >
              {CURRENCIES.filter((c) => c.code !== 'CNY').map((c) => (
                <div
                  key={c.code}
                  style={{
                    padding: '8px 10px',
                    borderRadius: 10,
                    background: 'var(--bg-subtle)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <div style={{ fontSize: 12.5 }}>
                    <strong>1 {c.code}</strong> ({c.name})
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <input
                      type="number"
                      step="0.0001"
                      className="input-field tabular"
                      style={{ width: 82, padding: '4px 6px', fontSize: 12 }}
                      defaultValue={exchangeRates[c.code]}
                      onBlur={(e) => {
                        const v = Number(e.target.value);
                        if (v > 0 && v !== exchangeRates[c.code]) {
                          updateExchangeRate(c.code, v);
                        }
                      }}
                    />
                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>CNY</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 3. UNIFIED REMINDER MANAGER */}
      {tab === 'reminders' && (
        <div className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <div>
              <h3 style={{ margin: 0, fontSize: 16 }}>统一管理物品到期、财富还款日与订阅续费提醒</h3>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                浏览器通知权限状态：
                {'Notification' in window ? Notification.permission : '当前环境不支持原生通知'}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <label className="pill-chip" style={{ cursor: 'pointer', padding: '6px 12px' }}>
                <input
                  type="checkbox"
                  checked={settings.globalReminderEnabled}
                  onChange={(e) =>
                    updateSettings({ globalReminderEnabled: e.target.checked })
                  }
                />
                提醒总开关 ({settings.globalReminderEnabled ? '已开启' : '已暂停'})
              </label>
              <button type="button" className="btn btn-sm" onClick={resyncReminders}>
                <RefreshCw size={13} /> 重新同步提醒
              </button>
              <button type="button" className="btn btn-sm" onClick={cleanInvalidReminders}>
                清理失效规则
              </button>
            </div>
          </div>

          {reminders.length === 0 ? (
            <div style={{ padding: 32, textAlign: 'center', color: 'var(--text-muted)' }}>
              在物品、财富账户或周期订阅编辑页开启提醒后，规则将集中显示在这里。
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {reminders.map((r) => {
                const target = resolveReminderTarget(r.sourceType, r.sourceId);
                return (
                  <div
                    key={r.id}
                    style={{
                      padding: '12px 14px',
                      borderRadius: 10,
                      border: '1px solid var(--border-subtle)',
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 10,
                      opacity: settings.globalReminderEnabled && r.enabled ? 1 : 0.55,
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span
                          className={`badge ${
                            r.sourceType === 'goods'
                              ? 'badge-luck'
                              : r.sourceType === 'wealth'
                              ? 'badge-repay'
                              : 'badge-core'
                          }`}
                        >
                          {r.eventType === 'warranty'
                            ? '物品到期'
                            : r.eventType === 'trial_end'
                            ? '试用结束'
                            : r.eventType === 'credit_due'
                            ? '信用卡还款日'
                            : r.eventType === 'loan_due'
                            ? '贷款扣款日'
                            : r.eventType === 'wealth_maturity'
                            ? '理财到期'
                            : '订阅续费'}
                        </span>
                        <strong>{target ? target.name : `已失效关联记录 #${r.sourceId}`}</strong>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 3 }} className="tabular">
                        目标日期：{target?.date || '无'} · 提前 {r.daysBefore} 天于 {r.reminderTime} 提醒
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <select
                        className="select-field"
                        style={{ padding: '4px 8px', fontSize: 12 }}
                        value={r.daysBefore}
                        onChange={(e) =>
                          updateReminderRule(r.id, { daysBefore: Number(e.target.value) })
                        }
                      >
                        <option value={0}>当天</option>
                        <option value={1}>提前1天</option>
                        <option value={2}>提前2天</option>
                        <option value={3}>提前3天</option>
                        <option value={7}>提前7天</option>
                        <option value={14}>提前14天</option>
                      </select>
                      <input
                        type="time"
                        className="input-field tabular"
                        style={{ padding: '4px 8px', fontSize: 12 }}
                        value={r.reminderTime}
                        onChange={(e) =>
                          updateReminderRule(r.id, { reminderTime: e.target.value })
                        }
                      />
                      <input
                        type="checkbox"
                        checked={r.enabled}
                        onChange={(e) =>
                          updateReminderRule(r.id, { enabled: e.target.checked })
                        }
                        title="启用 / 暂停单项提醒"
                      />
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 28, height: 28 }}
                        onClick={() => deleteReminderRule(r.id)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 4. DATA BACKUP & RESTORE (.aiji / .json / Sync Code) */}
      {tab === 'backup' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div
            className="surface-card"
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 12,
              border:
                encryptionStatus.mode === 'e2ee'
                  ? '1.5px solid rgba(220, 38, 38, 0.45)'
                  : '1px solid var(--border-subtle)',
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxWidth: 680 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 15 }}>
                <ShieldCheck
                  size={17}
                  color={encryptionStatus.mode === 'e2ee' ? '#dc2626' : 'var(--color-gui)'}
                />
                <span>
                  数据落盘加密方案：{encryptionStatus.mode === 'e2ee' ? '方案二 · 零知识端到端加密' : '方案一 · 服务端透明落盘加密（默认）'}
                </span>
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                {encryptionStatus.mode === 'e2ee'
                  ? '当前全部账本均在浏览器本地加密后入库，服务器无法解密。可在此修改独立加密主密码、用应急恢复密钥重设主密码、调整防遗忘定期核验周期，或切回方案一。'
                  : '默认所有用户自动享受方案一服务端高强度落盘加密；你也可以按需升级开启方案二（独立加密主密码 + 应急恢复密钥零知识端到端加密）。'}
              </div>
            </div>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => openEncryptionModal('overview')}
            >
              <ShieldCheck size={14} /> 打开加密安全中心
            </button>
          </div>

          <div className="split-2col">
            <div className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <h3 style={{ margin: 0, fontSize: 16 }}>创建离线备份与跨设备同步码</h3>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
              备份将打包当前时刻的完整工作台快照（含物品、使用历史、订阅、账单、价值账本、冷静池、时间与情绪记录及置物墙布置），同时自动在服务端生成跨设备云端同步码。
            </p>

            <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }} className="tabular">
              上次成功备份：
              {settings.lastBackupAt
                ? new Date(settings.lastBackupAt).toLocaleString('zh-CN')
                : '从未手动导出备份'}
            </div>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => createBackupDownload('aiji')}
              >
                <Download size={14} /> 创建并下载 .aiji 备份包
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => createBackupDownload('json')}
              >
                <Download size={14} /> 导出 .json 明文快照
              </button>
            </div>

            <div className="form-field">
              <label className="form-label">未备份首页提醒间隔</label>
              <select
                className="select-field"
                value={settings.backupReminderDays}
                onChange={(e) =>
                  updateSettings({ backupReminderDays: Number(e.target.value) })
                }
              >
                <option value={0}>关闭未备份提醒</option>
                <option value={7}>超过 7 天未备份时提醒</option>
                <option value={14}>超过 14 天未备份时提醒</option>
                <option value={30}>超过 30 天未备份时提醒</option>
              </select>
            </div>

            {backupSnapshots.length > 0 && (
              <div>
                <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>
                  近期备份与云端同步码记录
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {backupSnapshots.map((s) => (
                    <div
                      key={s.id}
                      className="timeline-row tabular"
                      style={{
                        padding: '8px 10px',
                        borderRadius: 8,
                        background: 'var(--bg-subtle)',
                        fontSize: 12,
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600, wordBreak: 'break-all' }}>{s.name}</div>
                        <div style={{ color: 'var(--text-muted)' }}>
                          同步码：{s.syncCode} · {s.itemCount} 条记录
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => {
                          navigator.clipboard?.writeText(s.syncCode);
                          notify(`已复制同步码 ${s.syncCode}`);
                        }}
                      >
                        复制同步码
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <h3 style={{ margin: 0, fontSize: 16 }}>导入恢复与数据重置</h3>

            <div
              style={{
                padding: 14,
                borderRadius: 12,
                background: 'var(--bg-subtle)',
                border: '1px dashed var(--border-strong)',
              }}
            >
              <div style={{ fontWeight: 600, marginBottom: 6 }}>从本地备份文件恢复</div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 10 }}>
                支持选择 `.aiji`、`.zip` 或 `.json` 备份文件覆盖恢复并同步至服务端数据库。
              </div>
              <label className="btn btn-primary" style={{ cursor: 'pointer' }}>
                <Upload size={14} /> 选择本地备份导入
                <input
                  type="file"
                  accept=".aiji,.zip,.json"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (
                      f &&
                      window.confirm(
                        `即将从文件「${f.name}」覆盖恢复当前所有数据（建议先做一次本地备份），确认继续吗？`
                      )
                    ) {
                      importBackupFile(f);
                    }
                  }}
                />
              </label>
            </div>

            <div className="form-field">
              <label className="form-label">输入云端同步码或 JSON 口令恢复</label>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <input
                  className="input-field"
                  style={{ flex: '1 1 180px', minWidth: 0 }}
                  value={syncCodeInput}
                  onChange={(e) => setSyncCodeInput(e.target.value)}
                  placeholder="例如：AIJI-20261227-XXXXXX"
                />
                <button
                  type="button"
                  className="btn"
                  onClick={() => importFromSyncCode(syncCodeInput)}
                >
                  确认导入
                </button>
              </div>
            </div>

            <div
              style={{
                marginTop: 'auto',
                paddingTop: 14,
                borderTop: '1px solid var(--border-subtle)',
                display: 'flex',
                gap: 10,
                flexWrap: 'wrap',
              }}
            >
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  if (window.confirm('恢复完整的官方演示样本数据？当前未备份修改将被覆盖。')) {
                    resetToDemoData();
                  }
                }}
              >
                <RotateCcw size={13} /> 恢复演示样本数据
              </button>
              <button
                type="button"
                className="btn btn-sm btn-danger"
                onClick={() => {
                  if (window.confirm('警告：确定清空当前所有记录从零开始录入吗？请确保已备份重要数据。')) {
                    clearAllData();
                  }
                }}
              >
                <Trash2 size={13} /> 清空全部数据从零开始
              </button>
            </div>
          </div>
          </div>
        </div>
      )}

      {/* 5. MISSIONS & POINTS CENTER */}
      {tab === 'missions' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="summary-strip" style={{ marginBottom: 0 }}>
            <div className="stat-card">
              <span className="stat-label">当前理性成长积分</span>
              <span className="stat-value tabular">{settings.points} 积分</span>
              <span className="stat-sub">完成日常记录、冷静拔草与数据备份即可累积奖励</span>
            </div>
            <div className="stat-card">
              <span className="stat-label">Ai 记 (Aiji) 自托管工作台状态</span>
              <span className="stat-value" style={{ color: 'var(--color-gui)', fontSize: 19 }}>
                <Sparkles size={17} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                开源自托管全功能版
              </span>
              <span className="stat-sub">
                端侧 OCR 识图、智能抠图、11 项量化洞察、多端云同步与长小票分享全部免费开放
              </span>
            </div>
          </div>

          <div className="surface-card">
            <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>新手与日常习惯任务</h3>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
                gap: 12,
              }}
            >
              {MISSIONS.map((m) => {
                const done = settings.completedMissions.includes(m.id);
                return (
                  <div
                    key={m.id}
                    className="timeline-row"
                    style={{
                      padding: 14,
                      borderRadius: 12,
                      border: '1px solid var(--border-subtle)',
                      background: done ? 'var(--bg-subtle)' : 'var(--bg-surface)',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 650 }}>{m.title}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                        {m.desc}
                      </div>
                      <span className="badge badge-luck" style={{ marginTop: 6 }}>
                        +{m.pts} 积分
                      </span>
                    </div>
                    <button
                      type="button"
                      className={`btn btn-sm ${done ? '' : 'btn-primary'}`}
                      disabled={done}
                      onClick={() => claimMission(m.id, m.pts, m.title)}
                    >
                      {done ? (
                        <>
                          <Check size={13} /> 已达成
                        </>
                      ) : (
                        '领取打卡'
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 6. COMPLETE SEARCHABLE USER GUIDE */}
      {tab === 'guide' && (
        <div className="split-guide-layout">
          <div className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="search-input-wrap">
              <Search size={14} />
              <input
                className="input-field"
                style={{ width: '100%', minWidth: 0 }}
                value={guideQuery}
                onChange={(e) => setGuideQuery(e.target.value)}
                placeholder="搜索手册，如：日均价、小票、同步..."
              />
            </div>
            <div
              className="guide-chapter-list"
              style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 500, overflowY: 'auto' }}
            >
              {filteredChapters.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  className={`nav-item-btn ${currentChapter?.id === ch.id ? 'active' : ''}`}
                  onClick={() => setActiveChapterId(ch.id)}
                >
                  {ch.title}
                </button>
              ))}
            </div>
          </div>

          <div className="surface-card guide-article-card" style={{ maxHeight: 570, overflowY: 'auto' }}>
            {currentChapter ? (
              <article style={{ lineHeight: 1.75 }}>
                <h3 className="serif" style={{ marginTop: 0, fontSize: 21 }}>
                  {currentChapter.title}
                </h3>
                {currentChapter.body.split('\n\n').map((para, idx) => {
                  if (para.startsWith('### ')) {
                    return (
                      <h4 key={idx} style={{ marginTop: 20, marginBottom: 8, fontSize: 15.5 }}>
                        {para.replace(/^###\s+/, '')}
                      </h4>
                    );
                  }
                  if (para.startsWith('> ')) {
                    return (
                      <blockquote
                        key={idx}
                        style={{
                          margin: '12px 0',
                          padding: '10px 14px',
                          borderLeft: '3px solid var(--accent-brand)',
                          background: 'var(--bg-subtle)',
                          borderRadius: '0 8px 8px 0',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        {para.replace(/^>\s+/, '')}
                      </blockquote>
                    );
                  }
                  return (
                    <p key={idx} style={{ whiteSpace: 'pre-line', margin: '10px 0' }}>
                      {para}
                    </p>
                  );
                })}
              </article>
            ) : (
              <p style={{ color: 'var(--text-muted)' }}>没有找到匹配的使用说明章节</p>
            )}
          </div>
        </div>
      )}

      {showCatIconPicker && (
        <ImagePickerAndEditorModal
          initialIcon={newCatIcon}
          onSelect={(ref) => setNewCatIcon(ref)}
          onClose={() => setShowCatIconPicker(false)}
        />
      )}

      <AiApiConfigModal
        open={showAiConfigModal}
        onClose={() => setShowAiConfigModal(false)}
      />
    </div>
  );
};
