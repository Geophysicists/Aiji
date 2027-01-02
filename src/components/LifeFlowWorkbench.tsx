import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightCircle,
  ArrowUpRight,
  Check,
  Clock,
  Eye,
  Filter,
  Heart,
  Link2,
  Lock,
  Pencil,
  Plus,
  Scissors,
  ShoppingBag,
  Snowflake,
  Sparkles,
  Sprout,
  Trash2,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import {
  ExpensePhilosophyType,
  IncomePhilosophyType,
  LedgerRepaymentFilter,
  PRESET_EXPENSE_CATEGORIES,
  PRESET_INCOME_CATEGORIES,
  REPAYMENT_SYNC_CATEGORY,
  SeedCoolingItem,
  ValuePhilosophyType,
  ValueRecord,
} from '../types/models';
import { useWorkbench } from '../store/WorkbenchContext';
import { formatMoney, isRepaymentValueRecord } from '../utils/calculators';
import { resolveIconUrl } from '../data/iconCatalog';
import { PrivacyEyeButton } from './PrivacyEyeButton';

export type LifeFlowSubTab = 'overview' | 'ledger' | 'cooling' | 'time' | 'mood';

interface Props {
  activeSubTab?: LifeFlowSubTab;
  onChangeSubTab?: (tab: LifeFlowSubTab) => void;
  onJumpToWealth?: () => void;
}

