import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Calendar as CalendarIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Edit3,
  FolderCog,
  History,
  List,
  Plus,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  CurrencyCode,
  SubscriptionCycleUnit,
  SubscriptionItem,
  SubscriptionStatus,
} from '../types/models';
import { useWorkbench } from '../store/WorkbenchContext';
import {
  computeSubscriptionMetrics,
  CURRENCIES,
  cycleLabel,
  estimateInitialSubscriptionTotal,
  formatMoney,
  parseLocalDate,
  todayISO,
} from '../utils/calculators';
import { resolveIconUrl } from '../data/iconCatalog';
import { ImagePickerAndEditorModal } from './ImagePickerAndEditorModal';
import { ShareCardStudioModal, ShareStudioInput } from './ShareCardStudioModal';

interface Props {
  initialCalendarMode?: boolean;
}

export const SubscriptionsWorkbench: React.FC<Props> = ({ initialCalendarMode = false }) => {
  const {
    activeSubscriptions,
    subscriptionCategories,
    subscriptionPayments,
    subscriptionPriceHistory,
    settings,
    exchangeRates,
    deleteSubscription,
    saveSubscriptionCategory,
    toggleSubscriptionCategoryStatus,
    deleteSubscriptionCategory,
    addSubscriptionPayment,
    updateSubscriptionPaymentStatus,
    deleteSubscriptionPayment,
    notify,
  } = useWorkbench();

  const [subView, setSubView] = useState<'list' | 'calendar'>(
    initialCalendarMode ? 'calendar' : 'list'
  );
  useEffect(() => {
    setSubView(initialCalendarMode ? 'calendar' : 'list');
  }, [initialCalendarMode]);

  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'lifetime' | 'paused' | 'cancelled'>('all');
  const [catFilter, setCatFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [editingSub, setEditingSub] = useState<SubscriptionItem | null | 'new'>(null);
  const [billsModalSub, setBillsModalSub] = useState<SubscriptionItem | null>(null);
  const [showCatManager, setShowCatManager] = useState(false);
  const [shareInput, setShareInput] = useState<ShareStudioInput | null>(null);

  // Calendar state
  const [calMonth, setCalMonth] = useState(() => {
    const d = new Date();
    return { year: d.getFullYear(), month: d.getMonth() }; // 0-indexed month
  });
  const [selectedCalDate, setSelectedCalDate] = useState<string>(todayISO());

  // Group summary strictly by currency (never cross-add USD & CNY)
  const currencySummaries = useMemo(() => {
    const map = new Map<
      CurrencyCode,
      {
        cumulative: number;
        monthly: number;
        annual: number;
        upcoming30: number;
        count: number;
      }
    >();
    activeSubscriptions.forEach((s) => {
      const m = computeSubscriptionMetrics(s, subscriptionPayments);
      const cur = map.get(s.currency) || {
        cumulative: 0,
        monthly: 0,
        annual: 0,
        upcoming30: 0,
        count: 0,
      };
      cur.cumulative += m.cumulativeSpent;
      cur.monthly += m.monthlyEquivalent;
      cur.annual += m.annualEquivalent;
      cur.upcoming30 += m.upcoming30DaysAmount;
      cur.count += 1;
      map.set(s.currency, cur);
    });
    return Array.from(map.entries());
  }, [activeSubscriptions, subscriptionPayments]);

  const filteredSubs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeSubscriptions.filter((s) => {
      if (statusFilter === 'active' && (s.status !== 'active' || s.cycleUnit === 'lifetime'))
        return false;
      if (statusFilter === 'lifetime' && s.cycleUnit !== 'lifetime') return false;
      if (statusFilter === 'paused' && s.status !== 'paused') return false;
      if (statusFilter === 'cancelled' && s.status !== 'cancelled') return false;
      if (catFilter !== 'all' && (s.category || '未分类') !== catFilter) return false;
      if (q) {
        const hay = `${s.name} ${s.category || ''} ${s.remarks || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activeSubscriptions, statusFilter, catFilter, searchQuery]);

  // Build calendar occurrences for current viewed month
  const calendarOccurrences = useMemo(() => {
    const map = new Map<string, Array<{ sub: SubscriptionItem; tag: '续费' | '试用结束' | '账单' }>>();
    const ymPrefix = `${calMonth.year}-${String(calMonth.month + 1).padStart(2, '0')}`;

    const push = (iso: string, sub: SubscriptionItem, tag: '续费' | '试用结束' | '账单') => {
      if (!iso.startsWith(ymPrefix)) return;
      const arr = map.get(iso) || [];
      if (!arr.some((x) => x.sub.id === sub.id && x.tag === tag)) {
        arr.push({ sub, tag });
      }
      map.set(iso, arr);
    };

    activeSubscriptions.forEach((s) => {
      if (s.trialEndDate) push(s.trialEndDate, s, '试用结束');
      if (s.cycleUnit !== 'lifetime' && s.status === 'active' && s.nextBillingDate) {
        // Project occurrences through the viewed month
        let cursor = s.nextBillingDate;
        let guard = 0;
        const monthEnd = `${ymPrefix}-31`;
        while (cursor <= monthEnd && guard < 120) {
          push(cursor, s, '续费');
          const d = parseLocalDate(cursor);
          const step = Math.max(1, s.cycleCount || 1);
          if (s.cycleUnit === 'day') d.setDate(d.getDate() + step);
          else if (s.cycleUnit === 'week') d.setDate(d.getDate() + step * 7);
          else if (s.cycleUnit === 'month') d.setMonth(d.getMonth() + step);
          else if (s.cycleUnit === 'year') d.setFullYear(d.getFullYear() + step);
          cursor = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
            d.getDate()
          ).padStart(2, '0')}`;
          guard += 1;
        }
      }
    });

    subscriptionPayments.forEach((p) => {
      const sub = activeSubscriptions.find((s) => s.id === p.subscriptionId);
      if (sub && p.billingDate.startsWith(ymPrefix)) {
        push(p.billingDate, sub, '账单');
      }
    });

    return map;
  }, [activeSubscriptions, subscriptionPayments, calMonth]);

  const renderCalendarView = () => {
    const firstDay = new Date(calMonth.year, calMonth.month, 1);
    const startWeekday = (firstDay.getDay() + 6) % 7; // Monday = 0
    const daysInMonth = new Date(calMonth.year, calMonth.month + 1, 0).getDate();
    const cells: Array<{ iso: string; day: number; inMonth: boolean }> = [];

    for (let i = 0; i < startWeekday; i++) {
      cells.push({ iso: `pad_${i}`, day: 0, inMonth: false });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${calMonth.year}-${String(calMonth.month + 1).padStart(2, '0')}-${String(
        d
      ).padStart(2, '0')}`;
      cells.push({ iso, day: d, inMonth: true });
    }

    const selectedEvents = calendarOccurrences.get(selectedCalDate) || [];

    return (
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 310px', gap: 18 }}>
        <div className="surface-card">
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 14,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                className="icon-btn"
                onClick={() =>
                  setCalMonth((prev) =>
                    prev.month === 0
                      ? { year: prev.year - 1, month: 11 }
                      : { year: prev.year, month: prev.month - 1 }
                  )
                }
              >
                <ChevronLeft size={16} />
              </button>
              <strong style={{ fontSize: 16 }} className="tabular">
                {calMonth.year} 年 {calMonth.month + 1} 月
              </strong>
              <button
                type="button"
                className="icon-btn"
                onClick={() =>
                  setCalMonth((prev) =>
                    prev.month === 11
                      ? { year: prev.year + 1, month: 0 }
                      : { year: prev.year, month: prev.month + 1 }
                  )
                }
              >
                <ChevronRight size={16} />
              </button>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                const now = new Date();
                setCalMonth({ year: now.getFullYear(), month: now.getMonth() });
                setSelectedCalDate(todayISO());
              }}
            >
              回到今天
            </button>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(7, 1fr)',
              textAlign: 'center',
              fontSize: 12,
              color: 'var(--text-muted)',
              marginBottom: 6,
            }}
          >
            {['周一', '周二', '周三', '周四', '周五', '周六', '周日'].map((w) => (
              <div key={w}>{w}</div>
            ))}
          </div>

          <div className="calendar-grid">
            {cells.map((c) => {
              if (!c.inMonth) {
                return <div key={c.iso} className="calendar-cell muted" />;
              }
              const evs = calendarOccurrences.get(c.iso) || [];
              const isToday = c.iso === todayISO();
              const isSelected = c.iso === selectedCalDate;
              return (
                <div
                  key={c.iso}
                  className={`calendar-cell ${isSelected ? 'selected' : ''}`}
                  onClick={() => setSelectedCalDate(c.iso)}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: 12.5,
                      fontWeight: isToday ? 700 : 500,
                      color: isToday ? 'var(--accent-brand)' : 'inherit',
                    }}
                    className="tabular"
                  >
                    <span>{c.day}</span>
                    {isToday && <span style={{ fontSize: 10 }}>今</span>}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3 }}>
                    {evs.slice(0, 4).map((ev, i) => (
                      <img
                        key={i}
                        src={resolveIconUrl(ev.sub.iconName)}
                        alt={ev.sub.name}
                        title={`${ev.sub.name} (${ev.tag})`}
                        style={{ width: 20, height: 20, borderRadius: 4, objectFit: 'contain' }}
                      />
                    ))}
                  </div>
                  {evs.length > 0 && (
                    <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                      {evs.length} 项账期
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="surface-card">
          <h4 style={{ margin: '0 0 12px', fontSize: 15 }} className="tabular">
            {selectedCalDate} 账期明细
          </h4>
          {selectedEvents.length === 0 ? (
            <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>
              当天没有预计续费、试用结束或历史账单记录。
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {selectedEvents.map((ev, idx) => (
                <div
                  key={idx}
                  style={{
                    padding: 12,
                    borderRadius: 10,
                    background: 'var(--bg-subtle)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <img
                      src={resolveIconUrl(ev.sub.iconName)}
                      alt={ev.sub.name}
                      style={{ width: 32, height: 32, objectFit: 'contain' }}
                    />
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 13.5 }}>{ev.sub.name}</div>
                      <span
                        className={`badge ${
                          ev.tag === '试用结束' ? 'badge-fou' : 'badge-core'
                        }`}
                      >
                        {ev.tag}
                      </span>
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }} className="tabular">
                    <div style={{ fontWeight: 700 }}>
                      {formatMoney(ev.sub.billingAmount, ev.sub.currency)}
                    </div>
                    <button
                      type="button"
                      className="btn-ghost"
                      style={{ border: 'none', fontSize: 11, padding: 0 }}
                      onClick={() => setBillsModalSub(ev.sub)}
                    >
                      核对账单 ›
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div>
      {/* Multi-currency isolated summaries */}
      <div className="summary-strip">
        {currencySummaries.length === 0 ? (
          <div className="stat-card">
            <span className="stat-label">订阅与买断概览</span>
            <span className="stat-value">暂无记录</span>
            <span className="stat-sub">支持按币种独立统计周期订阅与永久买断软件</span>
          </div>
        ) : (
          currencySummaries.map(([cur, s]) => (
            <div key={cur} className="stat-card">
              <div className="stat-label">
                <span>{cur} 订阅与买断累计花费</span>
                <span className="badge badge-core">{s.count} 项</span>
              </div>
              <div className="stat-value tabular">{formatMoney(s.cumulative, cur)}</div>
              <div className="stat-sub tabular">
                预计月均 {formatMoney(s.monthly, cur)} · 年化 {formatMoney(s.annual, cur)} · 未来30天{' '}
                {formatMoney(s.upcoming30, cur)}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Category & View Switcher */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 10,
          marginBottom: 14,
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          <button
            type="button"
            className={`pill-chip ${catFilter === 'all' ? 'active' : ''}`}
            onClick={() => setCatFilter('all')}
          >
            全部分类 ({activeSubscriptions.length})
          </button>
          {subscriptionCategories
            .filter((c) => c.status === 1)
            .map((c) => {
              const cnt = activeSubscriptions.filter((s) => s.category === c.title).length;
              if (cnt === 0) return null;
              return (
                <button
                  key={c.id}
                  type="button"
                  className={`pill-chip ${catFilter === c.title ? 'active' : ''}`}
                  onClick={() => setCatFilter(c.title)}
                >
                  {c.title} ({cnt})
                </button>
              );
            })}
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={() => setShowCatManager(true)}
          >
            <FolderCog size={13} /> 管理订阅分类
          </button>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {filteredSubs.length >= 2 && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() =>
                setShareInput({
                  kind: 'subs_receipt',
                  title:
                    statusFilter === 'lifetime'
                      ? '我的永久买断软件清单'
                      : catFilter !== 'all'
                      ? `${catFilter} · 数字订阅清单`
                      : '我的数字生活账单',
                  items: filteredSubs,
                  payments: subscriptionPayments,
                })
              }
            >
              <Receipt size={13} /> 生成数字生活长小票
            </button>
          )}
          <div className="segmented-bar">
            <button
              type="button"
              className={`segmented-tab ${subView === 'list' ? 'active' : ''}`}
              onClick={() => setSubView('list')}
            >
              <List size={14} /> 订阅列表
            </button>
            <button
              type="button"
              className={`segmented-tab ${subView === 'calendar' ? 'active' : ''}`}
              onClick={() => setSubView('calendar')}
            >
              <CalendarIcon size={14} /> 订阅日历
            </button>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => setEditingSub('new')}
          >
            <Plus size={14} /> 新增订阅 / 买断
          </button>
        </div>
      </div>

      {subView === 'calendar' ? (
        renderCalendarView()
      ) : (
        <>
          <div className="filter-toolbar">
            <div className="filter-group">
              <div className="segmented-bar">
                {(
                  [
                    ['all', '全部'],
                    ['active', '订阅中'],
                    ['lifetime', '永久买断'],
                    ['paused', '已暂停'],
                    ['cancelled', '已取消'],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    className={`segmented-tab ${statusFilter === k ? 'active' : ''}`}
                    onClick={() => setStatusFilter(k)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="search-input-wrap">
                <Search size={14} />
                <input
                  className="input-field"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="搜索订阅名称、分类、备注..."
                />
              </div>
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              提示：应用内暂停或取消仅停止记录与提醒，真正退订请前往原支付平台关闭代扣。
            </div>
          </div>

          {filteredSubs.length === 0 ? (
            <div className="surface-card" style={{ textAlign: 'center', padding: '44px 20px' }}>
              <p style={{ color: 'var(--text-muted)' }}>当前筛选条件下没有订阅记录</p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setEditingSub('new')}
              >
                <Plus size={14} /> 添加第一个订阅
              </button>
            </div>
          ) : (
            <div className="goods-view-list">
              {filteredSubs.map((sub) => {
                const m = computeSubscriptionMetrics(sub, subscriptionPayments);
                const pendingBillsCount = subscriptionPayments.filter(
                  (p) => p.subscriptionId === sub.id && p.paymentStatus === 'pending'
                ).length;

                return (
                  <div key={sub.id} className="goods-list-row">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0, flex: 1 }}>
                      <div
                        className="goods-thumb"
                        style={{ cursor: 'pointer' }}
                        onClick={() => setEditingSub(sub)}
                      >
                        <img src={resolveIconUrl(sub.iconName)} alt={sub.name} />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <strong
                            style={{ fontSize: 15, cursor: 'pointer' }}
                            onClick={() => setEditingSub(sub)}
                          >
                            {sub.name}
                          </strong>
                          <span className="pill-chip" style={{ fontSize: 11, padding: '1px 8px' }}>
                            {sub.category || '未分类'}
                          </span>
                          {sub.cycleUnit === 'lifetime' ? (
                            <span className="badge badge-gui">永久买断</span>
                          ) : sub.status === 'paused' ? (
                            <span className="badge badge-xu">已暂停</span>
                          ) : sub.status === 'cancelled' ? (
                            <span className="badge badge-fou">已取消</span>
                          ) : (
                            <span className="badge badge-core">订阅中</span>
                          )}
                          {m.trialDaysLeft != null && (
                            <span className="badge badge-luck">
                              试用剩 {m.trialDaysLeft} 天
                            </span>
                          )}
                          {pendingBillsCount > 0 && (
                            <button
                              type="button"
                              className="badge badge-fou"
                              style={{ border: 'none' }}
                              onClick={() => setBillsModalSub(sub)}
                            >
                              {pendingBillsCount} 笔账单待确认 ›
                            </button>
                          )}
                        </div>

                        <div
                          style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            gap: 12,
                            fontSize: 12.5,
                            color: 'var(--text-secondary)',
                            marginTop: 4,
                          }}
                          className="tabular"
                        >
                          <span>开始于 {sub.startDate}</span>
                          {sub.cycleUnit !== 'lifetime' && sub.nextBillingDate && sub.status === 'active' && (
                            <span>
                              下次续费 {sub.nextBillingDate}
                              {m.daysUntilRenewal != null && m.daysUntilRenewal >= 0
                                ? ` (${m.daysUntilRenewal === 0 ? '今天' : `${m.daysUntilRenewal}天后`})`
                                : ''}
                            </span>
                          )}
                          <span>累计已花 {formatMoney(m.cumulativeSpent, sub.currency)}</span>
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexShrink: 0 }}>
                      <div style={{ textAlign: 'right' }} className="tabular">
                        <div style={{ fontWeight: 700, fontSize: 15.5 }}>
                          {formatMoney(sub.billingAmount, sub.currency)}
                          <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--text-muted)' }}>
                            {' '}
                            / {cycleLabel(sub.cycleUnit, sub.cycleCount)}
                          </span>
                        </div>
                        {sub.cycleUnit !== 'lifetime' && sub.status === 'active' && (
                          <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                            折合月均 {formatMoney(m.monthlyEquivalent, sub.currency)}
                          </div>
                        )}
                      </div>

                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setBillsModalSub(sub)}
                          title="核对逐笔账单、补记扣费、记录退款与查看涨价历史"
                        >
                          <CreditCard size={13} /> 账单记录
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 30, height: 30 }}
                          onClick={() => setEditingSub(sub)}
                        >
                          <Edit3 size={14} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 30, height: 30 }}
                          onClick={() => {
                            if (window.confirm(`确定删除订阅「${sub.name}」吗？历史花费将不再计入统计。`)) {
                              deleteSubscription(sub.id);
                            }
                          }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {editingSub && (
        <SubscriptionEditorModal
          initialSub={editingSub === 'new' ? null : editingSub}
          onClose={() => setEditingSub(null)}
        />
      )}

      {billsModalSub && (
        <SubscriptionBillsModal
          sub={
            activeSubscriptions.find((s) => s.id === billsModalSub.id) || billsModalSub
          }
          payments={subscriptionPayments.filter((p) => p.subscriptionId === billsModalSub.id)}
          priceHistory={subscriptionPriceHistory.filter(
            (h) => h.subscriptionId === billsModalSub.id
          )}
          onAddPayment={addSubscriptionPayment}
          onUpdateStatus={updateSubscriptionPaymentStatus}
          onDeletePayment={deleteSubscriptionPayment}
          onClose={() => setBillsModalSub(null)}
        />
      )}

      {showCatManager && (
        <div className="modal-backdrop" onClick={() => setShowCatManager(false)}>
          <div className="modal-panel" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>独立订阅分类管理</h3>
              <button className="icon-btn" onClick={() => setShowCatManager(false)}>
                <X size={16} />
              </button>
            </div>
            <SubscriptionCategoryManagerBody
              categories={subscriptionCategories}
              onAdd={(title) => saveSubscriptionCategory(title)}
              onToggle={toggleSubscriptionCategoryStatus}
              onDelete={deleteSubscriptionCategory}
            />
          </div>
        </div>
      )}

      {shareInput && (
        <ShareCardStudioModal
          input={shareInput}
          settings={settings}
          exchangeRates={exchangeRates}
          onClose={() => setShareInput(null)}
          onNotify={notify}
        />
      )}
    </div>
  );
};

/* ---------------- Sub-component: Subscription Editor Modal ---------------- */
const SubscriptionEditorModal: React.FC<{
  initialSub: SubscriptionItem | null;
  onClose: () => void;
}> = ({ initialSub, onClose }) => {
  const { subscriptionCategories, reminders, saveSubscription, notify } = useWorkbench();

  const existingRenewalRem = initialSub
    ? reminders.find(
        (r) =>
          r.sourceType === 'subscription' &&
          r.sourceId === initialSub.id &&
          r.eventType === 'renewal'
      )
    : undefined;
  const existingTrialRem = initialSub
    ? reminders.find(
        (r) =>
          r.sourceType === 'subscription' &&
          r.sourceId === initialSub.id &&
          r.eventType === 'trial_end'
      )
    : undefined;

  const [name, setName] = useState(initialSub?.name || '');
  const [iconName, setIconName] = useState(initialSub?.iconName || 'basic_19.png');
  const [category, setCategory] = useState(initialSub?.category || 'AI 服务');
  const [isLifetime, setIsLifetime] = useState(initialSub?.cycleUnit === 'lifetime');
  const [billingAmount, setBillingAmount] = useState(
    initialSub ? String(initialSub.billingAmount) : ''
  );
  const [currency, setCurrency] = useState<CurrencyCode>(initialSub?.currency || 'CNY');
  const [cycleUnit, setCycleUnit] = useState<SubscriptionCycleUnit>(
    initialSub?.cycleUnit && initialSub.cycleUnit !== 'lifetime'
      ? initialSub.cycleUnit
      : 'month'
  );
  const [cycleCount, setCycleCount] = useState(initialSub?.cycleCount || 1);
  const [startDate, setStartDate] = useState(initialSub?.startDate || todayISO());
  const [trialEndDate, setTrialEndDate] = useState(initialSub?.trialEndDate || '');
  const [nextBillingDate, setNextBillingDate] = useState(initialSub?.nextBillingDate || '');
  const [autoRenew, setAutoRenew] = useState(initialSub?.autoRenew ?? true);
  const [status, setStatus] = useState<SubscriptionStatus>(initialSub?.status || 'active');
  const [initialTotal, setInitialTotal] = useState(
    initialSub ? String(initialSub.initialTotal) : '0'
  );
  const [initialLocked, setInitialLocked] = useState(Boolean(initialSub?.initialTotalLocked));
  const [remarks, setRemarks] = useState(initialSub?.remarks || '');

  const [renewalRemind, setRenewalRemind] = useState(Boolean(existingRenewalRem?.enabled ?? true));
  const [renewalDays, setRenewalDays] = useState(existingRenewalRem?.daysBefore ?? 3);
  const [trialRemind, setTrialRemind] = useState(Boolean(existingTrialRem?.enabled ?? true));

  const [showIconPicker, setShowIconPicker] = useState(false);

  // Auto-estimate initialTotal & nextBillingDate unless locked
  useEffect(() => {
    const amt = Number(billingAmount) || 0;
    const effectiveUnit: SubscriptionCycleUnit = isLifetime ? 'lifetime' : cycleUnit;
    const est = estimateInitialSubscriptionTotal(
      startDate,
      trialEndDate || null,
      effectiveUnit,
      cycleCount,
      amt
    );
    if (!isLifetime && !initialSub && est.nextBillingDate) {
      setNextBillingDate(est.nextBillingDate);
    }
    if (!initialLocked) {
      setInitialTotal(String(est.estimatedTotal));
    }
  }, [startDate, trialEndDate, isLifetime, cycleUnit, cycleCount, billingAmount, initialLocked]);

  const handleRecalculate = () => {
    const amt = Number(billingAmount) || 0;
    const est = estimateInitialSubscriptionTotal(
      startDate,
      trialEndDate || null,
      isLifetime ? 'lifetime' : cycleUnit,
      cycleCount,
      amt
    );
    setInitialTotal(String(est.estimatedTotal));
    if (est.nextBillingDate) setNextBillingDate(est.nextBillingDate);
    setInitialLocked(false);
    notify('已根据开始日期与周期重新估算历史累计花费');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      notify('订阅名称不能为空', 'error');
      return;
    }
    const amt = Number(billingAmount);
    if (!Number.isFinite(amt) || amt < 0) {
      notify('请输入有效的金额', 'error');
      return;
    }
    saveSubscription(
      {
        id: initialSub?.id,
        name: name.trim(),
        iconName,
        category,
        billingAmount: amt,
        currency,
        cycleUnit: isLifetime ? 'lifetime' : cycleUnit,
        cycleCount: isLifetime ? 1 : Math.max(1, cycleCount),
        startDate,
        trialEndDate: isLifetime || !trialEndDate ? null : trialEndDate,
        nextBillingDate: isLifetime ? null : nextBillingDate || null,
        autoRenew: isLifetime ? false : autoRenew,
        status: isLifetime ? 'active' : status,
        initialTotal: Math.max(0, Number(initialTotal) || 0),
        initialTotalLocked: initialLocked,
        remarks: remarks.trim(),
      },
      {
        renewal: { enabled: renewalRemind, daysBefore: renewalDays, reminderTime: '09:00' },
        trial: { enabled: trialRemind, daysBefore: 2, reminderTime: '09:30' },
      }
    );
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>{initialSub ? '编辑订阅与买断' : '新增订阅 / 永久买断软件'}</h3>
          <button className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start' }}>
            <button
              type="button"
              onClick={() => setShowIconPicker(true)}
              style={{
                width: 78,
                height: 78,
                borderRadius: 16,
                border: '1px dashed var(--border-strong)',
                background: 'var(--bg-subtle)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 4,
                flexShrink: 0,
              }}
            >
              <img
                src={resolveIconUrl(iconName)}
                alt="图标"
                style={{ width: 44, height: 44, borderRadius: 10, objectFit: 'contain' }}
              />
              <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>搜App图标</span>
            </button>

            <div className="form-grid" style={{ flex: 1 }}>
              <div className="form-field">
                <label className="form-label">订阅 / 软件名称 *</label>
                <input
                  className="input-field"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="例如：ChatGPT Plus、iCloud+、Things 3"
                  required
                />
              </div>

              <div className="form-field">
                <label className="form-label">订阅分类</label>
                <select
                  className="select-field"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  {subscriptionCategories.map((c) => (
                    <option key={c.id} value={c.title}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="segmented-bar" style={{ alignSelf: 'flex-start' }}>
            <button
              type="button"
              className={`segmented-tab ${!isLifetime ? 'active' : ''}`}
              onClick={() => setIsLifetime(false)}
            >
              周期重复订阅
            </button>
            <button
              type="button"
              className={`segmented-tab ${isLifetime ? 'active' : ''}`}
              onClick={() => setIsLifetime(true)}
            >
              永久买断（一次付费）
            </button>
          </div>

          <div className="form-grid">
            <div className="form-field">
              <label className="form-label">{isLifetime ? '一次性买断金额 *' : '每期扣费金额 *'}</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  className="input-field tabular"
                  style={{ flex: 1 }}
                  value={billingAmount}
                  onChange={(e) => setBillingAmount(e.target.value)}
                  placeholder="例如季付60填60，周期选每3个月"
                  required
                />
                <select
                  className="select-field"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                >
                  {CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} ({c.symbol})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {!isLifetime && (
              <div className="form-field">
                <label className="form-label">扣费周期（每隔 N 周期）</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <span style={{ alignSelf: 'center', fontSize: 13 }}>每隔</span>
                  <input
                    type="number"
                    min="1"
                    max="60"
                    className="input-field tabular"
                    style={{ width: 80 }}
                    value={cycleCount}
                    onChange={(e) => setCycleCount(Number(e.target.value) || 1)}
                  />
                  <select
                    className="select-field"
                    style={{ flex: 1 }}
                    value={cycleUnit}
                    onChange={(e) => setCycleUnit(e.target.value as SubscriptionCycleUnit)}
                  >
                    <option value="month">月（季付填每隔 3 月）</option>
                    <option value="year">年</option>
                    <option value="week">周</option>
                    <option value="day">天</option>
                  </select>
                </div>
              </div>
            )}

            <div className="form-field">
              <label className="form-label">{isLifetime ? '购买日期' : '开始日期'}</label>
              <input
                type="date"
                className="input-field tabular"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>

            {!isLifetime && (
              <>
                <div className="form-field">
                  <label className="form-label">试用结束日期（选填）</label>
                  <input
                    type="date"
                    className="input-field tabular"
                    value={trialEndDate}
                    onChange={(e) => setTrialEndDate(e.target.value)}
                  />
                </div>

                <div className="form-field">
                  <label className="form-label">下次续费日期</label>
                  <input
                    type="date"
                    className="input-field tabular"
                    value={nextBillingDate}
                    onChange={(e) => setNextBillingDate(e.target.value)}
                  />
                </div>

                <div className="form-field">
                  <label className="form-label">订阅状态与自动续费计划</label>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <select
                      className="select-field"
                      value={status}
                      onChange={(e) => setStatus(e.target.value as SubscriptionStatus)}
                    >
                      <option value="active">订阅中 (Active)</option>
                      <option value="paused">已暂停 (Paused)</option>
                      <option value="cancelled">已取消 (Cancelled)</option>
                    </select>
                    <label style={{ fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 4 }}>
                      <input
                        type="checkbox"
                        checked={autoRenew}
                        onChange={(e) => setAutoRenew(e.target.checked)}
                      />
                      自动安排续费账期
                    </label>
                  </div>
                </div>
              </>
            )}

            <div className="form-field full">
              <label className="form-label">
                <span>
                  历史初始累计金额 ({currency}){' '}
                  {initialLocked && <span className="badge badge-xu">已手动校准锁定</span>}
                </span>
                <button
                  type="button"
                  className="btn-ghost"
                  style={{ border: 'none', fontSize: 12 }}
                  onClick={handleRecalculate}
                >
                  <RefreshCw size={12} /> 重新按日期估算
                </button>
              </label>
              <input
                type="number"
                step="0.01"
                className="input-field tabular"
                value={initialTotal}
                onChange={(e) => {
                  setInitialTotal(e.target.value);
                  setInitialLocked(true);
                }}
              />
              <span className="form-hint">
                总累计花费 = 此处历史初始累计 +「账单记录」中已确认支付的逐笔扣费 − 已记录退款。手动修改后不会再被日期变动覆盖。
              </span>
            </div>

            {!isLifetime && (
              <div className="form-field full">
                <label className="form-label">提醒设置</label>
                <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 13 }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <input
                      type="checkbox"
                      checked={renewalRemind}
                      onChange={(e) => setRenewalRemind(e.target.checked)}
                    />
                    <Bell size={13} /> 续费提醒（提前
                    <select
                      className="select-field"
                      style={{ padding: '2px 6px', fontSize: 12 }}
                      value={renewalDays}
                      onChange={(e) => setRenewalDays(Number(e.target.value))}
                    >
                      <option value={1}>1天</option>
                      <option value={3}>3天</option>
                      <option value={7}>7天</option>
                    </select>
                    ）
                  </label>

                  {trialEndDate && (
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <input
                        type="checkbox"
                        checked={trialRemind}
                        onChange={(e) => setTrialRemind(e.target.checked)}
                      />
                      开启试用结束前提醒（提前 2 天）
                    </label>
                  )}
                </div>
              </div>
            )}

            <div className="form-field full">
              <label className="form-label">备注</label>
              <input
                className="input-field"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="如扣款渠道、家庭车拼车情况、退订路径说明..."
              />
            </div>
          </div>

          <div className="modal-footer" style={{ margin: '0 -22px -20px' }}>
            <button type="button" className="btn" onClick={onClose}>
              取消
            </button>
            <button type="submit" className="btn btn-primary">
              <Check size={15} /> 保存订阅
            </button>
          </div>
        </form>
      </div>

      {showIconPicker && (
        <ImagePickerAndEditorModal
          initialIcon={iconName}
          defaultQuery={name}
          mode="subscription"
          onSelect={(ref) => setIconName(ref)}
          onClose={() => setShowIconPicker(false)}
        />
      )}
    </div>
  );
};

/* ---------------- Sub-component: Subscription Bills & Price History Modal ---------------- */
const SubscriptionBillsModal: React.FC<{
  sub: SubscriptionItem;
  payments: ReturnType<typeof useWorkbench>['subscriptionPayments'];
  priceHistory: ReturnType<typeof useWorkbench>['subscriptionPriceHistory'];
  onAddPayment: ReturnType<typeof useWorkbench>['addSubscriptionPayment'];
  onUpdateStatus: ReturnType<typeof useWorkbench>['updateSubscriptionPaymentStatus'];
  onDeletePayment: ReturnType<typeof useWorkbench>['deleteSubscriptionPayment'];
  onClose: () => void;
}> = ({
  sub,
  payments,
  priceHistory,
  onAddPayment,
  onUpdateStatus,
  onDeletePayment,
  onClose,
}) => {
  const [billType, setBillType] = useState<'charge' | 'refund'>('charge');
  const [amount, setAmount] = useState(String(sub.billingAmount));
  const [billingDate, setBillingDate] = useState(todayISO());
  const [remarks, setRemarks] = useState('');

  const m = computeSubscriptionMetrics(sub, payments);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(amount);
    if (!(amt > 0)) return;
    onAddPayment({
      subscriptionId: sub.id,
      billingDate,
      amount: amt,
      currency: sub.currency,
      type: billType,
      paymentStatus: 'paid',
      source: 'manual',
      remarks: remarks.trim() || (billType === 'refund' ? '手动记录退款' : '手动补记扣费'),
    });
    setRemarks('');
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>账单核对、退款与涨价历史 · {sub.name}</h3>
          <button className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="summary-strip" style={{ marginBottom: 0 }}>
            <div className="stat-card">
              <span className="stat-label">累计确认总花费</span>
              <span className="stat-value tabular">
                {formatMoney(m.cumulativeSpent, sub.currency)}
              </span>
              <span className="stat-sub">
                含历史初始累计 {formatMoney(sub.initialTotal, sub.currency)}
              </span>
            </div>
            <div className="stat-card">
              <span className="stat-label">逐笔账单统计</span>
              <span className="stat-value tabular">{payments.length} 笔</span>
              <span className="stat-sub">待确认、已跳过、扣费失败均不计入已花金额</span>
            </div>
          </div>

          <form
            onSubmit={handleAdd}
            className="surface-card"
            style={{
              background: 'var(--bg-subtle)',
              display: 'flex',
              flexWrap: 'wrap',
              gap: 10,
              alignItems: 'center',
            }}
          >
            <div className="segmented-bar">
              <button
                type="button"
                className={`segmented-tab ${billType === 'charge' ? 'active' : ''}`}
                onClick={() => setBillType('charge')}
              >
                补记扣费
              </button>
              <button
                type="button"
                className={`segmented-tab ${billType === 'refund' ? 'active' : ''}`}
                onClick={() => setBillType('refund')}
              >
                <RotateCcw size={12} /> 记录退款
              </button>
            </div>
            <input
              type="date"
              className="input-field tabular"
              value={billingDate}
              onChange={(e) => setBillingDate(e.target.value)}
            />
            <input
              type="number"
              step="0.01"
              min="0.01"
              className="input-field tabular"
              style={{ width: 120 }}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder={`金额 (${sub.currency})`}
            />
            <input
              className="input-field"
              style={{ flex: 1, minWidth: 160 }}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="备注说明（注意勿与初始累计重复）"
            />
            <button type="submit" className="btn btn-primary">
              <Plus size={14} /> 保存记录
            </button>
          </form>

          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 16 }}>
            <div>
              <div style={{ fontWeight: 600, marginBottom: 8 }}>逐笔账单与退款明细</div>
              {payments.length === 0 ? (
                <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                  暂无逐笔账单，当前累计金额来自初始校准值。
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {payments.map((p) => (
                    <div
                      key={p.id}
                      style={{
                        padding: '10px 12px',
                        borderRadius: 10,
                        border: '1px solid var(--border-subtle)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 10,
                      }}
                    >
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }} className="tabular">
                          <strong>{p.billingDate}</strong>
                          <span
                            className={`badge ${
                              p.type === 'refund'
                                ? 'badge-gui'
                                : p.paymentStatus === 'paid'
                                ? 'badge-core'
                                : p.paymentStatus === 'pending'
                                ? 'badge-luck'
                                : 'badge-xu'
                            }`}
                          >
                            {p.type === 'refund'
                              ? '退款抵减'
                              : p.paymentStatus === 'paid'
                              ? '已支付'
                              : p.paymentStatus === 'pending'
                              ? '待确认'
                              : p.paymentStatus === 'skipped'
                              ? '已跳过'
                              : '扣费失败'}
                          </span>
                          <span style={{ fontWeight: 700 }}>
                            {p.type === 'refund' ? '-' : ''}
                            {formatMoney(p.amount, p.currency)}
                          </span>
                        </div>
                        {p.remarks && (
                          <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                            {p.remarks}
                          </div>
                        )}
                      </div>

                      <div style={{ display: 'flex', gap: 4 }}>
                        {p.type === 'charge' && p.paymentStatus !== 'paid' && (
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            onClick={() => onUpdateStatus(p.id, 'paid')}
                          >
                            确认已付
                          </button>
                        )}
                        {p.type === 'charge' && p.paymentStatus !== 'skipped' && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => onUpdateStatus(p.id, 'skipped')}
                          >
                            跳过
                          </button>
                        )}
                        {p.type === 'charge' && p.paymentStatus !== 'failed' && (
                          <button
                            type="button"
                            className="btn btn-sm btn-ghost"
                            onClick={() => onUpdateStatus(p.id, 'failed')}
                          >
                            失败
                          </button>
                        )}
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 28, height: 28 }}
                          onClick={() => onDeletePayment(p.id)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <div style={{ fontWeight: 600, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                <History size={14} /> 价格变动历史
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {priceHistory.map((h) => (
                  <div
                    key={h.id}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 8,
                      background: 'var(--bg-subtle)',
                      fontSize: 12.5,
                    }}
                    className="tabular"
                  >
                    <div style={{ fontWeight: 600 }}>
                      {formatMoney(h.amount, h.currency)} · {h.effectiveDate}
                    </div>
                    <div style={{ color: 'var(--text-muted)', fontSize: 11.5 }}>{h.remarks}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ---------------- Sub-component: Subscription Category Manager ---------------- */
const SubscriptionCategoryManagerBody: React.FC<{
  categories: ReturnType<typeof useWorkbench>['subscriptionCategories'];
  onAdd: (title: string) => void;
  onToggle: (id: number) => void;
  onDelete: (id: number) => void;
}> = ({ categories, onAdd, onToggle, onDelete }) => {
  const [draft, setDraft] = useState('');
  return (
    <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', gap: 8 }}>
        <input
          className="input-field"
          style={{ flex: 1 }}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="新增订阅分类名称..."
        />
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            if (draft.trim()) {
              onAdd(draft);
              setDraft('');
            }
          }}
        >
          新增
        </button>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 320, overflowY: 'auto' }}>
        {categories.map((c) => (
          <div
            key={c.id}
            style={{
              padding: '8px 12px',
              borderRadius: 8,
              border: '1px solid var(--border-subtle)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <span style={{ opacity: c.status === 1 ? 1 : 0.45, fontWeight: 500 }}>
              {c.title} {c.status === 0 ? '(已隐藏)' : ''}
            </span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" className="btn btn-sm" onClick={() => onToggle(c.id)}>
                {c.status === 1 ? '隐藏' : '显示'}
              </button>
              <button
                type="button"
                className="icon-btn"
                style={{ width: 28, height: 28 }}
                onClick={() => onDelete(c.id)}
              >
                <Trash2 size={13} />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
