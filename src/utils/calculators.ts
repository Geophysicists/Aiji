import {
  CurrencyCode,
  CurrencyMeta,
  GoodsItem,
  LoanRepaymentMethod,
  REPAYMENT_SYNC_CATEGORY,
  SubscriptionItem,
  SubscriptionPayment,
  ValueRecord,
  WealthAccount,
  WorkbenchSettings,
} from '../types/models';

export const CURRENCIES: CurrencyMeta[] = [
  { code: 'CNY', name: '人民币', symbol: '¥', defaultRateToCny: 1 },
  { code: 'USD', name: '美元', symbol: '$', defaultRateToCny: 7.24 },
  { code: 'EUR', name: '欧元', symbol: '€', defaultRateToCny: 7.82 },
  { code: 'HKD', name: '港币', symbol: 'HK$', defaultRateToCny: 0.93 },
  { code: 'JPY', name: '日元', symbol: 'JP¥', defaultRateToCny: 0.048 },
  { code: 'GBP', name: '英镑', symbol: '£', defaultRateToCny: 9.15 },
  { code: 'TWD', name: '新台币', symbol: 'NT$', defaultRateToCny: 0.225 },
  { code: 'SGD', name: '新加坡元', symbol: 'S$', defaultRateToCny: 5.38 },
  { code: 'AUD', name: '澳元', symbol: 'A$', defaultRateToCny: 4.72 },
  { code: 'CAD', name: '加元', symbol: 'C$', defaultRateToCny: 5.18 },
  { code: 'KRW', name: '韩元', symbol: '₩', defaultRateToCny: 0.0052 },
  { code: 'CHF', name: '瑞士法郎', symbol: 'CHF ', defaultRateToCny: 8.19 },
];

export function getCurrencyMeta(code: CurrencyCode): CurrencyMeta {
  return CURRENCIES.find((c) => c.code === code) || CURRENCIES[0];
}

