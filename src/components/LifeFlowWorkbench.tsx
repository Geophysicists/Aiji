import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightCircle,
  Clock,
  Eye,
  Heart,
  Link2,
  Plus,
  Scissors,
  ShoppingBag,
  Snowflake,
  Sparkles,
  Sprout,
  Trash2,
  Wallet,
  Zap,
} from 'lucide-react';
import {
  ExpensePhilosophyType,
  IncomePhilosophyType,
  SeedCoolingItem,
  ValuePhilosophyType,
} from '../types/models';
import { useWorkbench } from '../store/WorkbenchContext';
import { formatMoney } from '../utils/calculators';
import { resolveIconUrl } from '../data/iconCatalog';

export type LifeFlowSubTab = 'overview' | 'ledger' | 'cooling' | 'time' | 'mood';

interface Props {
  activeSubTab?: LifeFlowSubTab;
  onChangeSubTab?: (tab: LifeFlowSubTab) => void;
}

const EXPENSE_PHILOSOPHIES: Array<{
  id: ExpensePhilosophyType;
  label: string;
  badgeClass: string;
  desc: string;
}> = [
  {
    id: 'gui',
    label: '🟢 归 · 值得投资',
    badgeClass: 'badge-gui',
    desc: '考证学习、健康运动、趁手工具。让未来的你感谢现在的你的投入。',
  },
  {
    id: 'xu',
    label: '⚪️ 需 · 维持生存',
    badgeClass: 'badge-xu',
    desc: '房租、三餐、日常通勤。维持生活底线的必要开支，追求合理性价比。',
  },
  {
    id: 'fou',
    label: '🔴 否 · 冲动浪费',
    badgeClass: 'badge-fou',
    desc: '冲动凑单、吃灰摆件、无效社交。复盘中需要极力识别和减少的黑洞。',
  },
  {
    id: 'later',
    label: '⏳ 待 · 稍后复盘',
    badgeClass: 'badge-xu',
    desc: '当下无法判断属性？先记下来，留给晚间或周末复盘时再做灵魂审问。',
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
    label: '🔵 核 · 劳动护城河',
    badgeClass: 'badge-core',
    desc: '工资、兼职、劳务报酬。用时间和专业技能筑起的生活底气。',
  },
  {
    id: 'sleep',
    label: '🟣 睡 · 被动复利',
    badgeClass: 'badge-sleep',
    desc: '股息、利息、房租、数字版税。脱离劳动时间依然在24小时增长的资产加速器。',
  },
  {
    id: 'luck',
    label: '🟠 幸 · 意外之喜',
    badgeClass: 'badge-luck',
    desc: '红包、中奖、理赔、馈赠。生活给予的额外彩蛋，心存感激但不产生依赖。',
  },
  {
    id: 'later',
    label: '⏳ 待 · 暂不定义',
    badgeClass: 'badge-xu',
    desc: '混合入账或暂未拆分，先入袋为安。',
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
}) => {
  const {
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
    notify,
  } = useWorkbench();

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

  // Time Range Filter
  const [rangePreset, setRangePreset] = useState<'today' | 'week' | 'month' | 'all' | 'custom'>('month');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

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

  const filteredValues = useMemo(
    () => valueRecords.filter((r) => inRange(r.createdAt)).sort((a, b) => b.createdAt - a.createdAt),
    [valueRecords, rangePreset, customStart, customEnd]
  );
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

  // Totals
  const periodExpense = filteredValues
    .filter((v) => v.billType === '支出')
    .reduce((a, b) => a + b.amount, 0);
  const periodIncome = filteredValues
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

    // Extract title from share text like "【京东】Sony耳机 ¥1980 https://..."
    const textBeforeUrl = raw.replace(/https?:\/\/\S+/g, '').replace(/[【】[\]]/g, ' ').trim();
    if (textBeforeUrl && !seedTitle) {
      const priceInShare = textBeforeUrl.match(/[¥￥]\s*(\d+(?:\.\d{1,2})?)/);
      if (priceInShare && !seedPrice) setSeedPrice(priceInShare[1]);
      const cleanedTitle = textBeforeUrl.replace(/[¥￥]\s*\d+(?:\.\d{1,2})?/, '').trim();
      if (cleanedTitle) setSeedTitle(cleanedTitle.slice(0, 40));
    }
    notify('已尝试从分享口令/链接提取渠道与商品信息，请核对价格');
  };

  const renderPhilosophyBadge = (bill: '支出' | '收入', type: ValuePhilosophyType) => {
    const list = bill === '支出' ? EXPENSE_PHILOSOPHIES : INCOME_PHILOSOPHIES;
    const found = list.find((x) => x.id === type);
    return (
      <span className={`badge ${found?.badgeClass || 'badge-xu'}`}>
        {found?.label || type}
      </span>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Sub-navigation & Date Range Bar */}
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
          <div className="segmented-bar">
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
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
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
        </div>
      </div>

      {/* Summary Strip */}
      <div className="summary-strip" style={{ marginBottom: 0 }}>
        <div className="stat-card" onClick={() => switchTab('ledger')} style={{ cursor: 'pointer' }}>
          <span className="stat-label">期间价值账本支出 / 收入</span>
          <span className="stat-value tabular">
            {formatMoney(periodExpense, 'CNY')}
          </span>
          <span className="stat-sub tabular">
            同期收入 {formatMoney(periodIncome, 'CNY')} · 结余{' '}
            {formatMoney(periodIncome - periodExpense, 'CNY')}
          </span>
        </div>

        <div className="stat-card" onClick={() => switchTab('cooling')} style={{ cursor: 'pointer' }}>
          <span className="stat-label">冷静池已累计帮你拔草省下</span>
          <span className="stat-value tabular" style={{ color: 'var(--color-gui)' }}>
            {formatMoney(totalSavedByCooling, 'CNY')}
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
            <span style={{ fontSize: 14, color: 'var(--color-gui)' }}>
              (归占 {timeInvestRate}%)
            </span>
          </span>
          <span className="stat-sub">滋养身心为「归」，维持生活为「需」，虚度为「否」</span>
        </div>

        <div className="stat-card" onClick={() => switchTab('mood')} style={{ cursor: 'pointer' }}>
          <span className="stat-label">情绪与瞬间感悟</span>
          <span className="stat-value tabular">{filteredMoods.length} 条</span>
          <span className="stat-sub">
            {filteredMoods.filter((m) => !m.isShredded).length} 条归入心底 ·{' '}
            {filteredMoods.filter((m) => m.isShredded).length} 条烦恼已粉碎
          </span>
        </div>
      </div>

      {/* 1. OVERVIEW TIMELINE */}
      {tab === 'overview' && (
        <div className="surface-card">
          <h3 style={{ margin: '0 0 14px', fontSize: 16 }}>日常钱、时间与情绪的去向时间线</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {[
              ...filteredValues.map((v) => ({ kind: 'value' as const, ts: v.createdAt, data: v })),
              ...filteredTimes.map((t) => ({ kind: 'time' as const, ts: t.createdAt, data: t })),
              ...filteredMoods.map((m) => ({ kind: 'mood' as const, ts: m.createdAt, data: m })),
            ]
              .sort((a, b) => b.ts - a.ts)
              .map((entry, idx) => (
                <div
                  key={idx}
                  style={{
                    padding: '12px 14px',
                    borderRadius: 12,
                    border: '1px solid var(--border-subtle)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                  }}
                >
                  {entry.kind === 'value' && (
                    <>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        {renderPhilosophyBadge(entry.data.billType, entry.data.type)}
                        <div>
                          <div style={{ fontWeight: 600 }}>
                            [{entry.data.billType}] {entry.data.category}{' '}
                            {entry.data.note ? `· ${entry.data.note}` : ''}
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                            {new Date(entry.ts).toLocaleString('zh-CN')}
                          </div>
                        </div>
                      </div>
                      <strong
                        className="tabular"
                        style={{
                          color:
                            entry.data.billType === '收入'
                              ? 'var(--color-gui)'
                              : 'var(--text-primary)',
                        }}
                      >
                        {entry.data.billType === '收入' ? '+' : '-'}
                        {formatMoney(entry.data.amount, 'CNY')}
                      </strong>
                    </>
                  )}

                  {entry.kind === 'time' && (
                    <>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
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
                            ? '归(投资)'
                            : entry.data.categoryType === 'xu'
                            ? '需(生存)'
                            : '否(消耗)'}
                        </span>
                        <div>
                          <div style={{ fontWeight: 600 }}>
                            {entry.data.tags.join(' / ')} {entry.data.note ? `· ${entry.data.note}` : ''}
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                            {new Date(entry.ts).toLocaleString('zh-CN')}
                          </div>
                        </div>
                      </div>
                      <span className="tabular" style={{ fontWeight: 600 }}>
                        {entry.data.durationMinutes} 分钟
                      </span>
                    </>
                  )}

                  {entry.kind === 'mood' && (
                    <>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span style={{ fontSize: 22 }}>{entry.data.emoji}</span>
                        <div>
                          <div
                            className={entry.data.isShredded ? 'mood-shredded-text' : ''}
                            style={{ fontWeight: 500 }}
                          >
                            {entry.data.content}
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                            {entry.data.isShredded ? '⚡️ 烦恼已粉碎模糊处理 · ' : '❤️ 归入心底 · '}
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

      {/* 2. VALUE LEDGER (归/需/否 & 核/睡/幸) */}
      {tab === 'ledger' && (
        <div style={{ display: 'grid', gridTemplateColumns: '380px minmax(0, 1fr)', gap: 18 }}>
          <form
            className="surface-card"
            onSubmit={(e) => {
              e.preventDefault();
              const amt = Number(valAmount);
              if (!(amt > 0)) {
                notify('请输入大于 0 的金额', 'error');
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
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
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
                {billType === '支出' ? '消费价值定性 (归 / 需 / 否)' : '收入抗风险结构 (核 / 睡 / 幸)'}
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
              <label className="form-label">账本分类</label>
              <input
                className="input-field"
                value={valCategory}
                onChange={(e) => setValCategory(e.target.value)}
                placeholder={billType === '支出' ? '如：书籍学习、餐饮、通勤、房租' : '如：主业薪资、股息理财、稿费'}
              />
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

            <button type="submit" className="btn btn-primary">
              <Plus size={15} /> 记入价值账本
            </button>
          </form>

          <div className="surface-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
              <h3 style={{ margin: 0, fontSize: 16 }}>账本历史明细 ({filteredValues.length})</h3>
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                目标：减少「否」，控制「需」，增加「归」；守住「核」，养大「睡」，不赌「幸」
              </span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {filteredValues.map((v) => (
                <div
                  key={v.id}
                  style={{
                    padding: '12px 14px',
                    borderRadius: 10,
                    border: '1px solid var(--border-subtle)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 12,
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      {renderPhilosophyBadge(v.billType, v.type)}
                      <strong>{v.category}</strong>
                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }} className="tabular">
                        {new Date(v.createdAt).toLocaleDateString('zh-CN')}
                      </span>
                    </div>
                    {v.note && (
                      <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 4 }}>
                        {v.note}
                      </div>
                    )}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <strong
                      className="tabular"
                      style={{
                        fontSize: 15.5,
                        color: v.billType === '收入' ? 'var(--color-gui)' : 'var(--text-primary)',
                      }}
                    >
                      {v.billType === '收入' ? '+' : '-'}
                      {formatMoney(v.amount, 'CNY')}
                    </strong>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 28, height: 28 }}
                      onClick={() => deleteValueRecord(v.id)}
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

      {/* 3. SHOPPING COOLDOWN POOL & WISHLIST */}
      {tab === 'cooling' && (
        <div style={{ display: 'grid', gridTemplateColumns: '370px minmax(0, 1fr)', gap: 18 }}>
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
                        style={{
                          padding: '12px 14px',
                          borderRadius: 10,
                          border: '1px solid var(--border-subtle)',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 12,
                        }}
                      >
                        <div>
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
                        <div style={{ display: 'flex', gap: 6 }}>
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
                      style={{
                        padding: '10px 12px',
                        borderRadius: 10,
                        border: '1px solid var(--border-subtle)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                      }}
                    >
                      <div>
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
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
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
        <div style={{ display: 'grid', gridTemplateColumns: '360px minmax(0, 1fr)', gap: 18 }}>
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
            <h3 style={{ margin: 0, fontSize: 16 }}>⏳ 刚才这段时间属于？</h3>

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
                  ['gui', '🟢 归 · 投资与成长', '深度工作、学习新技能、运动、冥想、陪伴家人'],
                  ['xu', '⚪️ 需 · 生存与恢复', '睡眠、吃饭、通勤、日常家务休息'],
                  ['fou', '🔴 否 · 虚度与消耗', '漫无目的刷短视频、发呆内耗、无效社交'],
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
              <label className="form-label">做了什么（标签）</label>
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
                placeholder="记录产出或感受..."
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
                  style={{
                    padding: '12px 14px',
                    borderRadius: 10,
                    border: '1px solid var(--border-subtle)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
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
                          ? '归 · 投资'
                          : t.categoryType === 'xu'
                          ? '需 · 生存'
                          : '否 · 消耗'}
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
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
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

      {/* 5. MOOD TREEHOLE (归入心底 vs 粉碎烦恼) */}
      {tab === 'mood' && (
        <div style={{ display: 'grid', gridTemplateColumns: '360px minmax(0, 1fr)', gap: 18 }}>
          <div className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 14, alignSelf: 'start' }}>
            <h3 style={{ margin: 0, fontSize: 16 }}>💭 此刻，在想什么？</h3>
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
              placeholder="记录下这个瞬间的情绪或灵感..."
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
                <Heart size={14} /> ❤️ 归入心底（珍藏在时间线上）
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
                <Zap size={14} /> ⚡️ 粉碎烦恼（列表模糊封存，翻篇向前看）
              </button>
            </div>
            <div className="form-hint">
              说明：「粉碎」在列表中高斯模糊隐藏具体文字；若确实不想保留任何痕迹，请在右侧记录上点击彻底删除。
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
                    style={{
                      padding: 14,
                      borderRadius: 12,
                      border: '1px solid var(--border-subtle)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      gap: 12,
                    }}
                  >
                    <div style={{ display: 'flex', gap: 12 }}>
                      <span style={{ fontSize: 26 }}>{m.emoji}</span>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                          <span className={`badge ${m.isShredded ? 'badge-xu' : 'badge-gui'}`}>
                            {m.isShredded ? '⚡️ 烦恼已粉碎封存' : '❤️ 归入心底'}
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
                          style={{ margin: 0, fontSize: 14 }}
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
                          <Eye size={13} /> {isPeek ? '重新模糊' : '临时查看'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          onClick={() => shredMoodLog(m.id)}
                        >
                          <Zap size={13} /> 粉碎
                        </button>
                      )}
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 28, height: 28 }}
                        title="彻底抹除记录"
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

      {/* Soul Interrogation Early-Buy Warning Modal */}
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
                <h3>🚨 滴滴滴！冲动小魔鬼出现了！</h3>
              </div>
            </div>
            <div className="modal-body">
              <p style={{ margin: '0 0 12px', fontSize: 14.5, lineHeight: 1.65 }}>
                你的钱包正在疯狂颤抖！「<strong>{earlyBuyWarningItem.title}</strong>」的冷静进度条还没拉满，这时候提前下手大概率会沦为“吃灰神器”哦。快放下手机，深呼吸三秒钟！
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
                执意购买
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setEarlyBuyWarningItem(null)}
              >
                再冷静下 🧊
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
