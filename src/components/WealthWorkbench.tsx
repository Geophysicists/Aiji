import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Bell,
  Check,
  CreditCard,
  Edit3,
  History,
  Landmark,
  Lock,
  PiggyBank,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import {
  CurrencyCode,
  LoanRepaymentMethod,
  REPAYMENT_SYNC_CATEGORY,
  WealthAccount,
  WealthAccountKind,
  WealthAccountStatus,
} from '../types/models';
import { useWorkbench } from '../store/WorkbenchContext';
import {
  computeWealthPortfolioSummary,
  convertToBaseCurrency,
  CURRENCIES,
  daysUntilDate,
  daysUntilMonthlyDue,
  estimateLoanInstallment,
  formatCompactMoney,
  formatMoney,
  getCurrencyMeta,
  nextMonthlyDueISO,
  todayISO,
} from '../utils/calculators';
import { resolveIconUrl } from '../data/iconCatalog';
import { ImagePickerAndEditorModal } from './ImagePickerAndEditorModal';
import { PrivacyEyeButton } from './PrivacyEyeButton';

type WealthTab = 'all' | 'investment' | 'credit' | 'loan' | 'repayments';

const SUBTYPE_OPTIONS: Record<WealthAccountKind, string[]> = {
  investment: ['基金/ETF', '股票/权益', '活期/货币', '定期/存单', '国债/固收', '黄金/另类', '公积金/养老金'],
  credit: ['银行信用卡', '花呗/白条', '信用循环贷', '账单分期'],
  loan: ['房贷按揭', '公积金房贷', '汽车贷款', '消费分期贷', '经营/助学贷', '亲友借款'],
};

const DEFAULT_ICON_BY_KIND: Record<WealthAccountKind, string> = {
  investment: 'basic_15.png',
  credit: 'basic_12.png',
  loan: 'furniture_1.png',
};

interface Props {
  initialOpenKind?: WealthAccountKind | null;
  onConsumeInitialOpen?: () => void;
  onJumpToValueLedger?: () => void;
}