export function formatMoney(amount: number, currency: CurrencyCode = 'CNY', digits = 2): string {
  const meta = getCurrencyMeta(currency);
  const val = Number.isFinite(amount) ? amount : 0;
  const formatted = val.toLocaleString('zh-CN', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return `${meta.symbol}${formatted}`;
}

export function formatCompactMoney(amount: number, currency: CurrencyCode = 'CNY'): string {
  const meta = getCurrencyMeta(currency);
  const val = Number.isFinite(amount) ? amount : 0;
  if (Math.abs(val) >= 10000) {
    return `${meta.symbol}${(val / 10000).toFixed(2)}万`;
  }
  return formatMoney(val, currency, Number.isInteger(val) ? 0 : 2);
}

/**
 * Convert an amount in `fromCurrency` (with locked `itemRateToCny`) into `baseCurrency`.
 */
export function convertToBaseCurrency(
  amount: number,
  fromCurrency: CurrencyCode,
  itemRateToCny: number,
  baseCurrency: CurrencyCode,
  exchangeRatesToCny: Record<CurrencyCode, number>
): number {
  if (fromCurrency === baseCurrency) return amount;
  const toCny = itemRateToCny > 0 ? itemRateToCny : exchangeRatesToCny[fromCurrency] || 1;
  const amountInCny = amount * toCny;
  if (baseCurrency === 'CNY') return amountInCny;
  const baseToCny = exchangeRatesToCny[baseCurrency] || getCurrencyMeta(baseCurrency).defaultRateToCny;
  return baseToCny > 0 ? amountInCny / baseToCny : amountInCny;
}

export function todayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseLocalDate(iso?: string | null): Date {
  if (!iso) return new Date();
  const [y, m, d] = iso.split('-').map((n) => parseInt(n, 10));
  if (!y || !m || !d) return new Date(iso);
  return new Date(y, m - 1, d);
}

export function daysBetweenInclusive(startIso: string, endIso?: string | null): number {
  const start = parseLocalDate(startIso);
  const end = endIso ? parseLocalDate(endIso) : parseLocalDate(todayISO());
  const diffMs = end.getTime() - start.getTime();
  const days = Math.floor(diffMs / 86400000) + 1;
  return Math.max(1, days);
}

export function daysUntilDate(targetIso: string): number {
  const today = parseLocalDate(todayISO());
  const target = parseLocalDate(targetIso);
  return Math.ceil((target.getTime() - today.getTime()) / 86400000);
}

export function formatCompanionDuration(days: number, asYMD: boolean): string {
  if (!asYMD || days < 30) {
    return `${days} 天`;
  }
  const years = Math.floor(days / 365);
  const remAfterYears = days % 365;
  const months = Math.floor(remAfterYears / 30);
  const remDays = remAfterYears % 30;
  const parts: string[] = [];
  if (years > 0) parts.push(`${years}年`);
  if (months > 0) parts.push(`${months}个月`);
  if (remDays > 0 || parts.length === 0) parts.push(`${remDays}天`);
  return parts.join('');
}

export interface GoodsComputedMetrics {
  isRetired: boolean;
  companionDays: number;
  surchargeTotal: number;
  incomeTotal: number;
  netCostBeforeResale: number; // 购买价 + 附加费 - 收益 (用于目标日均进度)
  displayNetCost: number; // 若开启以折旧价计算，则再扣除出售价
  dailyCost: number;
  dailyCostMode: 'custom' | 'expected_date' | 'auto';
  perUseCost: number | null;
  remainingUses: number | null;
  paybackProgressPct: number | null; // 0..100
  paybackTargetDays: number | null;
  paybackRemainingDays: number | null;
  warrantyDaysLeft: number | null;
}

export function computeGoodsMetrics(
  item: GoodsItem,
  settings: Pick<WorkbenchSettings, 'calculateWithDepreciation'>
): GoodsComputedMetrics {
  const isRetired = Boolean(item.retirementDate);
  const companionDays = daysBetweenInclusive(item.purchaseDate, item.retirementDate || todayISO());
  const surchargeTotal = (item.surcharges || []).reduce((acc, s) => acc + (Number(s.amount) || 0), 0);
  const incomeTotal = (item.incomes || []).reduce((acc, s) => acc + (Number(s.amount) || 0), 0);
  const netCostBeforeResale = item.price + surchargeTotal - incomeTotal;
  const resale = settings.calculateWithDepreciation && item.resalePrice ? Number(item.resalePrice) : 0;
  const displayNetCost = netCostBeforeResale - resale;

  let dailyCost = displayNetCost / companionDays;
  let dailyCostMode: 'custom' | 'expected_date' | 'auto' = 'auto';

  if (item.dailyAvgPrice != null && item.dailyAvgPrice > 0) {
    dailyCost = item.dailyAvgPrice;
    dailyCostMode = 'custom';
  } else if (item.expectedRetirementDate) {
    const plannedDays = daysBetweenInclusive(item.purchaseDate, item.expectedRetirementDate);
    const effectiveDays = Math.max(companionDays, plannedDays);
    dailyCost = displayNetCost / effectiveDays;
    dailyCostMode = 'expected_date';
  }

  let perUseCost: number | null = null;
  let remainingUses: number | null = null;
  if (item.useCount != null && item.useCount >= 0) {
    if (item.useTotal != null && item.useTotal > 0) {
      perUseCost = displayNetCost / item.useTotal;
      remainingUses = Math.max(0, item.useTotal - item.useCount);
    } else {
      perUseCost = item.useCount > 0 ? displayNetCost / item.useCount : displayNetCost;
    }
  }

  // Payback target strictly uses netCostBeforeResale and actual calendar companionDays
  let paybackProgressPct: number | null = null;
  let paybackTargetDays: number | null = null;
  let paybackRemainingDays: number | null = null;
  if (
    item.paybackTargetDaily != null &&
    item.paybackTargetDaily > 0 &&
    netCostBeforeResale > 0
  ) {
    paybackTargetDays = Math.max(1, Math.ceil(netCostBeforeResale / item.paybackTargetDaily));
    paybackProgressPct = Math.min(100, Math.round((companionDays / paybackTargetDays) * 1000) / 10);
    paybackRemainingDays = Math.max(0, paybackTargetDays - companionDays);
  }

  const warrantyDaysLeft = item.warrantyDate ? daysUntilDate(item.warrantyDate) : null;

  return {
    isRetired,
    companionDays,
    surchargeTotal,
    incomeTotal,
    netCostBeforeResale,
    displayNetCost,
    dailyCost,
    dailyCostMode,
    perUseCost,
    remainingUses,
    paybackProgressPct,
    paybackTargetDays,
    paybackRemainingDays,
    warrantyDaysLeft,
  };
}

export function addCycleToDate(
  isoDate: string,
  unit: SubscriptionItem['cycleUnit'],
  count: number
): string {
  const d = parseLocalDate(isoDate);
  const step = Math.max(1, count || 1);
  if (unit === 'day') d.setDate(d.getDate() + step);
  else if (unit === 'week') d.setDate(d.getDate() + step * 7);
  else if (unit === 'month') d.setMonth(d.getMonth() + step);
  else if (unit === 'year') d.setFullYear(d.getFullYear() + step);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function estimateInitialSubscriptionTotal(
  startDate: string,
  trialEndDate: string | null | undefined,
  unit: SubscriptionItem['cycleUnit'],
  cycleCount: number,
  billingAmount: number
): { estimatedTotal: number; nextBillingDate: string | null } {
  if (unit === 'lifetime') {
    return { estimatedTotal: billingAmount, nextBillingDate: null };
  }
  const today = todayISO();
  let cursor = trialEndDate && trialEndDate > startDate ? trialEndDate : startDate;
  let periods = 0;
  let guard = 0;
  while (cursor <= today && guard < 600) {
    periods += 1;
    cursor = addCycleToDate(cursor, unit, cycleCount);
    guard += 1;
  }
  return {
    estimatedTotal: Math.round(periods * billingAmount * 100) / 100,
    nextBillingDate: cursor,
  };
}

export interface SubscriptionComputedMetrics {
  cumulativeSpent: number;
  monthlyEquivalent: number; // 0 for lifetime / paused / cancelled
  annualEquivalent: number; // 0 for lifetime / paused / cancelled
  daysUntilRenewal: number | null;
  trialDaysLeft: number | null;
  upcoming30DaysAmount: number;
}

export function computeSubscriptionMetrics(
  sub: SubscriptionItem,
  payments: SubscriptionPayment[]
): SubscriptionComputedMetrics {
  const subPayments = payments.filter((p) => p.subscriptionId === sub.id && p.paymentStatus === 'paid');
  const paidDelta = subPayments.reduce((acc, p) => {
    return acc + (p.type === 'refund' ? -p.amount : p.amount);
  }, 0);

  const cumulativeSpent = Math.max(0, (Number(sub.initialTotal) || 0) + paidDelta);

  let monthlyEquivalent = 0;
  let annualEquivalent = 0;

  if (sub.cycleUnit !== 'lifetime' && sub.status === 'active') {
    const step = Math.max(1, sub.cycleCount || 1);
    if (sub.cycleUnit === 'day') {
      annualEquivalent = (sub.billingAmount / step) * 365;
    } else if (sub.cycleUnit === 'week') {
      annualEquivalent = (sub.billingAmount / step) * 52.1429;
    } else if (sub.cycleUnit === 'month') {
      annualEquivalent = (sub.billingAmount / step) * 12;
    } else if (sub.cycleUnit === 'year') {
      annualEquivalent = sub.billingAmount / step;
    }
    monthlyEquivalent = annualEquivalent / 12;
  }

  const daysUntilRenewal =
    sub.cycleUnit !== 'lifetime' && sub.status === 'active' && sub.nextBillingDate
      ? daysUntilDate(sub.nextBillingDate)
      : null;

  const trialDaysLeft =
    sub.trialEndDate && daysUntilDate(sub.trialEndDate) >= 0 ? daysUntilDate(sub.trialEndDate) : null;

  let upcoming30DaysAmount = 0;
  if (sub.cycleUnit !== 'lifetime' && sub.status === 'active' && sub.autoRenew && sub.nextBillingDate) {
    let cursor = sub.nextBillingDate;
    let guard = 0;
    while (guard < 40) {
      const diff = daysUntilDate(cursor);
      if (diff > 30) break;
      if (diff >= 0) {
        upcoming30DaysAmount += sub.billingAmount;
      }
      cursor = addCycleToDate(cursor, sub.cycleUnit, sub.cycleCount);
      guard += 1;
    }
  }

  return {
    cumulativeSpent,
    monthlyEquivalent,
    annualEquivalent,
    daysUntilRenewal,
    trialDaysLeft,
    upcoming30DaysAmount,
  };
}

export function cycleLabel(unit: SubscriptionItem['cycleUnit'], count: number): string {
  if (unit === 'lifetime') return '永久买断';
  const unitMap: Record<string, string> = {
    day: '天',
    week: '周',
    month: '月',
    year: '年',
  };
  if (count === 1) return `每${unitMap[unit]}`;
  if (unit === 'month' && count === 3) return '每季度 (3个月)';
  if (unit === 'month' && count === 6) return '每半年 (6个月)';
  return `每 ${count} ${unitMap[unit]}`;
}

export function isRepaymentValueRecord(
  rec: Pick<ValueRecord, 'isAutoSync' | 'type' | 'category'>
): boolean {
  return Boolean(
    rec.isAutoSync ||
      rec.type === 'repay' ||
      (rec.category && rec.category.trim() === REPAYMENT_SYNC_CATEGORY)
  );
}

export function nextMonthlyDueISO(dueDay: number): string {
  const safeDay = Math.min(31, Math.max(1, Math.round(dueDay)));
  const now = parseLocalDate(todayISO());
  const buildDate = (year: number, monthIndex: number) => {
    const lastDay = new Date(year, monthIndex + 1, 0).getDate();
    const d = Math.min(safeDay, lastDay);
    return new Date(year, monthIndex, d);
  };
  let cand = buildDate(now.getFullYear(), now.getMonth());
  if (cand.getTime() < now.getTime()) {
    cand = buildDate(now.getFullYear(), now.getMonth() + 1);
  }
  const y = cand.getFullYear();
  const m = String(cand.getMonth() + 1).padStart(2, '0');
  const d = String(cand.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function daysUntilMonthlyDue(dueDay?: number | null): number | null {
  if (!dueDay || dueDay < 1) return null;
  return daysUntilDate(nextMonthlyDueISO(dueDay));
}

export function estimateLoanInstallment(params: {
  remainingPrincipal: number;
  annualRatePct: number;
  remainingPeriods: number;
  method?: LoanRepaymentMethod;
}): {
  monthlyPayment: number;
  principalPart: number;
  interestPart: number;
  totalRemainingInterest: number;
} {
  const P = Math.max(0, Number(params.remainingPrincipal) || 0);
  const n = Math.max(0, Math.round(Number(params.remainingPeriods) || 0));
  const r = Math.max(0, (Number(params.annualRatePct) || 0) / 100 / 12);
  if (P <= 0 || n <= 0) {
    return { monthlyPayment: 0, principalPart: 0, interestPart: 0, totalRemainingInterest: 0 };
  }
  const round2 = (v: number) => Math.round(v * 100) / 100;

  if (params.method === 'equal_principal') {
    const principalPart = P / n;
    const interestPart = P * r;
    const monthlyPayment = principalPart + interestPart;
    const totalRemainingInterest = ((n + 1) * P * r) / 2;
    return {
      monthlyPayment: round2(monthlyPayment),
      principalPart: round2(principalPart),
      interestPart: round2(interestPart),
      totalRemainingInterest: round2(totalRemainingInterest),
    };
  }

  if (r <= 0) {
    const principalPart = P / n;
    return {
      monthlyPayment: round2(principalPart),
      principalPart: round2(principalPart),
      interestPart: 0,
      totalRemainingInterest: 0,
    };
  }

  const factor = Math.pow(1 + r, n);
  const monthlyPayment = (P * r * factor) / (factor - 1);
  const interestPart = P * r;
  const principalPart = Math.max(0, monthlyPayment - interestPart);
  const totalRemainingInterest = Math.max(0, monthlyPayment * n - P);

  return {
    monthlyPayment: round2(monthlyPayment),
    principalPart: round2(principalPart),
    interestPart: round2(interestPart),
    totalRemainingInterest: round2(totalRemainingInterest),
  };
}

export interface WealthPortfolioSummary {
  investmentCount: number;
  creditCount: number;
  loanCount: number;
  investmentPrincipalBase: number;
  investmentCurrentBase: number;
  investmentPnlBase: number;
  investmentRoiPct: number;
  creditLimitBase: number;
  creditDebtBase: number;
  creditUtilizationPct: number;
  loanOriginalBase: number;
  loanDebtBase: number;
  totalDebtBase: number;
  estimatedMonthlyDebtServiceBase: number;
  physicalGoodsNetBase: number;
  financialNetWorthBase: number;
  totalPersonalNetWorthBase: number;
  debtToAssetRatioPct: number;
}

export function computeWealthPortfolioSummary(
  accounts: WealthAccount[],
  activeGoods: GoodsItem[],
  settings: WorkbenchSettings,
  exchangeRates: Record<CurrencyCode, number>
): WealthPortfolioSummary {
  const base = settings.baseCurrency;
  const liveAccounts = accounts.filter((a) => !a.deleteDate && a.status !== 'archived');

  let investmentCount = 0;
  let creditCount = 0;
  let loanCount = 0;
  let investmentPrincipalBase = 0;
  let investmentCurrentBase = 0;
  let creditLimitBase = 0;
  let creditDebtBase = 0;
  let loanOriginalBase = 0;
  let loanDebtBase = 0;
  let estimatedMonthlyDebtServiceBase = 0;

  liveAccounts.forEach((acc) => {
    const toBase = (val: number) =>
      convertToBaseCurrency(val || 0, acc.currency, acc.exchangeRateToCny, base, exchangeRates);

    if (acc.kind === 'investment') {
      investmentCount += 1;
      investmentPrincipalBase += toBase(acc.principal);
      investmentCurrentBase += toBase(acc.currentValue);
    } else if (acc.kind === 'credit') {
      creditCount += 1;
      creditLimitBase += toBase(acc.creditLimit);
      if (acc.status === 'active') {
        const used = Math.max(0, toBase(acc.usedBalance));
        creditDebtBase += used;
        estimatedMonthlyDebtServiceBase += used;
      }
    } else if (acc.kind === 'loan') {
      loanCount += 1;
      loanOriginalBase += toBase(acc.totalPrincipal);
      if (acc.status === 'active') {
        const rem = Math.max(0, toBase(acc.remainingPrincipal));
        loanDebtBase += rem;
        if (rem > 0) {
          const monthly =
            acc.monthlyPayment > 0
              ? acc.monthlyPayment
              : estimateLoanInstallment({
                  remainingPrincipal: acc.remainingPrincipal,
                  annualRatePct: acc.annualRate,
                  remainingPeriods: Math.max(1, acc.totalPeriods - acc.paidPeriods),
                  method: acc.repaymentMethod,
                }).monthlyPayment;
          estimatedMonthlyDebtServiceBase += toBase(monthly);
        }
      }
    }
  });

  const scopedGoods = activeGoods.filter((g) => settings.includeRetiredInTotal || !g.retirementDate);
  const physicalGoodsNetBase = scopedGoods.reduce((sum, g) => {
    const m = computeGoodsMetrics(g, settings);
    return (
      sum +
      convertToBaseCurrency(m.displayNetCost, g.currency, g.exchangeRateToCny, base, exchangeRates)
    );
  }, 0);

  const investmentPnlBase = investmentCurrentBase - investmentPrincipalBase;
  const investmentRoiPct =
    investmentPrincipalBase > 0 ? (investmentPnlBase / investmentPrincipalBase) * 100 : 0;
  const creditUtilizationPct =
    creditLimitBase > 0 ? (creditDebtBase / creditLimitBase) * 100 : 0;
  const totalDebtBase = creditDebtBase + loanDebtBase;
  const financialNetWorthBase = investmentCurrentBase - totalDebtBase;
  const totalAssets = investmentCurrentBase + Math.max(0, physicalGoodsNetBase);
  const totalPersonalNetWorthBase = investmentCurrentBase + physicalGoodsNetBase - totalDebtBase;
  const debtToAssetRatioPct = totalAssets > 0 ? (totalDebtBase / totalAssets) * 100 : 0;

  return {
    investmentCount,
    creditCount,
    loanCount,
    investmentPrincipalBase,
    investmentCurrentBase,
    investmentPnlBase,
    investmentRoiPct,
    creditLimitBase,
    creditDebtBase,
    creditUtilizationPct,
    loanOriginalBase,
    loanDebtBase,
    totalDebtBase,
    estimatedMonthlyDebtServiceBase,
    physicalGoodsNetBase,
    financialNetWorthBase,
    totalPersonalNetWorthBase,
    debtToAssetRatioPct,
  };
}