function toLocalDateInputValue(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function mergeDateWithOriginalTime(dateStr: string, originalTs: number): number {
  if (!dateStr) return originalTs;
  if (dateStr === toLocalDateInputValue(originalTs)) return originalTs;
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return originalTs;
  const orig = new Date(originalTs);
  const merged = new Date(
    parts[0],
    parts[1] - 1,
    parts[2],
    orig.getHours(),
    orig.getMinutes(),
    orig.getSeconds(),
    orig.getMilliseconds()
  );
  return Number.isNaN(merged.getTime()) ? originalTs : merged.getTime();
}

const EXPENSE_PHILOSOPHIES: Array<{
  id: ExpensePhilosophyType;
  label: string;
  badgeClass: string;
  desc: string;
}> = [
  {
    id: 'gui',
    label: '🟢 值 · 长期投资',
    badgeClass: 'badge-gui',
    desc: '专业学习、健康运动、趁手工具。让未来的你持续受益的高价值投入。',
  },
  {
    id: 'xu',
    label: '⚪️ 需 · 日常刚需',
    badgeClass: 'badge-xu',
    desc: '房租水电、日常三餐、通勤交通。维持正常生活运转的基础开支。',
  },
  {
    id: 'fou',
    label: '🔴 耗 · 冲动消耗',
    badgeClass: 'badge-fou',
    desc: '冲动凑单、闲置摆件、跟风消费。复盘时需要重点识别与压缩的支出。',
  },
  {
    id: 'later',
    label: '⏳ 待 · 待定复盘',
    badgeClass: 'badge-xu',
    desc: '当下难以定性？先快速记下金额，留待晚间或周末复盘时再归类。',
  },
];

const INCOME_PHILOSOPHIES: Array<{
  id: IncomePhilosophyType;
  label: string;
  badgeClass: string;
  desc: string;
}> = [
  {
    id: 'core',
    label: '🔵 主 · 核心主业',
    badgeClass: 'badge-core',
    desc: '主业薪资、专业咨询与劳务报酬，构建稳定的现金流安全垫。',
  },
  {
    id: 'sleep',
    label: '🟣 复 · 被动复利',
    badgeClass: 'badge-sleep',
    desc: '股息分红、利息、租金、数字作品与开源赞助等持续复利流入。',
  },
  {
    id: 'luck',
    label: '🟠 偶 · 偶然所得',
    badgeClass: 'badge-luck',
    desc: '礼金红包、抽奖奖金、补贴退税等非经常性收入，理性看待不产生依赖。',
  },
  {
    id: 'later',
    label: '⏳ 待 · 暂不归类',
    badgeClass: 'badge-xu',
    desc: '混合入账或暂未拆分，先记录入账总额。',
  },
];

const REASON_TAGS = ['😍 颜值高', '🏠 刚需', '💻 生产力升级', '📉 等降价', '🎁 礼物', '💓 心动'];
const TRIGGER_REASONS = [
  '💸 限时打折',
  '🤯 压力发泄',
  '🌃 深夜上头',
  '👀 纯属跟风',
  '🤏 凑单满减',
  '🦚 炫耀心理',
];
const TIME_TAGS = ['💻 工作', '📖 阅读', '🏋️ 运动', '🍲 吃饭', '🚌 通勤', '🛌 睡觉', '🎮 游戏', '📱 刷手机'];
const MOOD_EMOJIS = ['🌿', '✨', '😊', '🤔', '😮‍💨', '🌧️', '🔥', '🍵', '🎉', '🫂'];

export const LifeFlowWorkbench: React.FC<Props> = ({
  activeSubTab = 'overview',
  onChangeSubTab,
  onJumpToWealth,
}) => {
  const {
    isAuthenticated,
    settings,
    updateSettings,
    valueRecords,
    moodLogs,
    timeSlices,
    seedItems,
    saveValueRecord,
    deleteValueRecord,
    saveMoodLog,
    shredMoodLog,
    deleteMoodLog,
    saveTimeSlice,
    deleteTimeSlice,
    saveSeedCoolingItem,
    moveSeedToCooling,
    finalizeCoolingItem,
    syncPurchasedSeedToGoods,
    deleteSeedItem,
    formatSummaryMoney,
    notify,
  } = useWorkbench();

  // Strictly per-user custom categories: unauthenticated visitors see ONLY system defaults;
  // logged-in users see system defaults + their own custom categories (from encrypted settings & their own records).
  const userCustomExpenseCategories = useMemo(() => {
    if (!isAuthenticated) return [];
    const dismissed = new Set(settings.dismissedLedgerCategories || []);
    const defaults = new Set([...PRESET_EXPENSE_CATEGORIES, REPAYMENT_SYNC_CATEGORY]);
    const seen = new Set<string>();
    const out: string[] = [];
    const pushCat = (raw?: string) => {
      const c = (raw || '').trim();
      if (!c || defaults.has(c) || dismissed.has(`支出:${c}`) || seen.has(c)) return;
      seen.add(c);
      out.push(c);
    };
    (settings.customExpenseCategories || []).forEach(pushCat);
    valueRecords.forEach((r) => {
      if (r.billType === '支出' && !isRepaymentValueRecord(r)) {
        pushCat(r.category);
      }
    });
    return out;
  }, [isAuthenticated, settings.customExpenseCategories, settings.dismissedLedgerCategories, valueRecords]);

  const userCustomIncomeCategories = useMemo(() => {
    if (!isAuthenticated) return [];
    const dismissed = new Set(settings.dismissedLedgerCategories || []);
    const defaults = new Set(PRESET_INCOME_CATEGORIES);
    const seen = new Set<string>();
    const out: string[] = [];
    const pushCat = (raw?: string) => {
      const c = (raw || '').trim();
      if (!c || defaults.has(c) || dismissed.has(`收入:${c}`) || seen.has(c)) return;
      seen.add(c);
      out.push(c);
    };
    (settings.customIncomeCategories || []).forEach(pushCat);
    valueRecords.forEach((r) => {
      if (r.billType === '收入') {
        pushCat(r.category);
      }
    });
    return out;
  }, [isAuthenticated, settings.customIncomeCategories, settings.dismissedLedgerCategories, valueRecords]);

  const removeCustomLedgerCategory = (targetBillType: '支出' | '收入', cat: string) => {
    const dismissKey = `${targetBillType}:${cat}`;
    const prevDismissed = settings.dismissedLedgerCategories || [];
    const nextDismissed = prevDismissed.includes(dismissKey)
      ? prevDismissed
      : [...prevDismissed, dismissKey];
    if (targetBillType === '支出') {
      updateSettings({
        customExpenseCategories: (settings.customExpenseCategories || []).filter((c) => c !== cat),
        dismissedLedgerCategories: nextDismissed,
      });
    } else {
      updateSettings({
        customIncomeCategories: (settings.customIncomeCategories || []).filter((c) => c !== cat),
        dismissedLedgerCategories: nextDismissed,
      });
    }
    notify(`已从你的快捷分类中移除「${cat}」（不影响已记历史账目）`, 'info');
  };

  const renderLedgerCategoryChips = (
    targetBillType: '支出' | '收入',
    selectedCat: string,
    onSelectCat: (c: string) => void,
    includeLockedRepayChip: boolean
  ) => {
    const presets =
      targetBillType === '支出' ? PRESET_EXPENSE_CATEGORIES : PRESET_INCOME_CATEGORIES;
    const customs =
      targetBillType === '支出' ? userCustomExpenseCategories : userCustomIncomeCategories;

    return (
      <div className="chip-scroll-bar" style={{ marginBottom: 4, flexWrap: 'wrap' }}>
        {presets.map((cat) => (
          <button
            key={`preset-${cat}`}
            type="button"
            className={`pill-chip ${selectedCat === cat ? 'active' : ''}`}
            onClick={() => onSelectCat(cat)}
          >
            {cat}
          </button>
        ))}

        {customs.map((cat) => (
          <span
            key={`custom-${cat}`}
            className={`pill-chip ${selectedCat === cat ? 'active' : ''}`}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              paddingRight: 6,
              cursor: 'pointer',
            }}
            onClick={() => onSelectCat(cat)}
            title="你新增的个人专属账本分类（仅你自己可见）"
          >
            <span>{cat}</span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                removeCustomLedgerCategory(targetBillType, cat);
              }}
              title={`从快捷分类标签中移除「${cat}」（不影响历史账目）`}
              aria-label={`移除快捷分类 ${cat}`}
              style={{
                border: 'none',
                background: 'transparent',
                color: 'inherit',
                opacity: 0.6,
                cursor: 'pointer',
                padding: '0 1px',
                display: 'inline-flex',
                alignItems: 'center',
                lineHeight: 1,
              }}
            >
              <X size={11} />
            </button>
          </span>
        ))}

        {targetBillType === '支出' && includeLockedRepayChip && (
          <button
            type="button"
            className="pill-chip"
            style={{
              background: 'var(--color-repay-bg)',
              color: 'var(--color-repay)',
              borderColor: 'color-mix(in srgb, var(--color-repay) 30%, transparent)',
              cursor: onJumpToWealth ? 'pointer' : 'not-allowed',
            }}
            title="只读自动同步类目：不可手动编辑，点击前往财富账户打卡还款自动生成"
            onClick={() => {
              notify(
                `「${REPAYMENT_SYNC_CATEGORY}」为只读自动同步类目，不可手动录入，请在「财富账户」打卡还款自动生成`,
                'info'
              );
              onJumpToWealth?.();
            }}
          >
            <Lock size={11} /> {REPAYMENT_SYNC_CATEGORY} (自动同步)
          </button>
        )}
      </div>
    );
  };

  const [tab, setTab] = useState<LifeFlowSubTab>(activeSubTab);
  useEffect(() => {
    setTab(activeSubTab);
  }, [activeSubTab]);

  const switchTab = (next: LifeFlowSubTab) => {
    setTab(next);
    onChangeSubTab?.(next);
  };

  // Live clock tick every 15s for active cooling countdowns
  const [nowTick, setNowTick] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNowTick(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);

  // Time Range Filter + Repayment Inclusion Filter
  const [rangePreset, setRangePreset] = useState<'today' | 'week' | 'month' | 'all' | 'custom'>('month');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [repayFilter, setRepayFilter] = useState<LedgerRepaymentFilter>('include_repay');

  const inRange = (ts: number): boolean => {
    if (rangePreset === 'all') return true;
    const now = new Date();
    if (rangePreset === 'today') {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      return ts >= start;
    }
    if (rangePreset === 'week') {
      return ts >= Date.now() - 86400000 * 7;
    }
    if (rangePreset === 'month') {
      const start = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
      return ts >= start;
    }
    if (rangePreset === 'custom') {
      const s = customStart ? new Date(customStart).getTime() : 0;
      const e = customEnd ? new Date(customEnd).getTime() + 86399999 : Infinity;
      return ts >= s && ts <= e;
    }
    return true;
  };

  const inRangeValues = useMemo(
    () => valueRecords.filter((r) => inRange(r.createdAt)).sort((a, b) => b.createdAt - a.createdAt),
    [valueRecords, rangePreset, customStart, customEnd]
  );

  const filteredValues = useMemo(() => {
    return inRangeValues.filter((r) => {
      if (repayFilter === 'only_repay') {
        return r.billType === '支出' && isRepaymentValueRecord(r);
      }
      if (repayFilter === 'exclude_repay') {
        if (r.billType === '支出' && isRepaymentValueRecord(r)) return false;
        return true;
      }
      return true;
    });
  }, [inRangeValues, repayFilter]);

  const filteredMoods = useMemo(
    () => moodLogs.filter((m) => inRange(m.createdAt)).sort((a, b) => b.createdAt - a.createdAt),
    [moodLogs, rangePreset, customStart, customEnd]
  );
  const filteredTimes = useMemo(
    () => timeSlices.filter((t) => inRange(t.createdAt)).sort((a, b) => b.createdAt - a.createdAt),
    [timeSlices, rangePreset, customStart, customEnd]
  );

  /* --- Value Record Form State --- */
  const [billType, setBillType] = useState<'支出' | '收入'>('支出');
  const [valAmount, setValAmount] = useState('');
  const [valType, setValType] = useState<ValuePhilosophyType>('gui');
  const [valCategory, setValCategory] = useState('餐饮三餐');
  const [valNote, setValNote] = useState('');

  /* --- Value Record Edit Modal State --- */
  const [editingValueRecord, setEditingValueRecord] = useState<ValueRecord | null>(null);
  const [editBillType, setEditBillType] = useState<'支出' | '收入'>('支出');
  const [editAmount, setEditAmount] = useState('');
  const [editType, setEditType] = useState<ValuePhilosophyType>('gui');
  const [editCategory, setEditCategory] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editNote, setEditNote] = useState('');

  const openEditValueRecord = (rec: ValueRecord) => {
    if (isRepaymentValueRecord(rec)) {
      notify('该支出由财富账户还款自动同步锁定，不可手动编辑', 'info');
      return;
    }
    setEditingValueRecord(rec);
    setEditBillType(rec.billType);
    setEditAmount(String(rec.amount));
    setEditType(rec.type);
    setEditCategory(rec.category);
    setEditDate(toLocalDateInputValue(rec.createdAt));
    setEditNote(rec.note || '');
  };

  /* --- Cooling & Seed Form State --- */
  const [seedMode, setSeedMode] = useState<'cooling' | 'seed'>('cooling');
  const [seedTitle, setSeedTitle] = useState('');
  const [seedPrice, setSeedPrice] = useState('');
  const [seedUrl, setSeedUrl] = useState('');
  const [seedChannel, setSeedChannel] = useState('');
  const [seedReasons, setSeedReasons] = useState<string[]>(['😍 颜值高']);
  const [coolHours, setCoolHours] = useState<number>(24);
  const [triggerReason, setTriggerReason] = useState(TRIGGER_REASONS[0]);
  const [seedNote, setSeedNote] = useState('');
  const [earlyBuyWarningItem, setEarlyBuyWarningItem] = useState<SeedCoolingItem | null>(null);

  /* --- Time Slice Form State --- */
  const [timeMins, setTimeMins] = useState(60);
  const [timeType, setTimeType] = useState<'gui' | 'xu' | 'fou'>('gui');
  const [timeSelectedTags, setTimeSelectedTags] = useState<string[]>(['💻 工作']);
  const [timeNote, setTimeNote] = useState('');

  /* --- Mood Form State --- */
  const [moodEmoji, setMoodEmoji] = useState('🌿');
  const [moodText, setMoodText] = useState('');
  const [peekedMoodIds, setPeekedMoodIds] = useState<number[]>([]);

  // Separate Everyday Expense vs Repayment Expense Totals within selected time range
  const dailyExpenseTotal = useMemo(
    () =>
      inRangeValues
        .filter((v) => v.billType === '支出' && !isRepaymentValueRecord(v))
        .reduce((a, b) => a + b.amount, 0),
    [inRangeValues]
  );
  const repayExpenseTotal = useMemo(
    () =>
      inRangeValues
        .filter((v) => v.billType === '支出' && isRepaymentValueRecord(v))
        .reduce((a, b) => a + b.amount, 0),
    [inRangeValues]
  );
  const allExpenseTotal = dailyExpenseTotal + repayExpenseTotal;

  const periodExpense =
    repayFilter === 'exclude_repay'
      ? dailyExpenseTotal
      : repayFilter === 'only_repay'
      ? repayExpenseTotal
      : allExpenseTotal;

  const periodIncome = inRangeValues
    .filter((v) => v.billType === '收入')
    .reduce((a, b) => a + b.amount, 0);
  const totalSavedByCooling = seedItems
    .filter((s) => s.status === 'rejected')
    .reduce((a, b) => a + (b.price || 0), 0);
  const totalMinutes = filteredTimes.reduce((a, b) => a + b.durationMinutes, 0);
  const guiMinutes = filteredTimes
    .filter((t) => t.categoryType === 'gui')
    .reduce((a, b) => a + b.durationMinutes, 0);
  const timeInvestRate = totalMinutes > 0 ? Math.round((guiMinutes / totalMinutes) * 100) : 0;

  const parseProductLink = () => {
    const raw = seedUrl.trim();
    if (!raw) return;
    if (raw.includes('jd.com')) setSeedChannel('京东');
    else if (raw.includes('taobao.com') || raw.includes('tb.cn')) setSeedChannel('淘宝');
    else if (raw.includes('tmall.com')) setSeedChannel('天猫');
    else if (raw.includes('pinduoduo') || raw.includes('yangkeduo')) setSeedChannel('拼多多');
    else if (raw.includes('apple.com')) setSeedChannel('Apple 官网');

    const textBeforeUrl = raw.replace(/https?:\/\/\S+/g, '').replace(/[【】[\]]/g, ' ').trim();
    if (textBeforeUrl && !seedTitle) {
      const priceInShare = textBeforeUrl.match(/[¥￥]\s*(\d+(?:\.\d{1,2})?)/);
      if (priceInShare && !seedPrice) setSeedPrice(priceInShare[1]);
      const cleanedTitle = textBeforeUrl.replace(/[¥￥]\s*\d+(?:\.\d{1,2})?/, '').trim();
      if (cleanedTitle) setSeedTitle(cleanedTitle.slice(0, 40));
    }
    notify('已尝试从分享口令/链接提取渠道与商品信息，请核对价格');
  };

  const renderPhilosophyBadge = (rec: Pick<ValueRecord, 'billType' | 'type' | 'isAutoSync' | 'category'>) => {
    if (rec.billType === '支出' && isRepaymentValueRecord(rec)) {
      return <span className="badge badge-repay">🏦 还 · 债务履约</span>;
    }
    const list = rec.billType === '支出' ? EXPENSE_PHILOSOPHIES : INCOME_PHILOSOPHIES;
    const found = list.find((x) => x.id === rec.type);
    return (
      <span className={`badge ${found?.badgeClass || 'badge-xu'}`}>
        {found?.label || rec.type}
      </span>
    );
  };

  const expenseLabelTitle =
    repayFilter === 'exclude_repay'
      ? '期间日常支出 (不含还贷)'
      : repayFilter === 'only_repay'
      ? '期间还贷与信用还款支出'
      : '期间总支出 (含还贷)';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Sub-navigation, Time Range & Repayment Filter Bar */}
      <div className="filter-toolbar" style={{ marginBottom: 0 }}>
        <div className="segmented-bar">
          <button
            type="button"
            className={`segmented-tab ${tab === 'overview' ? 'active' : ''}`}
            onClick={() => switchTab('overview')}
          >
            <Sparkles size={14} /> 生活流总览
          </button>
          <button
            type="button"
            className={`segmented-tab ${tab === 'ledger' ? 'active' : ''}`}
            onClick={() => switchTab('ledger')}
          >
            <Wallet size={14} /> 价值账本
          </button>
          <button
            type="button"
            className={`segmented-tab ${tab === 'cooling' ? 'active' : ''}`}
            onClick={() => switchTab('cooling')}
          >
            <Snowflake size={14} /> 冷静池 & 种草
          </button>
          <button
            type="button"
            className={`segmented-tab ${tab === 'time' ? 'active' : ''}`}
            onClick={() => switchTab('time')}
          >
            <Clock size={14} /> 时间切片
          </button>
          <button
            type="button"
            className={`segmented-tab ${tab === 'mood' ? 'active' : ''}`}
            onClick={() => switchTab('mood')}
          >
            <Heart size={14} /> 情绪树洞
          </button>
        </div>

        <div className="filter-group">
          <div className="segmented-bar" title="统计时间范围">
            {(
              [
                ['today', '今日'],
                ['week', '本周'],
                ['month', '本月'],
                ['all', '全部'],
                ['custom', '自定义'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                className={`segmented-tab ${rangePreset === k ? 'active' : ''}`}
                onClick={() => setRangePreset(k)}
              >
                {label}
              </button>
            ))}
          </div>

          {rangePreset === 'custom' && (
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
              <input
                type="date"
                className="input-field tabular"
                style={{ padding: '4px 8px' }}
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
              />
              <span>至</span>
              <input
                type="date"
                className="input-field tabular"
                style={{ padding: '4px 8px' }}
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
              />
            </div>
          )}

          {/* Repayment Filter alongside Time Filter */}
          {(tab === 'overview' || tab === 'ledger') && (
            <div className="segmented-bar" title="选择是否将还款支出计入价值账本统计">
              <button
                type="button"
                className={`segmented-tab ${repayFilter === 'exclude_repay' ? 'active' : ''}`}
                onClick={() => setRepayFilter('exclude_repay')}
              >
                <Filter size={12} /> 日常支出(不含还贷)
              </button>
              <button
                type="button"
                className={`segmented-tab ${repayFilter === 'include_repay' ? 'active' : ''}`}
                onClick={() => setRepayFilter('include_repay')}
              >
                全部支出(含还贷)
              </button>
              <button
                type="button"
                className={`segmented-tab ${repayFilter === 'only_repay' ? 'active' : ''}`}
                onClick={() => setRepayFilter('only_repay')}
              >
                仅看还贷
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Summary Strip */}
      <div className="summary-strip" style={{ marginBottom: 0 }}>
        <div className="stat-card" onClick={() => switchTab('ledger')} style={{ cursor: 'pointer' }}>
          <span className="stat-label">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              {expenseLabelTitle}
              <PrivacyEyeButton />
            </span>
            {repayFilter === 'exclude_repay' && repayExpenseTotal > 0 && (
              <span className="badge badge-neutral">已剔除还贷</span>
            )}
            {repayFilter === 'only_repay' && (
              <span className="badge badge-repay">仅看还贷</span>
            )}
          </span>
          <span
            className="stat-value tabular"
            style={{
              color: repayFilter === 'only_repay' ? 'var(--color-repay)' : 'var(--text-primary)',
            }}
          >
            {formatSummaryMoney(periodExpense, 'CNY')}
          </span>
          <span className="stat-sub tabular">
            {repayFilter === 'only_repay' ? (
              <>
                日常支出 {formatSummaryMoney(dailyExpenseTotal, 'CNY')} · 占总支出{' '}
                {allExpenseTotal > 0 ? Math.round((repayExpenseTotal / allExpenseTotal) * 100) : 0}%
              </>
            ) : repayFilter === 'exclude_repay' ? (
              <>
                还贷支出 {formatSummaryMoney(repayExpenseTotal, 'CNY')} · 收入{' '}
                {formatSummaryMoney(periodIncome, 'CNY')} · 日常结余{' '}
                {formatSummaryMoney(periodIncome - dailyExpenseTotal, 'CNY')}
              </>
            ) : (
              <>
                日常 {formatSummaryMoney(dailyExpenseTotal, 'CNY')} + 还贷{' '}
                {formatSummaryMoney(repayExpenseTotal, 'CNY')} · 结余{' '}
                {formatSummaryMoney(periodIncome - allExpenseTotal, 'CNY')}
              </>
            )}
          </span>
        </div>

        <div className="stat-card" onClick={() => switchTab('cooling')} style={{ cursor: 'pointer' }}>
          <span className="stat-label">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              冷静池已累计帮你拔草省下
              <PrivacyEyeButton />
            </span>
          </span>
          <span className="stat-value tabular" style={{ color: 'var(--color-gui)' }}>
            {formatSummaryMoney(totalSavedByCooling, 'CNY')}
          </span>
          <span className="stat-sub">
            {seedItems.filter((s) => s.status === 'cooling').length} 件冷静倒计时中 ·{' '}
            {seedItems.filter((s) => s.status === 'active').length} 件种草中
          </span>
        </div>

        <div className="stat-card" onClick={() => switchTab('time')} style={{ cursor: 'pointer' }}>
          <span className="stat-label">期间时间投入 & 投资率</span>
          <span className="stat-value tabular">
            {(totalMinutes / 60).toFixed(1)} 小时{' '}
            <span style={{ fontSize: 13.5, color: 'var(--color-gui)' }}>
              (值占 {timeInvestRate}%)
            </span>
          </span>
          <span className="stat-sub">专注成长为「值」，生活恢复为「需」，虚度为「耗」</span>
        </div>

        <div className="stat-card" onClick={() => switchTab('mood')} style={{ cursor: 'pointer' }}>
          <span className="stat-label">情绪与瞬间感悟</span>
          <span className="stat-value tabular">{filteredMoods.length} 条</span>
          <span className="stat-sub">
            {filteredMoods.filter((m) => !m.isShredded).length} 条珍藏心底 ·{' '}
            {filteredMoods.filter((m) => m.isShredded).length} 条烦恼已封存
          </span>
        </div>
      </div>

      {/* 1. OVERVIEW TIMELINE */}
      {tab === 'overview' && (
        <div className="surface-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
            <h3 style={{ margin: 0, fontSize: 16 }}>日常消费、时间与心境流向时间线</h3>
            {repayFilter !== 'include_repay' && (
              <span className="badge badge-repay">
                {repayFilter === 'exclude_repay' ? '当前已过滤还贷支出（仅看日常）' : '当前仅展示还贷同步支出'}
              </span>
            )}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {[
              ...filteredValues.map((v) => ({ kind: 'value' as const, ts: v.createdAt, data: v })),
              ...(repayFilter === 'only_repay'
                ? []
                : [
                    ...filteredTimes.map((t) => ({ kind: 'time' as const, ts: t.createdAt, data: t })),
                    ...filteredMoods.map((m) => ({ kind: 'mood' as const, ts: m.createdAt, data: m })),
                  ]),
            ]
              .sort((a, b) => b.ts - a.ts)
              .map((entry, idx) => (
                <div
                  key={idx}
                  className="timeline-row"
                  style={{
                    padding: '12px 14px',
                    borderRadius: 12,
                    border:
                      entry.kind === 'value' && isRepaymentValueRecord(entry.data)
                        ? '1px solid color-mix(in srgb, var(--color-repay) 30%, var(--border-subtle))'
                        : '1px solid var(--border-subtle)',
                    background:
                      entry.kind === 'value' && isRepaymentValueRecord(entry.data)
                        ? 'var(--color-repay-bg)'
                        : undefined,
                  }}
                >
                  {entry.kind === 'value' && (
                    <>
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, minWidth: 0, flex: 1 }}>
                        {renderPhilosophyBadge(entry.data)}
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600, wordBreak: 'break-word', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <span>
                              [{entry.data.billType}] {entry.data.category}
                            </span>
                            {isRepaymentValueRecord(entry.data) && (
                              <span className="badge badge-neutral">
                                <Lock size={10} /> 自动同步 · 只读
                              </span>
                            )}
                            {entry.data.note && (
                              <span style={{ fontWeight: 500, color: 'var(--text-secondary)' }}>
                                · {entry.data.note}
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                            {new Date(entry.ts).toLocaleString('zh-CN')}
                          </div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                        <strong
                          className="tabular"
                          style={{
                            color:
                              entry.data.billType === '收入'
                                ? 'var(--color-gui)'
                                : isRepaymentValueRecord(entry.data)
                                ? 'var(--color-repay)'
                                : 'var(--text-primary)',
                          }}
                        >
                          {entry.data.billType === '收入' ? '+' : '-'}
                          {formatMoney(entry.data.amount, 'CNY')}
                        </strong>
                        {!isRepaymentValueRecord(entry.data) && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ padding: '4px 8px', fontSize: 11.5 }}
                            title="修改该笔价值账本记录"
                            onClick={() => openEditValueRecord(entry.data)}
                          >
                            <Pencil size={12} /> 修改
                          </button>
                        )}
                      </div>
                    </>
                  )}

                  {entry.kind === 'time' && (
                    <>
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, minWidth: 0, flex: 1 }}>
                        <span
                          className={`badge ${
                            entry.data.categoryType === 'gui'
                              ? 'badge-gui'
                              : entry.data.categoryType === 'xu'
                              ? 'badge-xu'
                              : 'badge-fou'
                          }`}
                        >
                          时间 ·{' '}
                          {entry.data.categoryType === 'gui'
                            ? '值(投资)'
                            : entry.data.categoryType === 'xu'
                            ? '需(恢复)'
                            : '耗(虚度)'}
                        </span>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600, wordBreak: 'break-word' }}>
                            {entry.data.tags.join(' / ')} {entry.data.note ? `· ${entry.data.note}` : ''}
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                            {new Date(entry.ts).toLocaleString('zh-CN')}
                          </div>
                        </div>
                      </div>
                      <span className="tabular" style={{ fontWeight: 600, flexShrink: 0 }}>
                        {entry.data.durationMinutes} 分钟
                      </span>
                    </>
                  )}

                  {entry.kind === 'mood' && (
                    <>
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, minWidth: 0, flex: 1 }}>
                        <span style={{ fontSize: 22, flexShrink: 0 }}>{entry.data.emoji}</span>
                        <div style={{ minWidth: 0 }}>
                          <div
                            className={entry.data.isShredded ? 'mood-shredded-text' : ''}
                            style={{ fontWeight: 500, wordBreak: 'break-word' }}
                          >
                            {entry.data.content}
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                            {entry.data.isShredded ? '⚡️ 烦恼已模糊封存 · ' : '❤️ 珍藏心底 · '}
                            {new Date(entry.ts).toLocaleString('zh-CN')}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost"
                        onClick={() => switchTab('mood')}
                      >
                        查看 ›
                      </button>
                    </>
                  )}
                </div>
              ))}
          </div>
        </div>
      )}

      {/* 2. VALUE LEDGER (值/需/耗 & 主/复/偶 + 锁定还贷自动同步类目) */}
      {tab === 'ledger' && (
        <div className="split-sidebar-left">
          <form
            className="surface-card"
            onSubmit={(e) => {
              e.preventDefault();
              const amt = Number(valAmount);
              if (!(amt > 0)) {
                notify('请输入大于 0 的金额', 'error');
                return;
              }
              if (valCategory.trim() === REPAYMENT_SYNC_CATEGORY) {
                notify(
                  `「${REPAYMENT_SYNC_CATEGORY}」为只读自动同步类目，不可手动录入，请前往「财富账户」打卡还款自动生成`,
                  'error'
                );
                return;
              }
              saveValueRecord({
                billType,
                amount: amt,
                type: valType,
                category: valCategory.trim() || (billType === '支出' ? '日常消费' : '其他收入'),
                tags: [],
                note: valNote.trim(),
                createdAt: Date.now(),
              });
              setValAmount('');
              setValNote('');
            }}
            style={{ display: 'flex', flexDirection: 'column', gap: 14, alignSelf: 'start' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <h3 style={{ margin: 0, fontSize: 16 }}>价值记账</h3>
              <div className="segmented-bar">
                <button
                  type="button"
                  className={`segmented-tab ${billType === '支出' ? 'active' : ''}`}
                  onClick={() => {
                    setBillType('支出');
                    setValType('gui');
                    setValCategory('餐饮三餐');
                  }}
                >
                  流出 · 支出
                </button>
                <button
                  type="button"
                  className={`segmented-tab ${billType === '收入' ? 'active' : ''}`}
                  onClick={() => {
                    setBillType('收入');
                    setValType('core');
                    setValCategory('主业薪资');
                  }}
                >
                  流入 · 收入
                </button>
              </div>
            </div>

            <div className="form-field">
              <label className="form-label">金额 (¥) *</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                className="input-field tabular"
                style={{ fontSize: 18, fontWeight: 700 }}
                value={valAmount}
                onChange={(e) => setValAmount(e.target.value)}
                placeholder="0.00"
                required
              />
            </div>

            <div className="form-field">
              <label className="form-label">
                {billType === '支出' ? '消费价值定性 (值 / 需 / 耗)' : '收入结构定性 (主 / 复 / 偶)'}
              </label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {(billType === '支出' ? EXPENSE_PHILOSOPHIES : INCOME_PHILOSOPHIES).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setValType(p.id)}
                    style={{
                      padding: '9px 12px',
                      borderRadius: 10,
                      border:
                        valType === p.id
                          ? '2px solid var(--accent-primary)'
                          : '1px solid var(--border-subtle)',
                      background: valType === p.id ? 'var(--accent-soft)' : 'var(--bg-surface)',
                      textAlign: 'left',
                    }}
                  >
                    <div style={{ fontWeight: 650, fontSize: 13 }}>{p.label}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                      {p.desc}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="form-field">
              <label className="form-label">
                账本分类（输入新分类保存后将自动加入你的个人快捷标签，仅自己可见）
              </label>
              {renderLedgerCategoryChips(billType, valCategory, setValCategory, true)}
              <input
                className="input-field"
                value={valCategory}
                onChange={(e) => setValCategory(e.target.value)}
                placeholder={billType === '支出' ? '选择上方分类，或直接输入新分类（如：宠物开销）' : '选择上方分类，或直接输入新分类（如：年终奖金）'}
              />
              {billType === '支出' && (
                <div
                  style={{
                    marginTop: 4,
                    padding: '8px 10px',
                    borderRadius: 8,
                    background: 'var(--color-repay-bg)',
                    fontSize: 11.5,
                    color: 'var(--text-secondary)',
                    lineHeight: 1.5,
                  }}
                >
                  <Lock
                    size={11}
                    style={{
                      display: 'inline',
                      verticalAlign: '-1px',
                      marginRight: 4,
                      color: 'var(--color-repay)',
                    }}
                  />
                  <strong style={{ color: 'var(--color-repay)' }}>
                    「{REPAYMENT_SYNC_CATEGORY}」
                  </strong>{' '}
                  已锁定为财富账户还款自动同步专属类目，不可手动输入或编辑。
                </div>
              )}
            </div>

            <div className="form-field">
              <label className="form-label">备注心得</label>
              <input
                className="input-field"
                value={valNote}
                onChange={(e) => setValNote(e.target.value)}
                placeholder="这笔钱带来了什么真实价值？"
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={valCategory.trim() === REPAYMENT_SYNC_CATEGORY}
            >
              <Plus size={15} /> 记入价值账本
            </button>
          </form>

          <div className="surface-card">
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 12 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 16 }}>账本历史明细 ({filteredValues.length})</h3>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                  点击下方卡片可随时切换「日常支出」与「还贷支出」独立核算视图
                </div>
              </div>
              <div className="segmented-bar">
                <button
                  type="button"
                  className={`segmented-tab ${repayFilter === 'exclude_repay' ? 'active' : ''}`}
                  onClick={() => setRepayFilter('exclude_repay')}
                >
                  日常(不含还贷)
                </button>
                <button
                  type="button"
                  className={`segmented-tab ${repayFilter === 'include_repay' ? 'active' : ''}`}
                  onClick={() => setRepayFilter('include_repay')}
                >
                  全部(含还贷)
                </button>
                <button
                  type="button"
                  className={`segmented-tab ${repayFilter === 'only_repay' ? 'active' : ''}`}
                  onClick={() => setRepayFilter('only_repay')}
                >
                  仅还贷
                </button>
              </div>
            </div>

            {/* Interactive 3-way Comparison Strip (Daily vs Repay vs Total) */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))',
                gap: 10,
                marginBottom: 14,
              }}
            >
              <button
                type="button"
                onClick={() => setRepayFilter('exclude_repay')}
                style={{
                  textAlign: 'left',
                  padding: '10px 12px',
                  borderRadius: 10,
                  border:
                    repayFilter === 'exclude_repay'
                      ? '2px solid var(--accent-primary)'
                      : '1px solid var(--border-subtle)',
                  background:
                    repayFilter === 'exclude_repay' ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                  cursor: 'pointer',
                }}
              >
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>日常支出 (不含还贷)</span>
                  <PrivacyEyeButton size={13} />
                </div>
                <div className="tabular" style={{ fontSize: 16, fontWeight: 700, marginTop: 2 }}>
                  {formatSummaryMoney(dailyExpenseTotal, 'CNY')}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setRepayFilter('only_repay')}
                style={{
                  textAlign: 'left',
                  padding: '10px 12px',
                  borderRadius: 10,
                  border:
                    repayFilter === 'only_repay'
                      ? '2px solid var(--color-repay)'
                      : '1px solid var(--border-subtle)',
                  background:
                    repayFilter === 'only_repay' ? 'var(--color-repay-bg)' : 'var(--bg-subtle)',
                  cursor: 'pointer',
                }}
              >
                <div style={{ fontSize: 11.5, color: 'var(--color-repay)', fontWeight: 600 }}>
                  🔒 还贷与信用还款
                </div>
                <div
                  className="tabular"
                  style={{ fontSize: 16, fontWeight: 700, marginTop: 2, color: 'var(--color-repay)' }}
                >
                  {formatSummaryMoney(repayExpenseTotal, 'CNY')}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setRepayFilter('include_repay')}
                style={{
                  textAlign: 'left',
                  padding: '10px 12px',
                  borderRadius: 10,
                  border:
                    repayFilter === 'include_repay'
                      ? '2px solid var(--accent-primary)'
                      : '1px solid var(--border-subtle)',
                  background:
                    repayFilter === 'include_repay' ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                  cursor: 'pointer',
                }}
              >
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                  全部总支出 (含还贷)
                </div>
                <div className="tabular" style={{ fontSize: 16, fontWeight: 700, marginTop: 2 }}>
                  {formatSummaryMoney(allExpenseTotal, 'CNY')}
                </div>
              </button>
            </div>

            {filteredValues.length === 0 ? (
              <div className="empty-state">
                <div style={{ fontSize: 24 }}>📒</div>
                <div style={{ fontWeight: 600 }}>当前时间与筛选条件下暂无账本记录</div>
                <div style={{ fontSize: 12 }}>
                  可切换上方时间范围或切换「日常支出 / 全部支出 / 仅看还贷」筛选器
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {filteredValues.map((v) => {
                  const lockedRepay = isRepaymentValueRecord(v);
                  return (
                    <div
                      key={v.id}
                      className="timeline-row"
                      style={{
                        padding: '12px 14px',
                        borderRadius: 10,
                        border: lockedRepay
                          ? '1px solid color-mix(in srgb, var(--color-repay) 28%, var(--border-subtle))'
                          : '1px solid var(--border-subtle)',
                        background: lockedRepay ? 'var(--color-repay-bg)' : undefined,
                      }}
                    >
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          {renderPhilosophyBadge(v)}
                          <strong>{v.category}</strong>
                          {lockedRepay && (
                            <span className="badge badge-neutral">
                              <Lock size={10} /> 自动同步 · 不可编辑
                            </span>
                          )}
                          <span style={{ fontSize: 12, color: 'var(--text-muted)' }} className="tabular">
                            {new Date(v.createdAt).toLocaleDateString('zh-CN')}
                          </span>
                        </div>
                        {v.note && (
                          <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 4, wordBreak: 'break-word' }}>
                            {v.note}
                          </div>
                        )}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
                        <strong
                          className="tabular"
                          style={{
                            fontSize: 15.5,
                            color:
                              v.billType === '收入'
                                ? 'var(--color-gui)'
                                : lockedRepay
                                ? 'var(--color-repay)'
                                : 'var(--text-primary)',
                          }}
                        >
                          {v.billType === '收入' ? '+' : '-'}
                          {formatMoney(v.amount, 'CNY')}
                        </strong>
                        {lockedRepay ? (
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ padding: '4px 8px', fontSize: 11.5 }}
                            title="只读自动同步记录，点击前往财富账户管理还款流水"
                            onClick={() => {
                              if (onJumpToWealth) {
                                onJumpToWealth();
                              } else {
                                deleteValueRecord(v.id);
                              }
                            }}
                          >
                            <Lock size={11} /> {onJumpToWealth ? '财富账户' : '只读'}
                            {onJumpToWealth && <ArrowUpRight size={11} />}
                          </button>
                        ) : (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <button
                              type="button"
                              className="btn btn-sm"
                              style={{ padding: '4px 9px', fontSize: 12 }}
                              title="修改该笔账本记录"
                              onClick={() => openEditValueRecord(v)}
                            >
                              <Pencil size={12} /> 修改
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              style={{ width: 28, height: 28 }}
                              title="删除该笔账本记录"
                              onClick={() => deleteValueRecord(v.id)}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3. SHOPPING COOLDOWN POOL & WISHLIST */}
      {tab === 'cooling' && (
        <div className="split-sidebar-left">
          <form
            className="surface-card"
            onSubmit={(e) => {
              e.preventDefault();
              if (!seedTitle.trim()) {
                notify('请输入想买的商品名称', 'error');
                return;
              }
              saveSeedCoolingItem({
                title: seedTitle.trim(),
                price: Math.max(0, Number(seedPrice) || 0),
                itemUrl: seedUrl.trim() || undefined,
                channel: seedChannel.trim() || undefined,
                reasonTags: seedReasons,
                createdAt: Date.now(),
                status: seedMode === 'cooling' ? 'cooling' : 'active',
                coolingAt: seedMode === 'cooling' ? Date.now() : null,
                durationHours: seedMode === 'cooling' ? coolHours : null,
                triggerReason: seedMode === 'cooling' ? triggerReason : undefined,
                note: seedNote.trim(),
              });
              setSeedTitle('');
              setSeedPrice('');
              setSeedUrl('');
              setSeedNote('');
            }}
            style={{ display: 'flex', flexDirection: 'column', gap: 12, alignSelf: 'start' }}
          >
            <div className="segmented-bar">
              <button
                type="button"
                className={`segmented-tab ${seedMode === 'cooling' ? 'active' : ''}`}
                onClick={() => setSeedMode('cooling')}
              >
                <Snowflake size={14} /> 放入购物冷静池
              </button>
              <button
                type="button"
                className={`segmented-tab ${seedMode === 'seed' ? 'active' : ''}`}
                onClick={() => setSeedMode('seed')}
              >
                <Sprout size={14} /> 记入种草清单
              </button>
            </div>

            <div className="form-field">
              <label className="form-label">粘贴电商商品链接或分享口令（选填）</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  className="input-field"
                  style={{ flex: 1 }}
                  value={seedUrl}
                  onChange={(e) => setSeedUrl(e.target.value)}
                  placeholder="京东、淘宝、拼多多链接..."
                />
                <button type="button" className="btn btn-sm" onClick={parseProductLink}>
                  <Link2 size={13} /> 提取
                </button>
              </div>
            </div>

            <div className="form-field">
              <label className="form-label">商品名称 *</label>
              <input
                className="input-field"
                value={seedTitle}
                onChange={(e) => setSeedTitle(e.target.value)}
                placeholder="例如：Switch 掌机、Dyson 吹风机..."
                required
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div className="form-field">
                <label className="form-label">意向价格 (¥)</label>
                <input
                  type="number"
                  step="0.01"
                  className="input-field tabular"
                  value={seedPrice}
                  onChange={(e) => setSeedPrice(e.target.value)}
                  placeholder="0.00"
                />
              </div>
              <div className="form-field">
                <label className="form-label">购买渠道</label>
                <input
                  className="input-field"
                  value={seedChannel}
                  onChange={(e) => setSeedChannel(e.target.value)}
                  placeholder="淘宝 / 京东 / 官网"
                />
              </div>
            </div>

            {seedMode === 'cooling' ? (
              <>
                <div className="form-field">
                  <label className="form-label">❄️ 需要冷静多久？</label>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {[
                      [3, '3小时 (微上头)'],
                      [24, '24小时 (隔夜冷静)'],
                      [72, '72小时 (3天审视)'],
                      [168, '7天 (大件慎重)'],
                    ].map(([hrs, label]) => (
                      <button
                        key={hrs}
                        type="button"
                        className={`pill-chip ${coolHours === hrs ? 'active' : ''}`}
                        onClick={() => setCoolHours(Number(hrs))}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="form-field">
                  <label className="form-label">🤔 冲动诱因来源</label>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {TRIGGER_REASONS.map((tr) => (
                      <button
                        key={tr}
                        type="button"
                        className={`pill-chip ${triggerReason === tr ? 'active' : ''}`}
                        onClick={() => setTriggerReason(tr)}
                      >
                        {tr}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <div className="form-field">
                <label className="form-label">💓 心动理由（多选）</label>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {REASON_TAGS.map((rt) => (
                    <button
                      key={rt}
                      type="button"
                      className={`pill-chip ${seedReasons.includes(rt) ? 'active' : ''}`}
                      onClick={() =>
                        setSeedReasons((prev) =>
                          prev.includes(rt) ? prev.filter((x) => x !== rt) : [...prev, rt]
                        )
                      }
                    >
                      {rt}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="form-field">
              <label className="form-label">备注</label>
              <input
                className="input-field"
                value={seedNote}
                onChange={(e) => setSeedNote(e.target.value)}
                placeholder="写下买它的真实场景或替代方案..."
              />
            </div>

            <button type="submit" className="btn btn-primary">
              {seedMode === 'cooling' ? (
                <>
                  <Snowflake size={15} /> 开启冷静倒计时
                </>
              ) : (
                <>
                  <Sprout size={15} /> 存入种草清单
                </>
              )}
            </button>
          </form>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Active Cooling Pool */}
            <div className="surface-card">
              <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>
                ❄️ 购物冷静池 ({seedItems.filter((s) => s.status === 'cooling').length})
              </h3>
              {seedItems.filter((s) => s.status === 'cooling').length === 0 ? (
                <p style={{ color: 'var(--text-muted)', margin: 0 }}>
                  冷静池空空如也 · 保持理性，消费自由 🧊
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {seedItems
                    .filter((s) => s.status === 'cooling')
                    .map((item) => {
                      const startMs = item.coolingAt || item.createdAt;
                      const totalMs = (item.durationHours || 24) * 3600000;
                      const elapsed = Math.max(0, nowTick - startMs);
                      const pct = Math.min(100, Math.round((elapsed / totalMs) * 100));
                      const remMs = Math.max(0, totalMs - elapsed);
                      const remHrs = Math.floor(remMs / 3600000);
                      const remMins = Math.floor((remMs % 3600000) / 60000);
                      const finished = remMs === 0;

                      return (
                        <div
                          key={item.id}
                          style={{
                            padding: 14,
                            borderRadius: 12,
                            border: '1px solid var(--border-strong)',
                            background: 'var(--bg-subtle)',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                              <img
                                src={resolveIconUrl(item.imagePath || 'basic_1.png')}
                                alt=""
                                style={{ width: 36, height: 36, objectFit: 'contain' }}
                              />
                              <div>
                                <strong style={{ fontSize: 15 }}>{item.title}</strong>
                                <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                                  诱因：{item.triggerReason || '冲动消费'}
                                  {item.channel ? ` · ${item.channel}` : ''}
                                </div>
                              </div>
                            </div>
                            <strong className="tabular" style={{ fontSize: 16 }}>
                              {formatMoney(item.price, 'CNY')}
                            </strong>
                          </div>

                          {/* Countdown bar */}
                          <div style={{ margin: '12px 0 8px' }}>
                            <div
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                fontSize: 12,
                                marginBottom: 4,
                              }}
                              className="tabular"
                            >
                              <span>
                                {finished
                                  ? '✨ 冷静期已满，可以理性做决定了'
                                  : `❄️ 冷静中 · 还剩 ${remHrs} 小时 ${remMins} 分钟解冻`}
                              </span>
                              <span>{pct}%</span>
                            </div>
                            <div
                              style={{
                                height: 7,
                                borderRadius: 99,
                                background: 'var(--bg-surface)',
                                overflow: 'hidden',
                              }}
                            >
                              <div
                                style={{
                                  width: `${pct}%`,
                                  height: '100%',
                                  background: finished ? 'var(--color-gui)' : 'var(--color-core)',
                                }}
                              />
                            </div>
                          </div>

                          {item.note && (
                            <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 10 }}>
                              {item.note}
                            </div>
                          )}

                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              onClick={() => finalizeCoolingItem(item.id, 'rejected')}
                            >
                              <Scissors size={13} /> 彻底拔草（省下 ¥{item.price}）
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => {
                                if (!finished) {
                                  setEarlyBuyWarningItem(item);
                                } else {
                                  finalizeCoolingItem(item.id, 'purchased');
                                }
                              }}
                            >
                              <ShoppingBag size={13} /> 确认购买
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-ghost"
                              onClick={() => finalizeCoolingItem(item.id, 'back_to_seed')}
                            >
                              退回种草清单
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>

            {/* Active Wishlist */}
            <div className="surface-card">
              <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>
                🌱 种草清单 ({seedItems.filter((s) => s.status === 'active').length})
              </h3>
              {seedItems.filter((s) => s.status === 'active').length === 0 ? (
                <p style={{ color: 'var(--text-muted)', margin: 0 }}>暂无种草心愿</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {seedItems
                    .filter((s) => s.status === 'active')
                    .map((item) => (
                      <div
                        key={item.id}
                        className="timeline-row"
                        style={{
                          padding: '12px 14px',
                          borderRadius: 10,
                          border: '1px solid var(--border-subtle)',
                        }}
                      >
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontWeight: 650 }}>
                            {item.title}{' '}
                            <span className="tabular" style={{ color: 'var(--accent-brand)' }}>
                              {formatMoney(item.price, 'CNY')}
                            </span>
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                            {item.reasonTags.join(' · ')} {item.note ? ` — ${item.note}` : ''}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => moveSeedToCooling(item.id, 24, '💓 心动审视')}
                          >
                            <Snowflake size={13} /> 移入冷静池
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => finalizeCoolingItem(item.id, 'purchased')}
                          >
                            直接购买
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            style={{ width: 28, height: 28 }}
                            onClick={() => deleteSeedItem(item.id)}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </div>

            {/* Finalized History (Rejected Savings & Purchased -> Sync to Goods) */}
            <div className="surface-card">
              <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>决策归档（已拔草省钱 & 已购同步）</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {seedItems
                  .filter((s) => s.status === 'rejected' || s.status === 'purchased')
                  .map((item) => (
                    <div
                      key={item.id}
                      className="timeline-row"
                      style={{
                        padding: '10px 12px',
                        borderRadius: 10,
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <span
                          className={`badge ${
                            item.status === 'rejected' ? 'badge-gui' : 'badge-core'
                          }`}
                          style={{ marginRight: 8 }}
                        >
                          {item.status === 'rejected' ? '✂️ 已拔草省钱' : '🛍️ 已确认购入'}
                        </span>
                        <strong>{item.title}</strong>{' '}
                        <span className="tabular">({formatMoney(item.price, 'CNY')})</span>
                      </div>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                        {item.status === 'purchased' && !item.syncedGoodsId && (
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            onClick={() => syncPurchasedSeedToGoods(item.id, 1)}
                          >
                            <ArrowRightCircle size={13} /> 同步到物品资产
                          </button>
                        )}
                        {item.syncedGoodsId && (
                          <span className="badge badge-xu">已同步至物品库</span>
                        )}
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 28, height: 28 }}
                          onClick={() => deleteSeedItem(item.id)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4. TIME SLICES */}
      {tab === 'time' && (
        <div className="split-sidebar-left">
          <form
            className="surface-card"
            onSubmit={(e) => {
              e.preventDefault();
              saveTimeSlice({
                durationMinutes: Math.max(5, timeMins),
                createdAt: Date.now(),
                categoryType: timeType,
                tags: timeSelectedTags.length > 0 ? timeSelectedTags : ['日常'],
                note: timeNote.trim(),
              });
              setTimeNote('');
            }}
            style={{ display: 'flex', flexDirection: 'column', gap: 14, alignSelf: 'start' }}
          >
            <h3 style={{ margin: 0, fontSize: 16 }}>⏳ 记录一段专注或生活时间</h3>

            <div className="form-field">
              <label className="form-label">
                <span>时长（分钟）</span>
                <strong className="tabular">{timeMins} 分钟</strong>
              </label>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
                {[15, 30, 45, 60, 90, 120, 180].map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`pill-chip ${timeMins === m ? 'active' : ''}`}
                    onClick={() => setTimeMins(m)}
                  >
                    {m}分
                  </button>
                ))}
              </div>
              <input
                type="range"
                min="10"
                max="300"
                step="5"
                value={timeMins}
                onChange={(e) => setTimeMins(Number(e.target.value))}
              />
            </div>

            <div className="form-field">
              <label className="form-label">时间价值定性</label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {[
                  ['gui', '🟢 值 · 投资与成长', '深度工作、学习新技能、运动健身、阅读与陪伴家人'],
                  ['xu', '⚪️ 需 · 生存与恢复', '睡眠、三餐、通勤交通、日常家务与必要休息'],
                  ['fou', '🔴 耗 · 虚度与消耗', '漫无目的刷短视频、焦虑内耗、低效琐事消磨'],
                ].map(([k, title, desc]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setTimeType(k as 'gui' | 'xu' | 'fou')}
                    style={{
                      padding: '8px 12px',
                      borderRadius: 10,
                      border:
                        timeType === k
                          ? '2px solid var(--accent-primary)'
                          : '1px solid var(--border-subtle)',
                      background: timeType === k ? 'var(--accent-soft)' : 'var(--bg-surface)',
                      textAlign: 'left',
                    }}
                  >
                    <div style={{ fontWeight: 600 }}>{title}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>{desc}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="form-field">
              <label className="form-label">活动标签</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {TIME_TAGS.map((tg) => (
                  <button
                    key={tg}
                    type="button"
                    className={`pill-chip ${timeSelectedTags.includes(tg) ? 'active' : ''}`}
                    onClick={() =>
                      setTimeSelectedTags((prev) =>
                        prev.includes(tg) ? prev.filter((x) => x !== tg) : [...prev, tg]
                      )
                    }
                  >
                    {tg}
                  </button>
                ))}
              </div>
            </div>

            <div className="form-field">
              <label className="form-label">备注</label>
              <input
                className="input-field"
                value={timeNote}
                onChange={(e) => setTimeNote(e.target.value)}
                placeholder="记录这段时间的产出或感受..."
              />
            </div>

            <button type="submit" className="btn btn-primary">
              <Plus size={15} /> 记录时间切片
            </button>
          </form>

          <div className="surface-card">
            <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>时间轨迹记录 ({filteredTimes.length})</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {filteredTimes.map((t) => (
                <div
                  key={t.id}
                  className="timeline-row"
                  style={{
                    padding: '12px 14px',
                    borderRadius: 10,
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span
                        className={`badge ${
                          t.categoryType === 'gui'
                            ? 'badge-gui'
                            : t.categoryType === 'xu'
                            ? 'badge-xu'
                            : 'badge-fou'
                        }`}
                      >
                        {t.categoryType === 'gui'
                          ? '值 · 投资'
                          : t.categoryType === 'xu'
                          ? '需 · 恢复'
                          : '耗 · 虚度'}
                      </span>
                      <strong>{t.tags.join(' · ')}</strong>
                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        {new Date(t.createdAt).toLocaleString('zh-CN')}
                      </span>
                    </div>
                    {t.note && (
                      <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 4 }}>
                        {t.note}
                      </div>
                    )}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
                    <strong className="tabular">{t.durationMinutes} 分钟</strong>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 28, height: 28 }}
                      onClick={() => deleteTimeSlice(t.id)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 5. MOOD TREEHOLE (珍藏心底 vs 粉碎封存) */}
      {tab === 'mood' && (
        <div className="split-sidebar-left">
          <div className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 14, alignSelf: 'start' }}>
            <h3 style={{ margin: 0, fontSize: 16 }}>💭 记录当下的心情与感悟</h3>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {MOOD_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => setMoodEmoji(em)}
                  style={{
                    fontSize: 22,
                    width: 40,
                    height: 40,
                    borderRadius: 10,
                    border:
                      moodEmoji === em
                        ? '2px solid var(--accent-primary)'
                        : '1px solid var(--border-subtle)',
                    background: moodEmoji === em ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                  }}
                >
                  {em}
                </button>
              ))}
            </div>

            <textarea
              rows={4}
              className="textarea-field"
              value={moodText}
              onChange={(e) => setMoodText(e.target.value)}
              placeholder="写下这一刻的真实心境、顿悟或想吐露的烦闷..."
            />

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  if (!moodText.trim()) return;
                  saveMoodLog({
                    emoji: moodEmoji,
                    content: moodText.trim(),
                    createdAt: Date.now(),
                    type: 'keep',
                    isShredded: false,
                  });
                  setMoodText('');
                }}
              >
                <Heart size={14} /> ❤️ 珍藏心底（清晰保存在生活流时间线）
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  if (!moodText.trim()) return;
                  saveMoodLog({
                    emoji: moodEmoji,
                    content: moodText.trim(),
                    createdAt: Date.now(),
                    type: 'shred',
                    isShredded: true,
                  });
                  setMoodText('');
                }}
              >
                <Zap size={14} /> ⚡️ 粉碎封存（毛玻璃模糊遮罩，放下翻篇）
              </button>
            </div>
            <div className="form-hint">
              说明：「粉碎封存」默认对正文进行高斯模糊保护且永不进入 AI 复盘候选列表；若需彻底抹除，可点击记录右侧删除图标。
            </div>
          </div>

          <div className="surface-card">
            <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>情绪与心路历程 ({filteredMoods.length})</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {filteredMoods.map((m) => {
                const isPeek = peekedMoodIds.includes(m.id);
                return (
                  <div
                    key={m.id}
                    className="timeline-row"
                    style={{
                      padding: 14,
                      borderRadius: 12,
                      border: '1px solid var(--border-subtle)',
                      alignItems: 'flex-start',
                    }}
                  >
                    <div style={{ display: 'flex', gap: 12, minWidth: 0, flex: 1 }}>
                      <span style={{ fontSize: 25, flexShrink: 0 }}>{m.emoji}</span>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
                          <span className={`badge ${m.isShredded ? 'badge-xu' : 'badge-gui'}`}>
                            {m.isShredded ? '⚡️ 已模糊封存' : '❤️ 珍藏心底'}
                          </span>
                          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                            {new Date(m.createdAt).toLocaleString('zh-CN')}
                          </span>
                        </div>
                        <p
                          className={
                            m.isShredded
                              ? `mood-shredded-text ${isPeek ? 'peek' : ''}`
                              : ''
                          }
                          style={{ margin: 0, fontSize: 14, wordBreak: 'break-word' }}
                        >
                          {m.content}
                        </p>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                      {m.isShredded ? (
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          onClick={() =>
                            setPeekedMoodIds((prev) =>
                              prev.includes(m.id)
                                ? prev.filter((x) => x !== m.id)
                                : [...prev, m.id]
                            )
                          }
                        >
                          <Eye size={13} /> {isPeek ? '恢复模糊' : '临时查看'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          onClick={() => shredMoodLog(m.id)}
                        >
                          <Zap size={13} /> 封存
                        </button>
                      )}
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 28, height: 28 }}
                        title="彻底删除记录"
                        onClick={() => deleteMoodLog(m.id)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Rational Early-Buy Confirmation Modal */}
      {earlyBuyWarningItem && (
        <div className="modal-backdrop" onClick={() => setEarlyBuyWarningItem(null)}>
          <div
            className="modal-panel"
            style={{ maxWidth: 440 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--color-fou)' }}>
                <AlertTriangle size={18} />
                <h3>⏳ 冷静观察期尚未结束</h3>
              </div>
            </div>
            <div className="modal-body">
              <p style={{ margin: '0 0 12px', fontSize: 14.5, lineHeight: 1.65 }}>
                「<strong>{earlyBuyWarningItem.title}</strong>」仍处于你设定的冷静倒计时内。建议等冷静期满后再做最终决定，避免因一时冲动购入低频闲置物品。确定现在提前记录购入吗？
              </p>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  finalizeCoolingItem(earlyBuyWarningItem.id, 'purchased');
                  setEarlyBuyWarningItem(null);
                }}
              >
                确认已购入
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setEarlyBuyWarningItem(null)}
              >
                继续冷静观察 🧊
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Value Ledger Record Modal */}
      {editingValueRecord && (
        <div className="modal-backdrop" onClick={() => setEditingValueRecord(null)}>
          <div
            className="modal-panel"
            style={{ maxWidth: 520 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Pencil size={16} color="var(--accent-primary)" />
                修改价值账本记录
              </h3>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setEditingValueRecord(null)}
              >
                <X size={16} />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const amt = Number(editAmount);
                if (!(amt > 0)) {
                  notify('请输入大于 0 的金额', 'error');
                  return;
                }
                if (editCategory.trim() === REPAYMENT_SYNC_CATEGORY) {
                  notify(
                    `「${REPAYMENT_SYNC_CATEGORY}」为只读自动同步类目，不可手动设为该分类`,
                    'error'
                  );
                  return;
                }
                saveValueRecord({
                  id: editingValueRecord.id,
                  billType: editBillType,
                  amount: amt,
                  type: editType,
                  category:
                    editCategory.trim() ||
                    (editBillType === '支出' ? '日常消费' : '其他收入'),
                  tags: editingValueRecord.tags || [],
                  note: editNote.trim(),
                  imagePath: editingValueRecord.imagePath,
                  createdAt: mergeDateWithOriginalTime(
                    editDate,
                    editingValueRecord.createdAt
                  ),
                });
                if (isAuthenticated) {
                  setEditingValueRecord(null);
                }
              }}
            >
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 8,
                  }}
                >
                  <span style={{ fontSize: 13, fontWeight: 600 }}>账单收支方向</span>
                  <div className="segmented-bar">
                    <button
                      type="button"
                      className={`segmented-tab ${editBillType === '支出' ? 'active' : ''}`}
                      onClick={() => {
                        setEditBillType('支出');
                        if (!['gui', 'xu', 'fou', 'later'].includes(editType)) {
                          setEditType('gui');
                        }
                      }}
                    >
                      流出 · 支出
                    </button>
                    <button
                      type="button"
                      className={`segmented-tab ${editBillType === '收入' ? 'active' : ''}`}
                      onClick={() => {
                        setEditBillType('收入');
                        if (!['core', 'sleep', 'luck', 'later'].includes(editType)) {
                          setEditType('core');
                        }
                      }}
                    >
                      流入 · 收入
                    </button>
                  </div>
                </div>

                <div className="form-grid">
                  <div className="form-field">
                    <label className="form-label">金额 (¥) *</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      className="input-field tabular"
                      style={{ fontSize: 16, fontWeight: 700 }}
                      value={editAmount}
                      onChange={(e) => setEditAmount(e.target.value)}
                      required
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">记账日期 *</label>
                    <input
                      type="date"
                      className="input-field tabular"
                      value={editDate}
                      onChange={(e) => setEditDate(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="form-field">
                  <label className="form-label">
                    {editBillType === '支出'
                      ? '消费价值定性 (值 / 需 / 耗)'
                      : '收入结构定性 (主 / 复 / 偶)'}
                  </label>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {(editBillType === '支出'
                      ? EXPENSE_PHILOSOPHIES
                      : INCOME_PHILOSOPHIES
                    ).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setEditType(p.id)}
                        style={{
                          padding: '8px 11px',
                          borderRadius: 10,
                          border:
                            editType === p.id
                              ? '2px solid var(--accent-primary)'
                              : '1px solid var(--border-subtle)',
                          background:
                            editType === p.id ? 'var(--accent-soft)' : 'var(--bg-surface)',
                          textAlign: 'left',
                        }}
                      >
                        <div style={{ fontWeight: 650, fontSize: 13 }}>{p.label}</div>
                        <div
                          style={{
                            fontSize: 11.5,
                            color: 'var(--text-secondary)',
                            marginTop: 2,
                          }}
                        >
                          {p.desc}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="form-field">
                  <label className="form-label">账本分类</label>
                  {renderLedgerCategoryChips(editBillType, editCategory, setEditCategory, false)}
                  <input
                    className="input-field"
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value)}
                    placeholder={
                      editBillType === '支出'
                        ? '选择上方分类，或直接输入新分类（如：宠物开销）'
                        : '选择上方分类，或直接输入新分类（如：年终奖金）'
                    }
                  />
                </div>

                <div className="form-field">
                  <label className="form-label">备注心得</label>
                  <input
                    className="input-field"
                    value={editNote}
                    onChange={(e) => setEditNote(e.target.value)}
                    placeholder="这笔钱带来了什么真实价值？"
                  />
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn"
                  onClick={() => setEditingValueRecord(null)}
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={editCategory.trim() === REPAYMENT_SYNC_CATEGORY}
                >
                  <Check size={14} /> 保存修改
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