export const WealthWorkbench: React.FC<Props> = ({
  initialOpenKind,
  onConsumeInitialOpen,
  onJumpToValueLedger,
}) => {
  const {
    settings,
    exchangeRates,
    activeGoods,
    activeWealthAccounts,
    amountsHidden,
    formatSummaryMoney,
    wealthRepayments,
    reminders,
    isAuthenticated,
    saveWealthAccount,
    quickUpdateWealthBalance,
    deleteWealthAccount,
    recordWealthRepayment,
    revokeWealthRepayment,
  } = useWorkbench();

  const [tab, setTab] = useState<WealthTab>('all');
  const [query, setQuery] = useState('');
  const [showSettled, setShowSettled] = useState(false);

  const [editorTarget, setEditorTarget] = useState<{
    account?: WealthAccount;
    defaultKind: WealthAccountKind;
  } | null>(null);
  const [quickBalanceAcc, setQuickBalanceAcc] = useState<WealthAccount | null>(null);
  const [repayTargetAcc, setRepayTargetAcc] = useState<WealthAccount | null>(null);

  useEffect(() => {
    if (initialOpenKind) {
      setEditorTarget({ defaultKind: initialOpenKind });
      onConsumeInitialOpen?.();
    }
  }, [initialOpenKind, onConsumeInitialOpen]);

  const base = settings.baseCurrency;

  const summary = useMemo(
    () =>
      computeWealthPortfolioSummary(
        activeWealthAccounts,
        activeGoods,
        settings,
        exchangeRates
      ),
    [activeWealthAccounts, activeGoods, settings, exchangeRates]
  );

  const filteredAccounts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return activeWealthAccounts
      .filter((acc) => {
        if (tab === 'investment' && acc.kind !== 'investment') return false;
        if (tab === 'credit' && acc.kind !== 'credit') return false;
        if (tab === 'loan' && acc.kind !== 'loan') return false;
        if (!showSettled && (acc.status === 'settled' || acc.status === 'archived')) {
          return false;
        }
        if (q) {
          const hay = `${acc.name} ${acc.institution} ${acc.subtype} ${acc.code || ''} ${acc.remarks}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const order: Record<WealthAccountKind, number> = { investment: 1, credit: 2, loan: 3 };
        if (order[a.kind] !== order[b.kind]) return order[a.kind] - order[b.kind];
        return (a.sortOrder || 0) - (b.sortOrder || 0);
      });
  }, [activeWealthAccounts, tab, showSettled, query]);

  const settledCount = useMemo(
    () =>
      activeWealthAccounts.filter((a) => a.status === 'settled' || a.status === 'archived').length,
    [activeWealthAccounts]
  );

  const sortedRepayments = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...wealthRepayments]
      .filter((r) => {
        if (!q) return true;
        return `${r.accountName} ${r.note} ${r.occurredDate}`.toLowerCase().includes(q);
      })
      .sort((a, b) => b.occurredDate.localeCompare(a.occurredDate) || b.id - a.id);
  }, [wealthRepayments, query]);

  const kindBadge = (kind: WealthAccountKind) => {
    if (kind === 'investment') {
      return <span className="badge badge-gui">📈 理财与资金</span>;
    }
    if (kind === 'credit') {
      return <span className="badge badge-xu">💳 信用账户</span>;
    }
    return <span className="badge badge-repay">🏦 贷款与分期</span>;
  };

  const fmtCompactSummary = (val: number, cur: CurrencyCode = base) =>
    amountsHidden ? formatSummaryMoney(val, cur) : formatCompactMoney(val, cur);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Top Personal Balance Sheet Summary Strip */}
      <div className="summary-strip" style={{ marginBottom: 0 }}>
        <div className="stat-card">
          <div className="stat-label">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              个人真实总净值 ({base})
              <PrivacyEyeButton />
            </span>
            <span className="badge badge-neutral">
              负债率 {amountsHidden ? '**%' : `${summary.debtToAssetRatioPct.toFixed(1)}%`}
            </span>
          </div>
          <div
            className="stat-value tabular"
            style={{
              color:
                summary.totalPersonalNetWorthBase >= 0
                  ? 'var(--text-primary)'
                  : 'var(--color-fou)',
            }}
          >
            {fmtCompactSummary(summary.totalPersonalNetWorthBase, base)}
          </div>
          <div className="stat-sub tabular">
            纯金融净值 {fmtCompactSummary(summary.financialNetWorthBase, base)} · 在役器物净值{' '}
            {fmtCompactSummary(summary.physicalGoodsNetBase, base)}
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-label">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              理财与资金总市值 ({summary.investmentCount})
              <PrivacyEyeButton />
            </span>
            <span
              className="tabular"
              style={{
                fontWeight: 700,
                color:
                  summary.investmentPnlBase >= 0 ? 'var(--color-gui)' : 'var(--color-fou)',
              }}
            >
              {amountsHidden
                ? '**%'
                : `${summary.investmentPnlBase >= 0 ? '+' : ''}${summary.investmentRoiPct.toFixed(2)}%`}
            </span>
          </div>
          <div className="stat-value tabular" style={{ color: 'var(--color-gui)' }}>
            {fmtCompactSummary(summary.investmentCurrentBase, base)}
          </div>
          <div className="stat-sub tabular">
            投入本金 {fmtCompactSummary(summary.investmentPrincipalBase, base)} · 浮动盈亏{' '}
            <strong
              style={{
                color:
                  summary.investmentPnlBase >= 0 ? 'var(--color-gui)' : 'var(--color-fou)',
              }}
            >
              {amountsHidden
                ? formatSummaryMoney(summary.investmentPnlBase, base)
                : `${summary.investmentPnlBase >= 0 ? '+' : ''}${formatMoney(summary.investmentPnlBase, base)}`}
            </strong>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-label">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              待还总负债 ({summary.creditCount + summary.loanCount})
              <PrivacyEyeButton />
            </span>
            <span className="badge badge-repay">🔒 还款自动同步账本</span>
          </div>
          <div className="stat-value tabular" style={{ color: 'var(--color-repay)' }}>
            {fmtCompactSummary(summary.totalDebtBase, base)}
          </div>
          <div className="stat-sub tabular">
            信用待还 {formatSummaryMoney(summary.creditDebtBase, base)} · 贷款本金{' '}
            {fmtCompactSummary(summary.loanDebtBase, base)} · 本期预计应还{' '}
            {formatSummaryMoney(summary.estimatedMonthlyDebtServiceBase, base)}
          </div>
        </div>
      </div>

      {/* Sub-navigation & Search Filter Toolbar */}
      <div className="filter-toolbar" style={{ marginBottom: 0 }}>
        <div className="segmented-bar">
          <button
            type="button"
            className={`segmented-tab ${tab === 'all' ? 'active' : ''}`}
            onClick={() => setTab('all')}
          >
            <Wallet size={14} /> 全部账户 (
            {activeWealthAccounts.filter((a) => showSettled || a.status === 'active').length})
          </button>
          <button
            type="button"
            className={`segmented-tab ${tab === 'investment' ? 'active' : ''}`}
            onClick={() => setTab('investment')}
          >
            <TrendingUp size={14} /> 理财与资金 ({summary.investmentCount})
          </button>
          <button
            type="button"
            className={`segmented-tab ${tab === 'credit' ? 'active' : ''}`}
            onClick={() => setTab('credit')}
          >
            <CreditCard size={14} /> 信用账户 ({summary.creditCount})
          </button>
          <button
            type="button"
            className={`segmented-tab ${tab === 'loan' ? 'active' : ''}`}
            onClick={() => setTab('loan')}
          >
            <Landmark size={14} /> 待还贷款 ({summary.loanCount})
          </button>
          <button
            type="button"
            className={`segmented-tab ${tab === 'repayments' ? 'active' : ''}`}
            onClick={() => setTab('repayments')}
          >
            <History size={14} /> 还款同步流水 ({wealthRepayments.length})
          </button>
        </div>

        <div className="filter-group">
          <div className="search-input-wrap">
            <Search size={14} />
            <input
              className="input-field"
              placeholder="搜索账户、机构、代码或流水..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          {settledCount > 0 && tab !== 'repayments' && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setShowSettled((v) => !v)}
            >
              {showSettled ? '隐藏已结清/归档' : `显示已结清 (${settledCount})`}
            </button>
          )}

          <button
            type="button"
            className="btn btn-primary"
            onClick={() =>
              setEditorTarget({
                defaultKind:
                  tab === 'credit' ? 'credit' : tab === 'loan' ? 'loan' : 'investment',
              })
            }
          >
            <Plus size={15} /> 新增财富账户
          </button>
        </div>
      </div>

      {/* Auto-sync info banner */}
      <div
        className="surface-card"
        style={{
          padding: '12px 16px',
          background: 'var(--color-repay-bg)',
          borderColor: 'color-mix(in srgb, var(--color-repay) 28%, var(--border-subtle))',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
          <Lock
            size={13}
            style={{
              display: 'inline',
              verticalAlign: '-2px',
              marginRight: 6,
              color: 'var(--color-repay)',
            }}
          />
          <strong style={{ color: 'var(--color-repay)' }}>还款支出单向自动同步：</strong>
          在信用账户或待还贷款中点击「打卡还款」，系统会自动扣减待还本金，并在价值账本自动生成一条只读锁定的
          <strong>「{REPAYMENT_SYNC_CATEGORY}」</strong>
          支出（价值账本统计时可自由切换是否将还贷计入总支出）。
        </div>
        {onJumpToValueLedger && (
          <button type="button" className="btn btn-sm" onClick={onJumpToValueLedger}>
            前往价值账本查看 <ArrowUpRight size={13} />
          </button>
        )}
      </div>

      {/* REPAYMENT HISTORY TAB */}
      {tab === 'repayments' ? (
        <div className="surface-card">
          <div style={{ marginBottom: 14 }}>
            <h3 style={{ margin: 0, fontSize: 16 }}>信用与贷款还款自动同步流水</h3>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
              每一条还款流水均与价值账本中的「{REPAYMENT_SYNC_CATEGORY}」只读支出绑定；撤销还款将同步回退待还本金并移除账本支出。
            </div>
          </div>

          {sortedRepayments.length === 0 ? (
            <div className="empty-state">
              <div style={{ fontSize: 28 }}>🏦</div>
              <div style={{ fontWeight: 600 }}>暂无还款同步流水</div>
              <div style={{ fontSize: 12 }}>
                前往「信用账户」或「待还贷款」点击打卡还款，即可自动生成账本支出流水
              </div>
            </div>
          ) : (
            <div className="goods-view-list">
              {sortedRepayments.map((rep) => {
                const cnyEq =
                  Math.round(rep.amount * (rep.exchangeRateToCny || 1) * 100) / 100;
                return (
                  <div key={rep.id} className="goods-list-row">
                    <div className="goods-row-main">
                      <div
                        className="goods-thumb"
                        style={{
                          width: 44,
                          height: 44,
                          cursor: 'default',
                          background: 'var(--color-repay-bg)',
                          color: 'var(--color-repay)',
                          fontSize: 18,
                        }}
                      >
                        {rep.accountKind === 'credit' ? '💳' : '🏦'}
                      </div>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: 14.5 }}>{rep.accountName}</strong>
                          <span className="badge badge-repay">
                            {rep.isPrepayment
                              ? '提前还本'
                              : rep.accountKind === 'credit'
                              ? '信用卡还款'
                              : '贷款期供'}
                          </span>
                          <span className="badge badge-neutral">
                            <Lock size={10} /> 已同步账本 #{rep.linkedValueRecordId}
                          </span>
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
                          还款日期：{rep.occurredDate} · 本金抵扣{' '}
                          {formatMoney(rep.principalPart, rep.currency)}
                          {rep.interestPart > 0 &&
                            ` · 利息/手续费 ${formatMoney(rep.interestPart, rep.currency)}`}
                          {rep.note && ` · ${rep.note}`}
                        </div>
                      </div>
                    </div>

                    <div className="goods-row-aside">
                      <div className="goods-row-price">
                        <div
                          className="tabular"
                          style={{ fontWeight: 700, color: 'var(--color-repay)', fontSize: 15.5 }}
                        >
                          -{formatMoney(rep.amount, rep.currency)}
                        </div>
                        {rep.currency !== 'CNY' && (
                          <div className="tabular" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                            同步账本 ¥{cnyEq.toFixed(2)}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm"
                        title="撤销此笔还款，回退待还本金并自动移除账本同步支出"
                        onClick={() => {
                          if (
                            window.confirm(
                              `确定撤销「${rep.accountName}」${formatMoney(
                                rep.amount,
                                rep.currency
                              )} 的还款记录吗？\n\n撤销后：账户待还本金将自动回退，且价值账本中自动同步的「${REPAYMENT_SYNC_CATEGORY}」支出也将同步删除。`
                            )
                          ) {
                            revokeWealthRepayment(rep.id);
                          }
                        }}
                      >
                        <RotateCcw size={13} /> 撤销并回退
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* WEALTH ACCOUNTS LIST */
        <div className="goods-view-list">
          {filteredAccounts.length === 0 ? (
            <div className="surface-card empty-state">
              <div style={{ fontSize: 28 }}>💎</div>
              <div style={{ fontWeight: 600 }}>当前分类下暂无财富账户</div>
              <div style={{ fontSize: 12 }}>
                点击右上角「新增财富账户」，即可统一管理基金理财、信用卡账单或房贷车贷分期
              </div>
            </div>
          ) : (
            filteredAccounts.map((acc) => {
              const pnl = acc.currentValue - acc.principal;
              const roiPct = acc.principal > 0 ? (pnl / acc.principal) * 100 : 0;
              const creditPct =
                acc.creditLimit > 0
                  ? Math.min(100, (acc.usedBalance / acc.creditLimit) * 100)
                  : 0;
              const loanPaidPrincipal = Math.max(0, acc.totalPrincipal - acc.remainingPrincipal);
              const loanPaidPct =
                acc.totalPrincipal > 0
                  ? Math.min(100, (loanPaidPrincipal / acc.totalPrincipal) * 100)
                  : 0;
              const dueDaysLeft =
                acc.kind !== 'investment' && acc.status === 'active'
                  ? daysUntilMonthlyDue(acc.dueDay)
                  : null;
              const maturityDaysLeft =
                acc.kind === 'investment' && acc.maturityDate
                  ? daysUntilDate(acc.maturityDate)
                  : null;

              const baseEquivalent =
                acc.currency !== base
                  ? convertToBaseCurrency(
                      acc.kind === 'investment'
                        ? acc.currentValue
                        : acc.kind === 'credit'
                        ? acc.usedBalance
                        : acc.remainingPrincipal,
                      acc.currency,
                      acc.exchangeRateToCny,
                      base,
                      exchangeRates
                    )
                  : null;

              return (
                <div
                  key={acc.id}
                  className="goods-list-row"
                  style={{ cursor: 'pointer' }}
                  onClick={() => setEditorTarget({ account: acc, defaultKind: acc.kind })}
                >
                  <div className="goods-row-main">
                    <div className="goods-thumb" style={{ cursor: 'pointer' }}>
                      <img src={resolveIconUrl(acc.iconName)} alt={acc.name} />
                    </div>

                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: 15 }}>{acc.name}</strong>
                        {kindBadge(acc.kind)}
                        {acc.subtype && <span className="badge badge-neutral">{acc.subtype}</span>}
                        {acc.status === 'settled' && (
                          <span className="badge badge-gui">🎉 已结清</span>
                        )}
                        {acc.status === 'archived' && (
                          <span className="badge badge-neutral">已归档</span>
                        )}
                      </div>

                      <div
                        style={{
                          fontSize: 12,
                          color: 'var(--text-secondary)',
                          marginTop: 4,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          flexWrap: 'wrap',
                        }}
                      >
                        {acc.institution && <span>🏛 {acc.institution}</span>}
                        {acc.code && <span>· {acc.code}</span>}
                        {acc.kind === 'investment' && (
                          <>
                            <span className="tabular">
                              · 投入本金 {formatMoney(acc.principal, acc.currency)}
                            </span>
                            {acc.annualRate > 0 && (
                              <span className="tabular">· 参考年化 {acc.annualRate}%</span>
                            )}
                            {maturityDaysLeft !== null && (
                              <span
                                style={{
                                  color:
                                    maturityDaysLeft <= 14
                                      ? 'var(--accent-brand)'
                                      : 'var(--text-secondary)',
                                  fontWeight: maturityDaysLeft <= 14 ? 600 : 400,
                                }}
                              >
                                ·{' '}
                                {maturityDaysLeft >= 0
                                  ? `${maturityDaysLeft} 天后到期 (${acc.maturityDate})`
                                  : `已到期 (${acc.maturityDate})`}
                              </span>
                            )}
                          </>
                        )}

                        {acc.kind === 'credit' && (
                          <>
                            <span className="tabular">
                              · 授信额度 {formatMoney(acc.creditLimit, acc.currency)} (可用{' '}
                              {formatMoney(
                                Math.max(0, acc.creditLimit - acc.usedBalance),
                                acc.currency
                              )}
                              )
                            </span>
                            {acc.statementDay && <span>· 每月 {acc.statementDay} 日出账</span>}
                            {acc.dueDay && (
                              <span
                                style={{
                                  color:
                                    dueDaysLeft !== null &&
                                    dueDaysLeft <= 5 &&
                                    acc.usedBalance > 0
                                      ? 'var(--color-fou)'
                                      : 'var(--text-secondary)',
                                  fontWeight:
                                    dueDaysLeft !== null &&
                                    dueDaysLeft <= 5 &&
                                    acc.usedBalance > 0
                                      ? 700
                                      : 400,
                                }}
                              >
                                · 每月 {acc.dueDay} 日还款
                                {dueDaysLeft !== null && acc.usedBalance > 0
                                  ? dueDaysLeft === 0
                                    ? '（今天还款日！）'
                                    : `（${dueDaysLeft} 天后）`
                                  : ''}
                              </span>
                            )}
                          </>
                        )}

                        {acc.kind === 'loan' && (
                          <>
                            <span className="tabular">
                              · 总额 {formatCompactMoney(acc.totalPrincipal, acc.currency)}
                            </span>
                            {acc.annualRate > 0 && <span className="tabular">· 年利率 {acc.annualRate}%</span>}
                            <span>
                              ·{' '}
                              {acc.repaymentMethod === 'equal_principal'
                                ? '等额本金'
                                : acc.repaymentMethod === 'custom'
                                ? '自定义分期'
                                : '等额本息'}
                            </span>
                            {acc.totalPeriods > 0 && (
                              <span className="tabular">
                                · 已还 {acc.paidPeriods}/{acc.totalPeriods} 期
                              </span>
                            )}
                            {acc.dueDay && acc.remainingPrincipal > 0 && (
                              <span
                                style={{
                                  color:
                                    dueDaysLeft !== null && dueDaysLeft <= 5
                                      ? 'var(--color-fou)'
                                      : 'var(--text-secondary)',
                                  fontWeight:
                                    dueDaysLeft !== null && dueDaysLeft <= 5 ? 700 : 400,
                                }}
                              >
                                · 每月 {acc.dueDay} 日扣款
                                {dueDaysLeft !== null
                                  ? dueDaysLeft === 0
                                    ? '（今天扣款日）'
                                    : `（${dueDaysLeft} 天后）`
                                  : ''}
                              </span>
                            )}
                          </>
                        )}
                      </div>

                      {/* Utilization or Loan Progress Bar */}
                      {acc.kind === 'credit' && acc.creditLimit > 0 && (
                        <div style={{ marginTop: 8, maxWidth: 360 }}>
                          <div className="progress-track">
                            <div
                              className="progress-fill"
                              style={{
                                width: `${creditPct}%`,
                                background:
                                  creditPct > 75 ? 'var(--color-fou)' : 'var(--color-xu)',
                              }}
                            />
                          </div>
                        </div>
                      )}

                      {acc.kind === 'loan' && acc.totalPrincipal > 0 && (
                        <div style={{ marginTop: 8, maxWidth: 380 }}>
                          <div
                            className="tabular"
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              fontSize: 11.5,
                              color: 'var(--text-muted)',
                              marginBottom: 3,
                            }}
                          >
                            <span>已归还本金 {loanPaidPct.toFixed(1)}%</span>
                            <span>
                              预计月供 {formatMoney(acc.monthlyPayment, acc.currency)}
                            </span>
                          </div>
                          <div className="progress-track">
                            <div
                              className="progress-fill"
                              style={{
                                width: `${loanPaidPct}%`,
                                background: 'var(--color-gui)',
                              }}
                            />
                          </div>
                        </div>
                      )}

                      {acc.remarks && (
                        <div
                          style={{
                            fontSize: 11.5,
                            color: 'var(--text-muted)',
                            marginTop: 4,
                            wordBreak: 'break-word',
                          }}
                        >
                          {acc.remarks}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right Aside Metrics & Action Buttons */}
                  <div
                    className="goods-row-aside"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="goods-row-price">
                      {acc.kind === 'investment' ? (
                        <>
                          <div
                            className="tabular"
                            style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}
                          >
                            {formatMoney(acc.currentValue, acc.currency)}
                          </div>
                          <div
                            className="tabular"
                            style={{
                              fontSize: 12,
                              fontWeight: 600,
                              color: pnl >= 0 ? 'var(--color-gui)' : 'var(--color-fou)',
                            }}
                          >
                            {pnl >= 0 ? '+' : ''}
                            {formatMoney(pnl, acc.currency)} ({pnl >= 0 ? '+' : ''}
                            {roiPct.toFixed(2)}%)
                          </div>
                        </>
                      ) : acc.kind === 'credit' ? (
                        <>
                          <div
                            className="tabular"
                            style={{
                              fontSize: 16,
                              fontWeight: 700,
                              color:
                                acc.usedBalance > 0
                                  ? 'var(--color-repay)'
                                  : 'var(--text-muted)',
                            }}
                          >
                            {acc.usedBalance > 0
                              ? `待还 ${formatMoney(acc.usedBalance, acc.currency)}`
                              : '本期无欠款'}
                          </div>
                          <div className="tabular" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                            额度使用率 {creditPct.toFixed(1)}%
                          </div>
                        </>
                      ) : (
                        <>
                          <div
                            className="tabular"
                            style={{
                              fontSize: 16,
                              fontWeight: 700,
                              color:
                                acc.remainingPrincipal > 0
                                  ? 'var(--color-repay)'
                                  : 'var(--color-gui)',
                            }}
                          >
                            {acc.remainingPrincipal > 0
                              ? `待还 ${formatCompactMoney(acc.remainingPrincipal, acc.currency)}`
                              : '已全部结清'}
                          </div>
                          <div className="tabular" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                            {baseEquivalent !== null
                              ? `折合 ${formatCompactMoney(baseEquivalent, base)}`
                              : `月供 ${formatMoney(acc.monthlyPayment, acc.currency)}`}
                          </div>
                        </>
                      )}
                    </div>

                    <div className="goods-row-actions">
                      {acc.kind === 'investment' && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setQuickBalanceAcc(acc)}
                        >
                          <RefreshCw size={13} /> 更新市值
                        </button>
                      )}

                      {acc.kind === 'credit' && (
                        <>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => setQuickBalanceAcc(acc)}
                          >
                            <Edit3 size={13} /> 记账单额
                          </button>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => setRepayTargetAcc(acc)}
                          >
                            <Check size={13} /> 打卡还款
                          </button>
                        </>
                      )}

                      {acc.kind === 'loan' && acc.remainingPrincipal > 0 && (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => setRepayTargetAcc(acc)}
                        >
                          <Check size={13} /> 打卡还贷
                        </button>
                      )}

                      <button
                        type="button"
                        className="icon-btn"
                        title="编辑账户详情"
                        onClick={() => setEditorTarget({ account: acc, defaultKind: acc.kind })}
                      >
                        <Edit3 size={14} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* 1. WEALTH ACCOUNT CREATE / EDIT MODAL */}
      {editorTarget && (
        <WealthAccountEditorModal
          account={editorTarget.account}
          defaultKind={editorTarget.defaultKind}
          existingReminder={
            editorTarget.account
              ? reminders.find(
                  (r) => r.sourceType === 'wealth' && r.sourceId === editorTarget.account!.id
                )
              : undefined
          }
          exchangeRates={exchangeRates}
          onSave={(payload, remCfg) => {
            saveWealthAccount(payload, remCfg);
            if (isAuthenticated) setEditorTarget(null);
          }}
          onDelete={
            editorTarget.account
              ? () => {
                  if (!isAuthenticated) {
                    deleteWealthAccount(editorTarget.account!.id);
                    return;
                  }
                  if (window.confirm(`确定删除财富账户「${editorTarget.account!.name}」吗？`)) {
                    deleteWealthAccount(editorTarget.account!.id);
                    setEditorTarget(null);
                  }
                }
              : undefined
          }
          onClose={() => setEditorTarget(null)}
        />
      )}

      {/* 2. QUICK UPDATE MARKET VALUE / CREDIT STATEMENT MODAL */}
      {quickBalanceAcc && (
        <WealthQuickBalanceModal
          account={quickBalanceAcc}
          onSave={(patch) => {
            quickUpdateWealthBalance(quickBalanceAcc.id, patch);
            if (isAuthenticated) setQuickBalanceAcc(null);
          }}
          onClose={() => setQuickBalanceAcc(null)}
        />
      )}

      {/* 3. RECORD REPAYMENT (AUTO-SYNC TO VALUE LEDGER) MODAL */}
      {repayTargetAcc && (
        <WealthRepaymentModal
          account={repayTargetAcc}
          exchangeRates={exchangeRates}
          onSubmit={(input) => {
            const ok = recordWealthRepayment(input);
            if (ok) setRepayTargetAcc(null);
          }}
          onClose={() => setRepayTargetAcc(null)}
        />
      )}
    </div>
  );
};

/* ============================================================================
   MODAL 1: WEALTH ACCOUNT EDITOR
   ============================================================================ */

const WealthAccountEditorModal: React.FC<{
  account?: WealthAccount;
  defaultKind: WealthAccountKind;
  existingReminder?: { enabled: boolean; daysBefore: number; reminderTime: string };
  exchangeRates: Record<CurrencyCode, number>;
  onSave: (
    payload: Omit<WealthAccount, 'id' | 'sortOrder' | 'createdAt' | 'updatedAt'> & {
      id?: number;
      sortOrder?: number;
    },
    reminderCfg?: { enabled: boolean; daysBefore: number; reminderTime: string }
  ) => void;
  onDelete?: () => void;
  onClose: () => void;
}> = ({
  account,
  defaultKind,
  existingReminder,
  exchangeRates,
  onSave,
  onDelete,
  onClose,
}) => {
  const [kind, setKind] = useState<WealthAccountKind>(account?.kind || defaultKind);
  const [subtype, setSubtype] = useState(
    account?.subtype || SUBTYPE_OPTIONS[account?.kind || defaultKind][0]
  );
  const [name, setName] = useState(account?.name || '');
  const [institution, setInstitution] = useState(account?.institution || '');
  const [code, setCode] = useState(account?.code || '');
  const [iconName, setIconName] = useState(
    account?.iconName || DEFAULT_ICON_BY_KIND[account?.kind || defaultKind]
  );
  const [showIconPicker, setShowIconPicker] = useState(false);

  const [currency, setCurrency] = useState<CurrencyCode>(account?.currency || 'CNY');
  const [exchangeRateToCny, setExchangeRateToCny] = useState<string>(
    String(account?.exchangeRateToCny || exchangeRates[account?.currency || 'CNY'] || 1)
  );

  // Investment fields
  const [principal, setPrincipal] = useState(String(account?.principal ?? ''));
  const [currentValue, setCurrentValue] = useState(String(account?.currentValue ?? ''));
  const [annualRate, setAnnualRate] = useState(String(account?.annualRate ?? ''));
  const [maturityDate, setMaturityDate] = useState(account?.maturityDate || '');

  // Credit fields
  const [creditLimit, setCreditLimit] = useState(String(account?.creditLimit ?? ''));
  const [usedBalance, setUsedBalance] = useState(String(account?.usedBalance ?? ''));
  const [statementDay, setStatementDay] = useState(
    account?.statementDay ? String(account.statementDay) : '5'
  );

  // Loan fields
  const [totalPrincipal, setTotalPrincipal] = useState(String(account?.totalPrincipal ?? ''));
  const [remainingPrincipal, setRemainingPrincipal] = useState(
    String(account?.remainingPrincipal ?? '')
  );
  const [repaymentMethod, setRepaymentMethod] = useState<LoanRepaymentMethod>(
    account?.repaymentMethod || 'equal_payment'
  );
  const [totalPeriods, setTotalPeriods] = useState(String(account?.totalPeriods || 360));
  const [paidPeriods, setPaidPeriods] = useState(String(account?.paidPeriods || 0));
  const [monthlyPayment, setMonthlyPayment] = useState(
    account?.monthlyPayment ? String(account.monthlyPayment) : ''
  );

  // Shared dates & status
  const [startDate, setStartDate] = useState(account?.startDate || todayISO());
  const [dueDay, setDueDay] = useState(account?.dueDay ? String(account.dueDay) : '15');
  const [status, setStatus] = useState<WealthAccountStatus>(account?.status || 'active');
  const [remarks, setRemarks] = useState(account?.remarks || '');

  // Reminder rule
  const [remEnabled, setRemEnabled] = useState(existingReminder ? existingReminder.enabled : true);
  const [remDaysBefore, setRemDaysBefore] = useState(String(existingReminder?.daysBefore ?? 3));
  const [remTime, setRemTime] = useState(existingReminder?.reminderTime || '09:30');

  const switchKind = (nextKind: WealthAccountKind) => {
    setKind(nextKind);
    if (!SUBTYPE_OPTIONS[nextKind].includes(subtype)) {
      setSubtype(SUBTYPE_OPTIONS[nextKind][0]);
    }
    if (!account) {
      setIconName(DEFAULT_ICON_BY_KIND[nextKind]);
    }
  };

  const handleCurrencyChange = (nextCur: CurrencyCode) => {
    setCurrency(nextCur);
    const rate = exchangeRates[nextCur] || getCurrencyMeta(nextCur).defaultRateToCny;
    setExchangeRateToCny(String(rate));
  };

  const autoCalcLoan = useMemo(() => {
    const remP = parseFloat(remainingPrincipal) || parseFloat(totalPrincipal) || 0;
    const totN = Math.max(0, parseInt(totalPeriods, 10) || 0);
    const paidN = Math.max(0, parseInt(paidPeriods, 10) || 0);
    const remN = Math.max(1, totN - paidN);
    return estimateLoanInstallment({
      remainingPrincipal: remP,
      annualRatePct: parseFloat(annualRate) || 0,
      remainingPeriods: remN,
      method: repaymentMethod,
    });
  }, [remainingPrincipal, totalPrincipal, totalPeriods, paidPeriods, annualRate, repaymentMethod]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) return;

    const rateVal = Math.max(0.0001, parseFloat(exchangeRateToCny) || 1);
    const totP = Math.max(0, parseFloat(totalPrincipal) || 0);
    const remP =
      remainingPrincipal.trim() !== ''
        ? Math.max(0, parseFloat(remainingPrincipal) || 0)
        : totP;
    const finalMonthly =
      kind === 'loan'
        ? parseFloat(monthlyPayment) > 0
          ? parseFloat(monthlyPayment)
          : autoCalcLoan.monthlyPayment
        : 0;

    const parsedDueDay =
      kind !== 'investment' && parseInt(dueDay, 10) >= 1
        ? Math.min(31, Math.max(1, parseInt(dueDay, 10)))
        : null;

    const parsedStatementDay =
      kind === 'credit' && parseInt(statementDay, 10) >= 1
        ? Math.min(31, Math.max(1, parseInt(statementDay, 10)))
        : null;

    onSave(
      {
        id: account?.id,
        sortOrder: account?.sortOrder,
        kind,
        subtype: subtype.trim() || SUBTYPE_OPTIONS[kind][0],
        name: cleanName,
        institution: institution.trim(),
        code: code.trim(),
        iconName,
        currency,
        exchangeRateToCny: currency === 'CNY' ? 1 : rateVal,
        principal: kind === 'investment' ? Math.max(0, parseFloat(principal) || 0) : 0,
        currentValue:
          kind === 'investment'
            ? currentValue.trim() !== ''
              ? Math.max(0, parseFloat(currentValue) || 0)
              : Math.max(0, parseFloat(principal) || 0)
            : 0,
        annualRate: Math.max(0, parseFloat(annualRate) || 0),
        maturityDate: kind === 'investment' && maturityDate ? maturityDate : null,
        creditLimit: kind === 'credit' ? Math.max(0, parseFloat(creditLimit) || 0) : 0,
        usedBalance: kind === 'credit' ? Math.max(0, parseFloat(usedBalance) || 0) : 0,
        statementDay: parsedStatementDay,
        totalPrincipal: kind === 'loan' ? totP : 0,
        remainingPrincipal: kind === 'loan' ? remP : 0,
        repaymentMethod: kind === 'loan' ? repaymentMethod : 'equal_payment',
        totalPeriods: kind === 'loan' ? Math.max(0, parseInt(totalPeriods, 10) || 0) : 0,
        paidPeriods: kind === 'loan' ? Math.max(0, parseInt(paidPeriods, 10) || 0) : 0,
        monthlyPayment: finalMonthly,
        startDate,
        dueDay: parsedDueDay,
        status,
        remarks: remarks.trim(),
      },
      {
        enabled: remEnabled,
        daysBefore: Math.max(0, parseInt(remDaysBefore, 10) || 3),
        reminderTime: remTime || '09:30',
      }
    );
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>{account ? '编辑财富账户' : '新增财富账户（理财 / 信用 / 待还贷款）'}</h3>
          <button type="button" className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="form-field">
            <label className="form-label">账户大类</label>
            <div className="segmented-bar" style={{ width: '100%' }}>
              <button
                type="button"
                className={`segmented-tab ${kind === 'investment' ? 'active' : ''}`}
                style={{ flex: 1, justifyContent: 'center' }}
                onClick={() => switchKind('investment')}
              >
                <PiggyBank size={14} /> 理财与资金
              </button>
              <button
                type="button"
                className={`segmented-tab ${kind === 'credit' ? 'active' : ''}`}
                style={{ flex: 1, justifyContent: 'center' }}
                onClick={() => switchKind('credit')}
              >
                <CreditCard size={14} /> 信用账户
              </button>
              <button
                type="button"
                className={`segmented-tab ${kind === 'loan' ? 'active' : ''}`}
                style={{ flex: 1, justifyContent: 'center' }}
                onClick={() => switchKind('loan')}
              >
                <Landmark size={14} /> 待还贷款与分期
              </button>
            </div>
          </div>

          <div className="editor-hero-row">
            <button
              type="button"
              className="goods-thumb"
              style={{
                width: 60,
                height: 60,
                border: '1px dashed var(--border-strong)',
                cursor: 'pointer',
              }}
              onClick={() => setShowIconPicker(true)}
              title="点击更换账户图标"
            >
              <img src={resolveIconUrl(iconName)} alt="icon" />
            </button>
            <div className="form-grid" style={{ flex: 1 }}>
              <div className="form-field">
                <label className="form-label">账户名称 *</label>
                <input
                  className="input-field"
                  required
                  placeholder={
                    kind === 'investment'
                      ? '如：沪深300定投 / 招行朝朝宝'
                      : kind === 'credit'
                      ? '如：招商银行白金信用卡'
                      : '如：首套房商业按揭贷款'
                  }
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label className="form-label">细分类别</label>
                <select
                  className="select-field"
                  value={subtype}
                  onChange={(e) => setSubtype(e.target.value)}
                >
                  {SUBTYPE_OPTIONS[kind].map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="form-grid">
            <div className="form-field">
              <label className="form-label">所属银行 / 券商机构</label>
              <input
                className="input-field"
                placeholder="如：招商银行 / 建设银行"
                value={institution}
                onChange={(e) => setInstitution(e.target.value)}
              />
            </div>
            <div className="form-field">
              <label className="form-label">
                {kind === 'investment' ? '基金/股票代码或尾号' : '卡号尾号 / 合同标识'}
              </label>
              <input
                className="input-field"
                placeholder={kind === 'investment' ? '如：510300 / 尾号6628' : '如：尾号 8821'}
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </div>
            <div className="form-field">
              <label className="form-label">账户币种</label>
              <select
                className="select-field"
                value={currency}
                onChange={(e) => handleCurrencyChange(e.target.value as CurrencyCode)}
              >
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} · {c.name} ({c.symbol})
                  </option>
                ))}
              </select>
            </div>
            {currency !== 'CNY' && (
              <div className="form-field">
                <label className="form-label">锁定人民币汇率 (1 {currency} = ? CNY)</label>
                <input
                  className="input-field tabular"
                  type="number"
                  step="0.0001"
                  value={exchangeRateToCny}
                  onChange={(e) => setExchangeRateToCny(e.target.value)}
                />
              </div>
            )}
          </div>

          {kind === 'investment' && (
            <div className="surface-card" style={{ padding: 14, background: 'var(--bg-subtle)' }}>
              <div style={{ fontWeight: 650, fontSize: 12.5, color: 'var(--color-gui)', marginBottom: 10 }}>
                📈 理财本金与最新市值核算
              </div>
              <div className="form-grid">
                <div className="form-field">
                  <label className="form-label">投入总本金 ({currency}) *</label>
                  <input
                    className="input-field tabular"
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    placeholder="0.00"
                    value={principal}
                    onChange={(e) => setPrincipal(e.target.value)}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">当前总市值 / 余额 ({currency})</label>
                  <input
                    className="input-field tabular"
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="留空默认等于投入本金"
                    value={currentValue}
                    onChange={(e) => setCurrentValue(e.target.value)}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">参考年化收益率 (%)</label>
                  <input
                    className="input-field tabular"
                    type="number"
                    step="0.01"
                    placeholder="如：3.50"
                    value={annualRate}
                    onChange={(e) => setAnnualRate(e.target.value)}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">封闭 / 定期到期日 (选填)</label>
                  <input
                    className="input-field tabular"
                    type="date"
                    value={maturityDate}
                    onChange={(e) => setMaturityDate(e.target.value)}
                  />
                </div>
              </div>
            </div>
          )}

          {kind === 'credit' && (
            <div className="surface-card" style={{ padding: 14, background: 'var(--bg-subtle)' }}>
              <div style={{ fontWeight: 650, fontSize: 12.5, color: 'var(--color-xu)', marginBottom: 10 }}>
                💳 授信额度与账单还款周期
              </div>
              <div className="form-grid">
                <div className="form-field">
                  <label className="form-label">授信总额度 ({currency})</label>
                  <input
                    className="input-field tabular"
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="如：60000"
                    value={creditLimit}
                    onChange={(e) => setCreditLimit(e.target.value)}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">当前待还账单 / 已用额度 ({currency}) *</label>
                  <input
                    className="input-field tabular"
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    placeholder="0.00"
                    value={usedBalance}
                    onChange={(e) => setUsedBalance(e.target.value)}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">每月账单日 (1-31 日)</label>
                  <input
                    className="input-field tabular"
                    type="number"
                    min="1"
                    max="31"
                    value={statementDay}
                    onChange={(e) => setStatementDay(e.target.value)}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">每月最后还款日 (1-31 日)</label>
                  <input
                    className="input-field tabular"
                    type="number"
                    min="1"
                    max="31"
                    value={dueDay}
                    onChange={(e) => setDueDay(e.target.value)}
                  />
                </div>
              </div>
            </div>
          )}

          {kind === 'loan' && (
            <div className="surface-card" style={{ padding: 14, background: 'var(--bg-subtle)' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 10,
                  flexWrap: 'wrap',
                  gap: 8,
                }}
              >
                <span style={{ fontWeight: 650, fontSize: 12.5, color: 'var(--color-repay)' }}>
                  🏦 贷款本金、利率与分期摊销
                </span>
                {autoCalcLoan.monthlyPayment > 0 && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setMonthlyPayment(String(autoCalcLoan.monthlyPayment))}
                  >
                    填入试算月供 {formatMoney(autoCalcLoan.monthlyPayment, currency)}
                  </button>
                )}
              </div>
              <div className="form-grid">
                <div className="form-field">
                  <label className="form-label">贷款原始总额 ({currency}) *</label>
                  <input
                    className="input-field tabular"
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    placeholder="如：1200000"
                    value={totalPrincipal}
                    onChange={(e) => setTotalPrincipal(e.target.value)}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">当前剩余待还本金 ({currency})</label>
                  <input
                    className="input-field tabular"
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="留空默认等于贷款总额"
                    value={remainingPrincipal}
                    onChange={(e) => setRemainingPrincipal(e.target.value)}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">还款方式</label>
                  <select
                    className="select-field"
                    value={repaymentMethod}
                    onChange={(e) => setRepaymentMethod(e.target.value as LoanRepaymentMethod)}
                  >
                    <option value="equal_payment">等额本息 (每月还款总额固定)</option>
                    <option value="equal_principal">等额本金 (每月归还本金固定，递减)</option>
                    <option value="custom">自定义分期 / 自由还款</option>
                  </select>
                </div>
                <div className="form-field">
                  <label className="form-label">贷款年化利率 (%)</label>
                  <input
                    className="input-field tabular"
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="如：3.35"
                    value={annualRate}
                    onChange={(e) => setAnnualRate(e.target.value)}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">总期数 (月)</label>
                  <input
                    className="input-field tabular"
                    type="number"
                    min="1"
                    value={totalPeriods}
                    onChange={(e) => setTotalPeriods(e.target.value)}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">已还期数 (月)</label>
                  <input
                    className="input-field tabular"
                    type="number"
                    min="0"
                    value={paidPeriods}
                    onChange={(e) => setPaidPeriods(e.target.value)}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">预计每期应还月供 ({currency})</label>
                  <input
                    className="input-field tabular"
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder={
                      autoCalcLoan.monthlyPayment > 0
                        ? `自动试算：${autoCalcLoan.monthlyPayment}`
                        : '0.00'
                    }
                    value={monthlyPayment}
                    onChange={(e) => setMonthlyPayment(e.target.value)}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">每月固定还款日 (1-31 日)</label>
                  <input
                    className="input-field tabular"
                    type="number"
                    min="1"
                    max="31"
                    value={dueDay}
                    onChange={(e) => setDueDay(e.target.value)}
                  />
                </div>
              </div>
              {autoCalcLoan.monthlyPayment > 0 && (
                <div className="form-hint tabular" style={{ marginTop: 8 }}>
                  试算参考：下期预计本金 {formatMoney(autoCalcLoan.principalPart, currency)} + 利息{' '}
                  {formatMoney(autoCalcLoan.interestPart, currency)} · 剩余总利息约{' '}
                  {formatCompactMoney(autoCalcLoan.totalRemainingInterest, currency)}
                </div>
              )}
            </div>
          )}

          <div className="form-grid">
            <div className="form-field">
              <label className="form-label">账户状态</label>
              <select
                className="select-field"
                value={status}
                onChange={(e) => setStatus(e.target.value as WealthAccountStatus)}
              >
                <option value="active">在役 / 正常计入</option>
                <option value="settled">已结清 / 已赎回</option>
                <option value="archived">归档隐藏 (不计入总净值)</option>
              </select>
            </div>
            <div className="form-field">
              <label className="form-label">建档 / 起息日期</label>
              <input
                className="input-field tabular"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>
            <div className="form-field full">
              <label className="form-label">
                <span>
                  <Bell size={12} style={{ display: 'inline', marginRight: 4 }} />
                  {kind === 'investment' ? '到期提醒 (需填到期日)' : '每月还款日提前提醒'}
                </span>
              </label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={remEnabled}
                    onChange={(e) => setRemEnabled(e.target.checked)}
                  />
                  启用提醒
                </label>
                <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>提前</span>
                <input
                  className="input-field tabular"
                  type="number"
                  min="0"
                  max="30"
                  style={{ width: 72 }}
                  disabled={!remEnabled}
                  value={remDaysBefore}
                  onChange={(e) => setRemDaysBefore(e.target.value)}
                />
                <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>天，提醒时间</span>
                <input
                  className="input-field tabular"
                  type="time"
                  style={{ width: 124 }}
                  disabled={!remEnabled}
                  value={remTime}
                  onChange={(e) => setRemTime(e.target.value)}
                />
              </div>
            </div>
            <div className="form-field full">
              <label className="form-label">备注说明</label>
              <textarea
                className="textarea-field"
                rows={2}
                placeholder="记录定投策略、免年费条件、LPR重定价日或提前还贷计划..."
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
              />
            </div>
          </div>

          <div className="modal-footer modal-form-footer">
            {onDelete && (
              <button
                type="button"
                className="btn btn-danger btn-sm"
                style={{ marginRight: 'auto' }}
                onClick={onDelete}
              >
                <Trash2 size={14} /> 删除账户
              </button>
            )}
            <button type="button" className="btn" onClick={onClose}>
              取消
            </button>
            <button type="submit" className="btn btn-primary">
              <Check size={15} /> 保存账户
            </button>
          </div>
        </form>
      </div>

      {showIconPicker && (
        <ImagePickerAndEditorModal
          initialIcon={iconName}
          defaultQuery={name}
          onSelect={(ref) => {
            setIconName(ref);
            setShowIconPicker(false);
          }}
          onClose={() => setShowIconPicker(false)}
        />
      )}
    </div>
  );
};

/* ============================================================================
   MODAL 2: QUICK UPDATE MARKET VALUE / CREDIT STATEMENT BALANCE
   ============================================================================ */

const WealthQuickBalanceModal: React.FC<{
  account: WealthAccount;
  onSave: (patch: { currentValue?: number; principal?: number; usedBalance?: number }) => void;
  onClose: () => void;
}> = ({ account, onSave, onClose }) => {
  const [principal, setPrincipal] = useState(String(account.principal));
  const [currentValue, setCurrentValue] = useState(String(account.currentValue));
  const [usedBalance, setUsedBalance] = useState(String(account.usedBalance));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (account.kind === 'investment') {
      onSave({
        principal: Math.max(0, parseFloat(principal) || 0),
        currentValue: Math.max(0, parseFloat(currentValue) || 0),
      });
    } else {
      onSave({
        usedBalance: Math.max(0, parseFloat(usedBalance) || 0),
      });
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>
            {account.kind === 'investment' ? '📈 更新理财市值与本金' : '💳 更新本期信用卡待还账单'}
          </h3>
          <button type="button" className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
            账户：<strong>{account.name}</strong> ({account.currency})
          </div>
          {account.kind === 'investment' ? (
            <>
              <div className="form-field">
                <label className="form-label">当前投入总本金 ({account.currency})</label>
                <input
                  className="input-field tabular"
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={principal}
                  onChange={(e) => setPrincipal(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label className="form-label">最新总市值 / 账户余额 ({account.currency})</label>
                <input
                  className="input-field tabular"
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  autoFocus
                  value={currentValue}
                  onChange={(e) => setCurrentValue(e.target.value)}
                />
              </div>
            </>
          ) : (
            <div className="form-field">
              <label className="form-label">最新待还账单总额 ({account.currency})</label>
              <input
                className="input-field tabular"
                type="number"
                step="0.01"
                min="0"
                required
                autoFocus
                value={usedBalance}
                onChange={(e) => setUsedBalance(e.target.value)}
              />
              <div className="form-hint">
                提示：日常刷卡记在价值账本对应消费类目即可；出账后在此校准待还总额，实际还款时点击「打卡还款」会自动同步至只读类目「{REPAYMENT_SYNC_CATEGORY}」。
              </div>
            </div>
          )}
          <div className="modal-footer modal-form-footer">
            <button type="button" className="btn" onClick={onClose}>
              取消
            </button>
            <button type="submit" className="btn btn-primary">
              <Check size={14} /> 确认更新
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* ============================================================================
   MODAL 3: RECORD REPAYMENT (AUTO-SYNCS LOCKED EXPENSE TO VALUE LEDGER)
   ============================================================================ */

const WealthRepaymentModal: React.FC<{
  account: WealthAccount;
  exchangeRates: Record<CurrencyCode, number>;
  onSubmit: (input: {
    accountId: number;
    principalPart: number;
    interestPart: number;
    occurredDate: string;
    isPrepayment: boolean;
    note: string;
  }) => void;
  onClose: () => void;
}> = ({ account, exchangeRates, onSubmit, onClose }) => {
  const defaultEstimate = useMemo(() => {
    if (account.kind === 'credit') {
      return {
        principalPart: account.usedBalance > 0 ? account.usedBalance : 0,
        interestPart: 0,
      };
    }
    const remPeriods = Math.max(1, account.totalPeriods - account.paidPeriods);
    const est = estimateLoanInstallment({
      remainingPrincipal: account.remainingPrincipal,
      annualRatePct: account.annualRate,
      remainingPeriods: remPeriods,
      method: account.repaymentMethod,
    });
    if (account.monthlyPayment > 0 && account.repaymentMethod !== 'equal_principal') {
      const interest = est.interestPart;
      const principal = Math.max(0, Math.round((account.monthlyPayment - interest) * 100) / 100);
      return { principalPart: principal, interestPart: interest };
    }
    return { principalPart: est.principalPart, interestPart: est.interestPart };
  }, [account]);

  const [isPrepayment, setIsPrepayment] = useState(false);
  const [principalPart, setPrincipalPart] = useState(String(defaultEstimate.principalPart));
  const [interestPart, setInterestPart] = useState(String(defaultEstimate.interestPart));
  const [occurredDate, setOccurredDate] = useState(todayISO());
  const [note, setNote] = useState('');

  const handleTogglePrepayment = (prepay: boolean) => {
    setIsPrepayment(prepay);
    if (prepay) {
      setInterestPart('0');
    } else {
      setPrincipalPart(String(defaultEstimate.principalPart));
      setInterestPart(String(defaultEstimate.interestPart));
    }
  };

  const pVal = Math.max(0, parseFloat(principalPart) || 0);
  const iVal = Math.max(0, parseFloat(interestPart) || 0);
  const totalOrig = Math.round((pVal + iVal) * 100) / 100;
  const rateToCny =
    account.currency === 'CNY'
      ? 1
      : account.exchangeRateToCny > 0
      ? account.exchangeRateToCny
      : exchangeRates[account.currency] || 1;
  const cnySyncAmount = Math.round(totalOrig * rateToCny * 100) / 100;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (totalOrig <= 0) return;
    onSubmit({
      accountId: account.id,
      principalPart: pVal,
      interestPart: iVal,
      occurredDate,
      isPrepayment,
      note,
    });
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>
            {account.kind === 'credit' ? '💳 信用卡打卡还款' : '🏦 贷款打卡还款 / 提前还本'}
          </h3>
          <button type="button" className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div
            className="surface-card"
            style={{
              padding: '11px 14px',
              background: 'var(--bg-subtle)',
            }}
          >
            <div style={{ fontWeight: 650, fontSize: 14 }}>{account.name}</div>
            <div className="tabular" style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
              当前待还本金/账单：
              <strong>
                {formatMoney(
                  account.kind === 'credit' ? account.usedBalance : account.remainingPrincipal,
                  account.currency
                )}
              </strong>
              {account.dueDay && ` · 下个还款日 ${nextMonthlyDueISO(account.dueDay)}`}
            </div>
          </div>

          {account.kind === 'loan' && (
            <div className="segmented-bar" style={{ width: '100%' }}>
              <button
                type="button"
                className={`segmented-tab ${!isPrepayment ? 'active' : ''}`}
                style={{ flex: 1, justifyContent: 'center' }}
                onClick={() => handleTogglePrepayment(false)}
              >
                常规按期月供 (期数 +1)
              </button>
              <button
                type="button"
                className={`segmented-tab ${isPrepayment ? 'active' : ''}`}
                style={{ flex: 1, justifyContent: 'center' }}
                onClick={() => handleTogglePrepayment(true)}
              >
                提前还本 (直扣本金并重算月供)
              </button>
            </div>
          )}

          <div className="form-grid">
            <div className="form-field">
              <label className="form-label">
                {account.kind === 'credit'
                  ? `归还账单本金 (${account.currency}) *`
                  : `抵扣贷款本金 (${account.currency}) *`}
              </label>
              <input
                className="input-field tabular"
                type="number"
                step="0.01"
                min="0"
                required
                value={principalPart}
                onChange={(e) => setPrincipalPart(e.target.value)}
              />
            </div>
            <div className="form-field">
              <label className="form-label">
                {account.kind === 'credit'
                  ? `分期手续费 / 利息 (${account.currency})`
                  : `本期利息部分 (${account.currency})`}
              </label>
              <input
                className="input-field tabular"
                type="number"
                step="0.01"
                min="0"
                value={interestPart}
                onChange={(e) => setInterestPart(e.target.value)}
              />
            </div>
            <div className="form-field">
              <label className="form-label">实际扣款 / 还款日期</label>
              <input
                className="input-field tabular"
                type="date"
                required
                value={occurredDate}
                onChange={(e) => setOccurredDate(e.target.value)}
              />
            </div>
            <div className="form-field">
              <label className="form-label">补充备注 (选填)</label>
              <input
                className="input-field"
                placeholder="如：工资卡代扣 / 年终奖提前还本"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>
          </div>

          <div
            className="surface-card"
            style={{
              padding: '12px 14px',
              background: 'var(--color-repay-bg)',
              borderColor: 'color-mix(in srgb, var(--color-repay) 32%, var(--border-subtle))',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12.5, fontWeight: 650, color: 'var(--color-repay)' }}>
                <Lock size={12} style={{ display: 'inline', verticalAlign: '-1px', marginRight: 5 }} />
                自动同步至价值账本（只读锁定类目）
              </span>
              <span className="badge badge-repay">{REPAYMENT_SYNC_CATEGORY}</span>
            </div>
            <div
              className="tabular"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginTop: 8,
                gap: 8,
                flexWrap: 'wrap',
              }}
            >
              <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                还款后剩余待还：
                <strong>
                  {formatMoney(
                    Math.max(
                      0,
                      (account.kind === 'credit'
                        ? account.usedBalance
                        : account.remainingPrincipal) - pVal
                    ),
                    account.currency
                  )}
                </strong>
              </span>
              <strong style={{ fontSize: 15, color: 'var(--color-repay)' }}>
                同步支出 ¥{cnySyncAmount.toFixed(2)}
              </strong>
            </div>
          </div>

          <div className="modal-footer modal-form-footer">
            <button type="button" className="btn" onClick={onClose}>
              取消
            </button>
            <button type="submit" className="btn btn-primary" disabled={totalOrig <= 0}>
              <Check size={15} /> 确认打卡还款并同步账本
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
