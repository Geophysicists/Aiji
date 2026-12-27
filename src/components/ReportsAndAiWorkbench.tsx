import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Bot,
  CheckSquare,
  Compass,
  Eye,
  MessageSquare,
  PieChart,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  Trophy,
  X,
} from 'lucide-react';
import { useWorkbench } from '../store/WorkbenchContext';
import {
  computeGoodsMetrics,
  computeSubscriptionMetrics,
  convertToBaseCurrency,
  formatMoney,
} from '../utils/calculators';

export type ReportSubTab = 'overview' | 'asset' | 'ledger' | 'ai_chat';

interface Props {
  initialTab?: ReportSubTab;
}

const AI_PERSONA_LABS = [
  { id: 'soul', title: '灵魂画像', desc: '综合资产、订阅与账本数据，绘制你的长期消费人格画像。' },
  { id: 'paradox', title: '决策矛盾体', desc: '分析同类商品购买与冷静池行为，识别矛盾消费模式。' },
  { id: 'risk', title: '风险预警', desc: '审视“否”类开支、持续订阅负担与现金流风险信号。' },
  { id: 'philosophy', title: '设备持有哲学', desc: '分析主力设备购买、服役天数与退役回血的价值取向。' },
  { id: 'migration', title: '技术移民轨迹', desc: '从数码与软件栈记录推测你的工具生态迁移与迭代趋势。' },
  { id: 'space', title: '空间管理特征', desc: '分析物品密度、退役率与购入节奏，推测物理空间负荷。' },
  { id: 'emotion', title: '情感投射对象', desc: '基于高频使用与收藏器物，解读你的精神锚点与生活重心。' },
  { id: 'upgrade', title: '即将触发的升级点', desc: '结合服役年限、质保到期与次卡余量，预测近期更换窗口。' },
  { id: 'gap', title: '潜在生态缺口', desc: '发现工作与生活场景中被忽视的效率或健康投入短板。' },
  { id: 'game', title: '娱乐与心流解码', desc: '结合娱乐订阅、时间切片与心情记录，评估休息质量。' },
  { id: 'forecast', title: '未来消费预测', desc: '综合种草清单、未来30天续费与习惯给出下月预算建议。' },
];

const CHART_COLORS = ['#21201D', '#C84B31', '#2B7A62', '#2463A6', '#C57B1C', '#6D685F', '#0F766E', '#8C5A3C'];

export const ReportsAndAiWorkbench: React.FC<Props> = ({ initialTab = 'overview' }) => {
  const {
    activeGoods,
    goodsCategories,
    goodsUsage,
    activeSubscriptions,
    subscriptionPayments,
    valueRecords,
    seedItems,
    timeSlices,
    moodLogs,
    settings,
    exchangeRates,
    notify,
  } = useWorkbench();

  const [tab, setTab] = useState<ReportSubTab>(initialTab);
  const [selectedLabId, setSelectedLabId] = useState<string>('soul');
  const [ledgerDays, setLedgerDays] = useState<number>(30);

  // AI Chat Data Selection State (8 modules, max 100 items, privacy toggle)
  type AiSourceModule =
    | 'goods'
    | 'subs'
    | 'sub_bills'
    | 'ledger'
    | 'seeds'
    | 'usage'
    | 'time'
    | 'mood';

  const [aiModule, setAiModule] = useState<AiSourceModule>('goods');
  const [aiSearch, setAiSearch] = useState('');
  const [aiOnlySelected, setAiOnlySelected] = useState(false);
  const [includePrivateNotes, setIncludePrivateNotes] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<string[]>(() =>
    activeGoods.slice(0, 6).map((g) => `goods:${g.id}`)
  );
  const [showPayloadPreview, setShowPayloadPreview] = useState(false);
  const [chatQuestion, setChatQuestion] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatMessages, setChatMessages] = useState<Array<{ role: 'user' | 'assistant'; text: string }>>([]);

  const catMap = useMemo(() => {
    const m = new Map<number, string>();
    m.set(0, '未分类');
    goodsCategories.forEach((c) => m.set(c.id, c.title));
    return m;
  }, [goodsCategories]);

  /* ---------------- ASSET REPORT COMPUTATIONS ---------------- */
  const assetStats = useMemo(() => {
    const eligible = activeGoods.filter((g) =>
      settings.includeRetiredInTotal ? true : !g.retirementDate
    );

    const enriched = eligible.map((g) => {
      const m = computeGoodsMetrics(g, settings);
      const netBase = convertToBaseCurrency(
        m.displayNetCost,
        g.currency,
        g.exchangeRateToCny,
        settings.baseCurrency,
        exchangeRates
      );
      const dailyBase = convertToBaseCurrency(
        m.dailyCost,
        g.currency,
        g.exchangeRateToCny,
        settings.baseCurrency,
        exchangeRates
      );
      const perUseBase =
        m.perUseCost != null
          ? convertToBaseCurrency(
              m.perUseCost,
              g.currency,
              g.exchangeRateToCny,
              settings.baseCurrency,
              exchangeRates
            )
          : null;
      return { item: g, m, netBase, dailyBase, perUseBase };
    });

    const totalNet = enriched.reduce((a, b) => a + b.netBase, 0);
    const totalDaily = enriched.reduce((a, b) => a + b.dailyBase, 0);
    const totalResaleRecovered = activeGoods.reduce(
      (a, g) =>
        a +
        (g.resalePrice
          ? convertToBaseCurrency(
              g.resalePrice,
              g.currency,
              g.exchangeRateToCny,
              settings.baseCurrency,
              exchangeRates
            )
          : 0),
      0
    );

    // Category distribution
    const byCat = new Map<string, { title: string; amount: number; count: number }>();
    enriched.forEach((e) => {
      const title = catMap.get(e.item.categoryId) || '未分类';
      const cur = byCat.get(title) || { title, amount: 0, count: 0 };
      cur.amount += Math.max(0, e.netBase);
      cur.count += 1;
      byCat.set(title, cur);
    });
    const categorySlices = Array.from(byCat.values()).sort((a, b) => b.amount - a.amount);

    // 12-month historical net worth curve
    const now = new Date();
    const monthlyTrend: Array<{ label: string; value: number }> = [];
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i + 1, 0);
      const endIso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;
      const label = `${d.getFullYear().toString().slice(-2)}/${String(d.getMonth() + 1).padStart(
        2,
        '0'
      )}`;
      let sum = 0;
      activeGoods.forEach((g) => {
        if (g.purchaseDate <= endIso) {
          if (!settings.includeRetiredInTotal && g.retirementDate && g.retirementDate <= endIso) {
            return;
          }
          const m = computeGoodsMetrics(g, settings);
          sum += convertToBaseCurrency(
            m.displayNetCost,
            g.currency,
            g.exchangeRateToCny,
            settings.baseCurrency,
            exchangeRates
          );
        }
      });
      monthlyTrend.push({ label, value: Math.round(sum) });
    }

    // Tag spend ranking
    const tagTotals = new Map<string, number>();
    enriched.forEach((e) => {
      e.item.tags.forEach((t) => {
        tagTotals.set(t, (tagTotals.get(t) || 0) + e.netBase);
      });
    });
    const topTags = Array.from(tagTotals.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8);

    const byDailyDesc = [...enriched].sort((a, b) => b.dailyBase - a.dailyBase);
    const byPerUseAsc = enriched
      .filter((e) => e.perUseBase != null && (e.item.useCount ?? 0) > 0)
      .sort((a, b) => (a.perUseBase || 0) - (b.perUseBase || 0));
    const expiringWarranty = enriched
      .filter((e) => e.m.warrantyDaysLeft != null && e.m.warrantyDaysLeft <= 180)
      .sort((a, b) => (a.m.warrantyDaysLeft || 0) - (b.m.warrantyDaysLeft || 0));

    return {
      enriched,
      totalNet,
      totalDaily,
      totalResaleRecovered,
      categorySlices,
      monthlyTrend,
      topTags,
      byDailyDesc,
      byPerUseAsc,
      expiringWarranty,
    };
  }, [activeGoods, settings, exchangeRates, catMap]);

  /* ---------------- LEDGER REPORT COMPUTATIONS ---------------- */
  const ledgerStats = useMemo(() => {
    const nowTs = Date.now();
    const windowMs = ledgerDays * 86400000;
    const currentRecs = valueRecords.filter((r) => r.createdAt >= nowTs - windowMs);
    const prevRecs = valueRecords.filter(
      (r) => r.createdAt >= nowTs - windowMs * 2 && r.createdAt < nowTs - windowMs
    );

    const expenses = currentRecs.filter((r) => r.billType === '支出');
    const incomes = currentRecs.filter((r) => r.billType === '收入');
    const prevExpenseTotal = prevRecs
      .filter((r) => r.billType === '支出')
      .reduce((a, b) => a + b.amount, 0);

    const expTotal = expenses.reduce((a, b) => a + b.amount, 0);
    const incTotal = incomes.reduce((a, b) => a + b.amount, 0);

    const guiAmt = expenses.filter((r) => r.type === 'gui').reduce((a, b) => a + b.amount, 0);
    const xuAmt = expenses.filter((r) => r.type === 'xu').reduce((a, b) => a + b.amount, 0);
    const fouAmt = expenses.filter((r) => r.type === 'fou').reduce((a, b) => a + b.amount, 0);

    const coreAmt = incomes.filter((r) => r.type === 'core').reduce((a, b) => a + b.amount, 0);
    const sleepAmt = incomes.filter((r) => r.type === 'sleep').reduce((a, b) => a + b.amount, 0);
    const luckAmt = incomes.filter((r) => r.type === 'luck').reduce((a, b) => a + b.amount, 0);

    const catMapExp = new Map<string, number>();
    expenses.forEach((e) =>
      catMapExp.set(e.category, (catMapExp.get(e.category) || 0) + e.amount)
    );
    const byCategory = Array.from(catMapExp.entries()).sort((a, b) => b[1] - a[1]);
    const topExpenses = [...expenses].sort((a, b) => b.amount - a.amount).slice(0, 5);

    const momPct =
      prevExpenseTotal > 0
        ? Math.round(((expTotal - prevExpenseTotal) / prevExpenseTotal) * 100)
        : null;

    return {
      expTotal,
      incTotal,
      dailyAvgExp: expTotal / Math.max(1, ledgerDays),
      guiAmt,
      xuAmt,
      fouAmt,
      fouPct: expTotal > 0 ? Math.round((fouAmt / expTotal) * 100) : 0,
      guiPct: expTotal > 0 ? Math.round((guiAmt / expTotal) * 100) : 0,
      coreAmt,
      sleepAmt,
      luckAmt,
      luckPct: incTotal > 0 ? Math.round((luckAmt / incTotal) * 100) : 0,
      byCategory,
      topExpenses,
      momPct,
    };
  }, [valueRecords, ledgerDays]);

  /* ---------------- 11 AI PERSONA LAB DIAGNOSTICS ---------------- */
  const labReportText = useMemo(() => {
    const topGood = assetStats.byDailyDesc[0];
    const bestEfficiency = assetStats.byPerUseAsc[0];
    const savedMoney = seedItems
      .filter((s) => s.status === 'rejected')
      .reduce((a, b) => a + (b.price || 0), 0);
    const activeSubCount = activeSubscriptions.filter(
      (s) => s.status === 'active' && s.cycleUnit !== 'lifetime'
    ).length;
    const lifetimeCount = activeSubscriptions.filter((s) => s.cycleUnit === 'lifetime').length;

    switch (selectedLabId) {
      case 'soul':
        return `【长期主义生产力筑巢者】你目前管理着 ${activeGoods.length} 件物品（账面净值 ${formatMoney(
          assetStats.totalNet,
          settings.baseCurrency
        )}）与 ${activeSubscriptions.length} 项数字工具。你的核心预算高度聚焦在高频生产力与生活品质器物上，且通过购物冷静池累计拦截了 ¥${savedMoney} 的冲动支出，“物尽其用”指数表现优异。`;
      case 'paradox':
        return `一方面你在小额日常支出中保持克制（近期“归”类价值投资占比 ${ledgerStats.guiPct}%），另一方面在面对深夜限时折扣或桌面外设升级时容易触发上头信号。建议对单价 > ¥1000 的数码外设统一执行 72 小时冷静池制度。`;
      case 'risk':
        return ledgerStats.fouPct > 20
          ? `预警：近期“否（冲动浪费）”类支出占比达 ${ledgerStats.fouPct}%，建议下次付款前多问一句“这真的是我需要的吗？”。同时当前有 ${activeSubCount} 项活跃周期订阅，建议每季度核查一次自动续费开关。`
          : `稳健：近期“否”类浪费支出仅占 ${ledgerStats.fouPct}%，现金流结余健康；${activeSubCount} 项周期订阅与 ${lifetimeCount} 项永久买断软件搭配合理，未见明显隐形扣费黑洞。`;
      case 'philosophy':
        return `你倾向于“买少、买好、用久 + 二手回血”的闭环持有策略。目前已通过退役转售回收 ${formatMoney(
          assetStats.totalResaleRecovered,
          settings.baseCurrency
        )}${
          bestEfficiency
            ? `，其中「${bestEfficiency.item.name}」已被高频使用 ${bestEfficiency.item.useCount} 次，单次成本摊薄至 ${formatMoney(
                bestEfficiency.perUseBase || 0,
                settings.baseCurrency
              )}。`
            : '。'
        }`;
      case 'migration':
        return `从你的硬件与订阅栈（含 ${activeSubscriptions
          .slice(0, 3)
          .map((s) => s.name)
          .join('、')}）可以看出明显向「云端协同 + AI 辅助创作 + 轻量化移动办公」演进的技术迁移轨迹，永久买断与核心 AI 订阅并重。`;
      case 'space':
        return `在役物品 ${
          activeGoods.filter((g) => !g.retirementDate).length
        } 件，退役归档 ${
          activeGoods.filter((g) => Boolean(g.retirementDate)).length
        } 件。空间代谢率良性，建议对超过 90 天未增加使用次数的物件贴上「待断舍离」标签。`;
      case 'emotion':
        return `收藏夹中占比最高的是「${
          assetStats.categorySlices[0]?.title || '核心器物'
        }」。器物对你的意义不仅是工具，更是秩序感与专注心流的触发器。`;
      case 'upgrade':
        return assetStats.expiringWarranty.length > 0
          ? `近期需留意：${assetStats.expiringWarranty
              .map((e) => `「${e.item.name}」（距到期/过保 ${e.m.warrantyDaysLeft} 天）`)
              .join('、')}，建议提前检查设备状态或使用完剩余次卡额度。`
          : `当前所有在役设备质保充裕，未来 60 天内无迫切硬件升级窗口，可安心享受现有装备。`;
      case 'gap':
        return `生产力硬件配置已非常完备，可适当关注人体工学、睡眠恢复与定期体检等“身心基础设施”类的「归」属性投入。`;
      case 'game':
        return `时间切片记录中，滋养成长的“归”类时段与休息恢复相辅相成。减少睡前无意识刷短视频的“否”类碎片时间，能显著提升次日心流质量。`;
      default:
        return `结合当前冷静池待定心愿与未来 30 天订阅账期${
          topGood
            ? `，目前日均摊销最高的是「${topGood.item.name}」（${formatMoney(
                topGood.dailyBase,
                settings.baseCurrency
              )}/天）`
            : ''
        }，建议本月优先消化已有装备与次卡，暂缓同品类重复购置。`;
    }
  }, [selectedLabId, assetStats, ledgerStats, activeGoods, activeSubscriptions, seedItems, settings]);

  /* ---------------- AI DATA SELECTION & CONVERSATIONAL REVIEW ---------------- */
  const selectableRows = useMemo(() => {
    const rows: Array<{
      key: string;
      module: AiSourceModule;
      title: string;
      subtitle: string;
      dateStr: string;
      payload: Record<string, unknown>;
    }> = [];

    activeGoods.forEach((g) => {
      const m = computeGoodsMetrics(g, settings);
      rows.push({
        key: `goods:${g.id}`,
        module: 'goods',
        title: g.name,
        subtitle: `${formatMoney(m.displayNetCost, g.currency)} · 日均 ${formatMoney(
          m.dailyCost,
          g.currency
        )} · 陪伴${m.companionDays}天`,
        dateStr: g.purchaseDate,
        payload: {
          type: '物品资产',
          name: g.name,
          category: catMap.get(g.categoryId) || '未分类',
          purchasePrice: g.price,
          netCost: m.displayNetCost,
          currency: g.currency,
          purchaseDate: g.purchaseDate,
          companionDays: m.companionDays,
          dailyCost: Number(m.dailyCost.toFixed(2)),
          useCount: g.useCount,
          status: g.retirementDate ? '已退役' : '在役',
          ...(includePrivateNotes && g.remarks ? { remarks: g.remarks } : {}),
        },
      });
    });

    activeSubscriptions.forEach((s) => {
      const m = computeSubscriptionMetrics(s, subscriptionPayments);
      rows.push({
        key: `subs:${s.id}`,
        module: 'subs',
        title: s.name,
        subtitle: `${formatMoney(s.billingAmount, s.currency)} · 累计 ${formatMoney(
          m.cumulativeSpent,
          s.currency
        )} (${s.status})`,
        dateStr: s.startDate,
        payload: {
          type: '订阅服务',
          name: s.name,
          category: s.category,
          cycleUnit: s.cycleUnit,
          billingAmount: s.billingAmount,
          cumulativeSpent: m.cumulativeSpent,
          currency: s.currency,
          status: s.status,
          nextBillingDate: s.nextBillingDate,
          ...(includePrivateNotes && s.remarks ? { remarks: s.remarks } : {}),
        },
      });
    });

    subscriptionPayments.forEach((p) => {
      const sub = activeSubscriptions.find((s) => s.id === p.subscriptionId);
      if (!sub) return;
      rows.push({
        key: `sub_bills:${p.id}`,
        module: 'sub_bills',
        title: `${sub.name} (${p.type === 'refund' ? '退款' : '账单'})`,
        subtitle: `${formatMoney(p.amount, p.currency)} · ${p.paymentStatus}`,
        dateStr: p.billingDate,
        payload: {
          type: '订阅账单',
          subscription: sub.name,
          billingDate: p.billingDate,
          amount: p.amount,
          currency: p.currency,
          billType: p.type,
          paymentStatus: p.paymentStatus,
        },
      });
    });

    valueRecords.forEach((v) => {
      rows.push({
        key: `ledger:${v.id}`,
        module: 'ledger',
        title: `[${v.billType}] ${v.category}`,
        subtitle: `¥${v.amount} · 定性:${v.type}`,
        dateStr: new Date(v.createdAt).toISOString().slice(0, 10),
        payload: {
          type: '价值账本',
          billType: v.billType,
          category: v.category,
          amount: v.amount,
          philosophy: v.type,
          date: new Date(v.createdAt).toISOString().slice(0, 10),
          ...(includePrivateNotes && v.note ? { note: v.note } : {}),
        },
      });
    });

    seedItems.forEach((s) => {
      rows.push({
        key: `seeds:${s.id}`,
        module: 'seeds',
        title: s.title,
        subtitle: `¥${s.price} · 状态:${s.status}`,
        dateStr: new Date(s.createdAt).toISOString().slice(0, 10),
        payload: {
          type: '种草与冷静池',
          title: s.title,
          intentionPrice: s.price,
          status: s.status,
          triggerReason: s.triggerReason,
          reasonTags: s.reasonTags,
        },
      });
    });

    goodsUsage
      .filter((u) => !u.undoneAt && !u.archived)
      .forEach((u) => {
        const g = activeGoods.find((x) => x.id === u.goodsId);
        if (!g) return;
        rows.push({
          key: `usage:${u.id}`,
          module: 'usage',
          title: `${g.name} (${u.delta > 0 ? '+' : ''}${u.delta}次)`,
          subtitle: u.note || '有效使用记录',
          dateStr: new Date(u.occurredAt).toISOString().slice(0, 10),
          payload: {
            type: '物品使用记录',
            goodsName: g.name,
            delta: u.delta,
            date: new Date(u.occurredAt).toISOString().slice(0, 10),
          },
        });
      });

    timeSlices.forEach((t) => {
      rows.push({
        key: `time:${t.id}`,
        module: 'time',
        title: `${t.tags.join('/')} (${t.durationMinutes}分钟)`,
        subtitle: `定性:${t.categoryType}`,
        dateStr: new Date(t.createdAt).toISOString().slice(0, 10),
        payload: {
          type: '时间切片',
          durationMinutes: t.durationMinutes,
          philosophy: t.categoryType,
          tags: t.tags,
          ...(includePrivateNotes && t.note ? { note: t.note } : {}),
        },
      });
    });

    // Shredded moods are strictly excluded from AI selection per privacy specification
    moodLogs
      .filter((m) => !m.isShredded)
      .forEach((m) => {
        rows.push({
          key: `mood:${m.id}`,
          module: 'mood',
          title: `${m.emoji} 心情记录`,
          subtitle: includePrivateNotes ? m.content.slice(0, 32) : '默认仅发送心情符号与日期',
          dateStr: new Date(m.createdAt).toISOString().slice(0, 10),
          payload: {
            type: '心情记录',
            emoji: m.emoji,
            date: new Date(m.createdAt).toISOString().slice(0, 10),
            ...(includePrivateNotes ? { content: m.content } : {}),
          },
        });
      });

    return rows;
  }, [
    activeGoods,
    activeSubscriptions,
    subscriptionPayments,
    valueRecords,
    seedItems,
    goodsUsage,
    timeSlices,
    moodLogs,
    includePrivateNotes,
    settings,
    catMap,
  ]);

  const visibleAiRows = useMemo(() => {
    const q = aiSearch.trim().toLowerCase();
    return selectableRows.filter((r) => {
      if (aiOnlySelected) return selectedKeys.includes(r.key);
      if (r.module !== aiModule) return false;
      if (q && !`${r.title} ${r.subtitle}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [selectableRows, aiModule, aiSearch, aiOnlySelected, selectedKeys]);

  const selectedPayloads = useMemo(
    () => selectableRows.filter((r) => selectedKeys.includes(r.key)).map((r) => r.payload),
    [selectableRows, selectedKeys]
  );

  const toggleAiRow = (key: string) => {
    if (selectedKeys.includes(key)) {
      setSelectedKeys(selectedKeys.filter((k) => k !== key));
    } else {
      if (selectedKeys.length >= 100) {
        notify('每次最多选择 100 条记录，请缩小范围', 'error');
        return;
      }
      setSelectedKeys([...selectedKeys, key]);
    }
  };

  const generateLocalAiReview = (question: string, data: Record<string, unknown>[]): string => {
    const goodsSel = data.filter((d) => d.type === '物品资产');
    const subsSel = data.filter((d) => d.type === '订阅服务');
    const ledgerSel = data.filter((d) => d.type === '价值账本');
    const seedSel = data.filter((d) => d.type === '种草与冷静池');
    const timeSel = data.filter((d) => d.type === '时间切片');

    const lines: string[] = [];
    lines.push(
      `已针对你勾选的 **${data.length} 条记录** 完成交叉复盘（遵循不同币种与跨模块不盲目混加原则）：`
    );

    if (goodsSel.length > 0) {
      const sortedByDaily = [...goodsSel].sort(
        (a, b) => Number(b.dailyCost || 0) - Number(a.dailyCost || 0)
      );
      const cheapestDaily = sortedByDaily[sortedByDaily.length - 1];
      const highestDaily = sortedByDaily[0];
      lines.push(
        `1. **物品持有与摊销效率**：所选 ${goodsSel.length} 件物品中，目前摊销性价比最高的是「${cheapestDaily.name}」（日均 ${cheapestDaily.dailyCost} ${cheapestDaily.currency}，已陪伴 ${cheapestDaily.companionDays} 天）；当前日均成本最高的是「${highestDaily.name}」（日均 ${highestDaily.dailyCost} ${highestDaily.currency}），建议保持高频使用让时间继续摊薄持有成本。`
      );
    }

    if (subsSel.length > 0) {
      const trialOrActive = subsSel.filter((s) => s.status === 'active');
      lines.push(
        `2. **数字订阅审视**：所选 ${subsSel.length} 项订阅中，有 ${trialOrActive.length} 项处于活跃状态。建议重点核查近两周使用频次低于 2 次的服务（尤其是即将到期的试用订阅），在续费日前决定是否保留。`
      );
    }

    if (ledgerSel.length > 0) {
      const fouItems = ledgerSel.filter((l) => l.philosophy === 'fou');
      const guiItems = ledgerSel.filter((l) => l.philosophy === 'gui');
      lines.push(
        `3. **价值账本结构**：勾选账目中包含 ${guiItems.length} 笔「归（长期投资）」与 ${fouItems.length} 笔「否（冲动消耗）」。建议对单笔 > ¥100 的非刚需开支先投入购物冷静池缓冲 24 小时。`
      );
    }

    if (seedSel.length > 0 || timeSel.length > 0) {
      lines.push(
        `4. **欲望与时间分配**：${
          seedSel.length > 0 ? `心愿/冷静池共勾选 ${seedSel.length} 项；` : ''
        }${
          timeSel.length > 0 ? `时间切片共勾选 ${timeSel.length} 段。` : ''
        }把省下的冲动预算与碎片时间投入到核心技能与健康上，复利效应最显著。`
      );
    }

    if (question.trim()) {
      lines.push(
        `\n**针对你的问题「${question.trim()}」的行动建议**：本周只需做一件小事——挑出 1 件闲置超过 60 天的物品挂二手回血或开启打卡，并核对 1 项最近即将续费的订阅账单。*(仅基于所选记录，建议供参考)*`
      );
    }

    return lines.join('\n\n');
  };

  const handleRunAiAnalysis = async (customPrompt?: string) => {
    if (selectedPayloads.length === 0) {
      notify('请先至少勾选 1 条要分析的记录', 'error');
      return;
    }
    const q = (customPrompt ?? chatQuestion).trim() || '请基于所选记录给出 3 条具体的复盘建议。';
    setChatMessages((prev) => [...prev, { role: 'user', text: q }]);
    setChatQuestion('');
    setChatLoading(true);

    try {
      if (settings.aiApiEndpoint && settings.aiApiKey) {
        const systemPrompt =
          '你是 Ai 记 (Aiji) 的个人资产与生活价值复盘顾问。不同币种不可直接相加；物品、订阅与价值账本可能重复记录同一笔花费，不可跨模块直接相加。请基于用户勾选的 JSON 数据给出温和、有数据依据的中文复盘建议。';
        const resp = await fetch(settings.aiApiEndpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${settings.aiApiKey}`,
          },
          body: JSON.stringify({
            model: settings.aiModelName || 'gpt-4o-mini',
            messages: [
              { role: 'system', content: systemPrompt },
              {
                role: 'user',
                content: `【用户选择的数据 JSON】\n${JSON.stringify(
                  selectedPayloads
                )}\n\n【用户问题】\n${q}`,
              },
            ],
          }),
        });
        const json = await resp.json();
        const reply =
          json?.choices?.[0]?.message?.content || generateLocalAiReview(q, selectedPayloads);
        setChatMessages((prev) => [...prev, { role: 'assistant', text: reply }]);
      } else {
        await new Promise((r) => setTimeout(r, 380));
        const reply = generateLocalAiReview(q, selectedPayloads);
        setChatMessages((prev) => [...prev, { role: 'assistant', text: reply }]);
      }
    } catch {
      const fallback = generateLocalAiReview(q, selectedPayloads);
      setChatMessages((prev) => [...prev, { role: 'assistant', text: fallback }]);
    } finally {
      setChatLoading(false);
    }
  };

  /* ---------------- SVG CHARTS ---------------- */
  const renderTrendChart = () => {
    const pts = assetStats.monthlyTrend;
    const maxVal = Math.max(100, ...pts.map((p) => p.value));
    const w = 680;
    const h = 200;
    const padL = 54;
    const padR = 18;
    const padT = 18;
    const padB = 30;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    const coords = pts.map((p, idx) => {
      const x = padL + (idx / Math.max(1, pts.length - 1)) * plotW;
      const y = padT + plotH - (p.value / maxVal) * plotH;
      return { x, y, ...p };
    });
    const poly = coords.map((c) => `${c.x},${c.y}`).join(' ');
    const area = `${coords[0].x},${padT + plotH} ${poly} ${
      coords[coords.length - 1].x
    },${padT + plotH}`;

    return (
      <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 'auto' }}>
        {[0, 0.5, 1].map((ratio, i) => {
          const y = padT + plotH * (1 - ratio);
          return (
            <g key={i}>
              <line
                x1={padL}
                y1={y}
                x2={w - padR}
                y2={y}
                stroke="var(--border-subtle)"
                strokeDasharray="3 3"
              />
              <text
                x={padL - 8}
                y={y + 4}
                textAnchor="end"
                fontSize="10"
                fill="var(--text-muted)"
              >
                {Math.round(maxVal * ratio)}
              </text>
            </g>
          );
        })}
        <polygon points={area} fill="var(--accent-soft)" />
        <polyline
          fill="none"
          stroke="var(--accent-primary)"
          strokeWidth="2.4"
          points={poly}
        />
        {coords.map((c, idx) => (
          <g key={idx}>
            <circle cx={c.x} cy={c.y} r="3.5" fill="var(--accent-primary)" />
            <text
              x={c.x}
              y={h - 8}
              textAnchor="middle"
              fontSize="10"
              fill="var(--text-muted)"
            >
              {c.label}
            </text>
          </g>
        ))}
      </svg>
    );
  };

  const renderCategoryDonut = () => {
    const slices = assetStats.categorySlices;
    const total = Math.max(
      1,
      slices.reduce((a, b) => a + b.amount, 0)
    );
    let cumulative = 0;
    const r = 62;
    const circ = 2 * Math.PI * r;

    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 22, flexWrap: 'wrap' }}>
        <svg width="164" height="164" viewBox="0 0 164 164">
          {slices.map((s, idx) => {
            const frac = s.amount / total;
            const dash = frac * circ;
            const offset = -cumulative * circ;
            cumulative += frac;
            return (
              <circle
                key={s.title}
                cx="82"
                cy="82"
                r={r}
                fill="transparent"
                stroke={CHART_COLORS[idx % CHART_COLORS.length]}
                strokeWidth="22"
                strokeDasharray={`${dash} ${circ - dash}`}
                strokeDashoffset={offset}
                transform="rotate(-90 82 82)"
              />
            );
          })}
          <text
            x="82"
            y="79"
            textAnchor="middle"
            fontSize="11"
            fill="var(--text-muted)"
          >
            分类占比
          </text>
          <text
            x="82"
            y="97"
            textAnchor="middle"
            fontSize="13"
            fontWeight="700"
            fill="var(--text-primary)"
          >
            {slices.length} 类
          </text>
        </svg>

        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6, minWidth: 200 }}>
          {slices.map((s, idx) => {
            const pct = Math.round((s.amount / total) * 100);
            return (
              <div
                key={s.title}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 13,
                  alignItems: 'center',
                }}
                className="tabular"
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: 3,
                      background: CHART_COLORS[idx % CHART_COLORS.length],
                    }}
                  />
                  {s.title} ({s.count}件)
                </span>
                <span>
                  {formatMoney(s.amount, settings.baseCurrency)} ({pct}%)
                </span>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="filter-toolbar" style={{ marginBottom: 0 }}>
        <div className="segmented-bar">
          <button
            type="button"
            className={`segmented-tab ${tab === 'overview' ? 'active' : ''}`}
            onClick={() => setTab('overview')}
          >
            <Compass size={14} /> 概览 & AI 灵魂画像
          </button>
          <button
            type="button"
            className={`segmented-tab ${tab === 'asset' ? 'active' : ''}`}
            onClick={() => setTab('asset')}
          >
            <PieChart size={14} /> 资产报表
          </button>
          <button
            type="button"
            className={`segmented-tab ${tab === 'ledger' ? 'active' : ''}`}
            onClick={() => setTab('ledger')}
          >
            <BarChart3 size={14} /> 账本报表
          </button>
          <button
            type="button"
            className={`segmented-tab ${tab === 'ai_chat' ? 'active' : ''}`}
            onClick={() => setTab('ai_chat')}
          >
            <Bot size={14} /> 与 AI 对话复盘
          </button>
        </div>

        <button
          type="button"
          className="btn btn-sm btn-primary"
          onClick={() => setTab('ai_chat')}
        >
          <MessageSquare size={14} /> 开启自选数据 AI 深度复盘
        </button>
      </div>

      {/* TAB 1: OVERVIEW & 11 AI PERSONA LABS */}
      {tab === 'overview' && (
        <>
          <div className="summary-strip" style={{ marginBottom: 0 }}>
            <div className="stat-card">
              <span className="stat-label">物品账面净资产 ({settings.baseCurrency})</span>
              <span className="stat-value tabular">
                {formatMoney(assetStats.totalNet, settings.baseCurrency)}
              </span>
              <span className="stat-sub tabular">
                日均持有 {formatMoney(assetStats.totalDaily, settings.baseCurrency)}/天 · 二手回收{' '}
                {formatMoney(assetStats.totalResaleRecovered, settings.baseCurrency)}
              </span>
            </div>
            <div className="stat-card">
              <span className="stat-label">近30天账本“归”类价值投资率</span>
              <span className="stat-value tabular" style={{ color: 'var(--color-gui)' }}>
                {ledgerStats.guiPct}%
              </span>
              <span className="stat-sub tabular">
                近30天支出 {formatMoney(ledgerStats.expTotal, 'CNY')} · “否”占 {ledgerStats.fouPct}%
              </span>
            </div>
            <div className="stat-card">
              <span className="stat-label">每周复盘三问</span>
              <span style={{ fontSize: 13, fontWeight: 600, lineHeight: 1.5 }}>
                哪些器物每天在用？哪些订阅已不再需要？哪些时间和支出带来了真实成长？
              </span>
            </div>
          </div>

          <div className="surface-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 16 }}>
                  <Sparkles size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                  11 项 AI 消费灵魂画像实验室
                </h3>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                  点击任意维度卡片，基于当前工作台实时数据生成深度诊断切片
                </div>
              </div>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(195px, 1fr))',
                gap: 10,
                marginBottom: 16,
              }}
            >
              {AI_PERSONA_LABS.map((lab) => (
                <button
                  key={lab.id}
                  type="button"
                  onClick={() => setSelectedLabId(lab.id)}
                  style={{
                    padding: '12px 14px',
                    borderRadius: 12,
                    border:
                      selectedLabId === lab.id
                        ? '2px solid var(--accent-primary)'
                        : '1px solid var(--border-subtle)',
                    background:
                      selectedLabId === lab.id ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                    textAlign: 'left',
                  }}
                >
                  <div style={{ fontWeight: 650, fontSize: 13.5, marginBottom: 4 }}>
                    {lab.title}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                    {lab.desc}
                  </div>
                </button>
              ))}
            </div>

            <div
              style={{
                padding: '16px 20px',
                borderRadius: 14,
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border-strong)',
              }}
            >
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 6 }}>
                实时诊断报告 · {AI_PERSONA_LABS.find((l) => l.id === selectedLabId)?.title}
              </div>
              <div style={{ fontSize: 14.5, lineHeight: 1.7 }}>{labReportText}</div>
            </div>
          </div>
        </>
      )}

      {/* TAB 2: ASSET REPORT */}
      {tab === 'asset' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1.25fr 1fr', gap: 18 }}>
            <div className="surface-card">
              <h3 style={{ margin: '0 0 12px', fontSize: 15.5 }}>
                <TrendingUp size={15} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                净值走势 · 近 12 个月 ({settings.baseCurrency})
              </h3>
              {renderTrendChart()}
            </div>

            <div className="surface-card">
              <h3 style={{ margin: '0 0 12px', fontSize: 15.5 }}>分类资产分布</h3>
              {renderCategoryDonut()}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18 }}>
            <div className="surface-card">
              <h3 style={{ margin: '0 0 12px', fontSize: 15.5 }}>日均价排行（摊销成本从高到低）</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {assetStats.byDailyDesc.slice(0, 7).map((e, idx) => (
                  <div
                    key={e.item.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      padding: '8px 10px',
                      borderRadius: 8,
                      background: 'var(--bg-subtle)',
                    }}
                    className="tabular"
                  >
                    <span>
                      <strong>#{idx + 1}</strong> {e.item.name}{' '}
                      <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        (陪伴 {e.m.companionDays} 天)
                      </span>
                    </span>
                    <strong>{formatMoney(e.dailyBase, settings.baseCurrency)} / 天</strong>
                  </div>
                ))}
              </div>
            </div>

            <div className="surface-card">
              <h3 style={{ margin: '0 0 12px', fontSize: 15.5 }}>
                <Trophy size={15} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                使用效率排行（单次成本最超值 Top）
              </h3>
              {assetStats.byPerUseAsc.length === 0 ? (
                <p style={{ color: 'var(--text-muted)' }}>开启物品「记录使用次数」后将在此展示次均效率排行</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {assetStats.byPerUseAsc.map((e, idx) => (
                    <div
                      key={e.item.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        padding: '8px 10px',
                        borderRadius: 8,
                        background: 'var(--bg-subtle)',
                      }}
                      className="tabular"
                    >
                      <span>
                        <strong>#{idx + 1}</strong> {e.item.name} ({e.item.useCount}次)
                      </span>
                      <strong style={{ color: 'var(--color-gui)' }}>
                        {formatMoney(e.perUseBase || 0, settings.baseCurrency)} / 次
                      </strong>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18 }}>
            <div className="surface-card">
              <h3 style={{ margin: '0 0 12px', fontSize: 15.5 }}>热门标签投入排行</h3>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {assetStats.topTags.map(([tag, amt]) => (
                  <span key={tag} className="pill-chip tabular" style={{ padding: '6px 12px' }}>
                    #{tag} · <strong>{formatMoney(amt, settings.baseCurrency)}</strong>
                  </span>
                ))}
              </div>
            </div>

            <div className="surface-card">
              <h3 style={{ margin: '0 0 12px', fontSize: 15.5 }}>
                <ShieldAlert size={15} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                保修 / 有效期即将到期预警
              </h3>
              {assetStats.expiringWarranty.length === 0 ? (
                <p style={{ color: 'var(--text-muted)', margin: 0 }}>近 180 天内无即将过保物品</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {assetStats.expiringWarranty.map((e) => (
                    <div
                      key={e.item.id}
                      style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}
                      className="tabular"
                    >
                      <span>{e.item.name} ({e.item.warrantyDate})</span>
                      <span
                        className={`badge ${
                          (e.m.warrantyDaysLeft || 0) < 0 ? 'badge-fou' : 'badge-luck'
                        }`}
                      >
                        {(e.m.warrantyDaysLeft || 0) < 0
                          ? `已过保 ${Math.abs(e.m.warrantyDaysLeft || 0)} 天`
                          : `剩 ${e.m.warrantyDaysLeft} 天`}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: LEDGER REPORT */}
      {tab === 'ledger' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div className="segmented-bar">
              {[
                [30, '近 30 天'],
                [90, '近 3 个月'],
                [180, '近 6 个月'],
                [365, '近 1 年'],
              ].map(([d, label]) => (
                <button
                  key={d}
                  type="button"
                  className={`segmented-tab ${ledgerDays === d ? 'active' : ''}`}
                  onClick={() => setLedgerDays(Number(d))}
                >
                  {label}
                </button>
              ))}
            </div>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              注意：资产净值、累计订阅与价值账本属于不同观察视角，请勿将三者直接相加
            </span>
          </div>

          <div className="summary-strip" style={{ marginBottom: 0 }}>
            <div className="stat-card">
              <span className="stat-label">
                <span>期间总支出</span>
                {ledgerStats.momPct != null && (
                  <span className="badge badge-xu">
                    环比 {ledgerStats.momPct > 0 ? `+${ledgerStats.momPct}%` : `${ledgerStats.momPct}%`}
                  </span>
                )}
              </span>
              <span className="stat-value tabular">{formatMoney(ledgerStats.expTotal, 'CNY')}</span>
              <span className="stat-sub tabular">
                日均支出 {formatMoney(ledgerStats.dailyAvgExp, 'CNY')}
              </span>
            </div>
            <div className="stat-card">
              <span className="stat-label">期间总收入</span>
              <span className="stat-value tabular" style={{ color: 'var(--color-gui)' }}>
                {formatMoney(ledgerStats.incTotal, 'CNY')}
              </span>
              <span className="stat-sub tabular">
                期间结余 {formatMoney(ledgerStats.incTotal - ledgerStats.expTotal, 'CNY')}
              </span>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18 }}>
            <div className="surface-card">
              <h3 style={{ margin: '0 0 10px', fontSize: 15.5 }}>
                消费价值健康度（归 / 需 / 否 分布）
              </h3>
              <div
                style={{
                  height: 14,
                  borderRadius: 99,
                  overflow: 'hidden',
                  display: 'flex',
                  background: 'var(--bg-subtle)',
                  marginBottom: 12,
                }}
              >
                <div
                  style={{
                    width: `${(ledgerStats.guiAmt / Math.max(1, ledgerStats.expTotal)) * 100}%`,
                    background: 'var(--color-gui)',
                  }}
                />
                <div
                  style={{
                    width: `${(ledgerStats.xuAmt / Math.max(1, ledgerStats.expTotal)) * 100}%`,
                    background: 'var(--color-xu)',
                  }}
                />
                <div
                  style={{
                    width: `${(ledgerStats.fouAmt / Math.max(1, ledgerStats.expTotal)) * 100}%`,
                    background: 'var(--color-fou)',
                  }}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }} className="tabular">
                <span className="badge badge-gui">归 {formatMoney(ledgerStats.guiAmt, 'CNY')}</span>
                <span className="badge badge-xu">需 {formatMoney(ledgerStats.xuAmt, 'CNY')}</span>
                <span className="badge badge-fou">否 {formatMoney(ledgerStats.fouAmt, 'CNY')}</span>
              </div>
              <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 12, marginBottom: 0 }}>
                {ledgerStats.fouPct > 20
                  ? `“否”类支出占比偏高 (${ledgerStats.fouPct}%)。建议下次消费前，多问自己一句：“这真的是我需要的吗？”`
                  : `消费控制得很棒（“归”占 ${ledgerStats.guiPct}%，“否”仅 ${ledgerStats.fouPct}%），理性消费让生活更自由 ✨`}
              </p>
            </div>

            <div className="surface-card">
              <h3 style={{ margin: '0 0 10px', fontSize: 15.5 }}>
                收入结构稳健度（核 / 睡 / 幸 分布）
              </h3>
              <div
                style={{
                  height: 14,
                  borderRadius: 99,
                  overflow: 'hidden',
                  display: 'flex',
                  background: 'var(--bg-subtle)',
                  marginBottom: 12,
                }}
              >
                <div
                  style={{
                    width: `${(ledgerStats.coreAmt / Math.max(1, ledgerStats.incTotal)) * 100}%`,
                    background: 'var(--color-core)',
                  }}
                />
                <div
                  style={{
                    width: `${(ledgerStats.sleepAmt / Math.max(1, ledgerStats.incTotal)) * 100}%`,
                    background: 'var(--color-sleep)',
                  }}
                />
                <div
                  style={{
                    width: `${(ledgerStats.luckAmt / Math.max(1, ledgerStats.incTotal)) * 100}%`,
                    background: 'var(--color-luck)',
                  }}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }} className="tabular">
                <span className="badge badge-core">核 {formatMoney(ledgerStats.coreAmt, 'CNY')}</span>
                <span className="badge badge-sleep">睡 {formatMoney(ledgerStats.sleepAmt, 'CNY')}</span>
                <span className="badge badge-luck">幸 {formatMoney(ledgerStats.luckAmt, 'CNY')}</span>
              </div>
              <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 12, marginBottom: 0 }}>
                {ledgerStats.luckPct > 35
                  ? `“幸”类偶然收入占比偏高 (${ledgerStats.luckPct}%)，可留意结构是否过于依赖运气。`
                  : `收入结构不错，核与睡占主导更稳健 ✨ 目标：守住「核」，养大「睡」，不赌「幸」。`}
              </p>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18 }}>
            <div className="surface-card">
              <h3 style={{ margin: '0 0 10px', fontSize: 15.5 }}>支出分类统计</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {ledgerStats.byCategory.map(([cat, amt]) => (
                  <div
                    key={cat}
                    style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5 }}
                    className="tabular"
                  >
                    <span>{cat}</span>
                    <strong>{formatMoney(amt, 'CNY')}</strong>
                  </div>
                ))}
              </div>
            </div>

            <div className="surface-card">
              <h3 style={{ margin: '0 0 10px', fontSize: 15.5 }}>大额支出 Top 5</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {ledgerStats.topExpenses.map((e, idx) => (
                  <div
                    key={e.id}
                    style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5 }}
                    className="tabular"
                  >
                    <span>
                      #{idx + 1} {e.category} {e.note ? `· ${e.note.slice(0, 18)}` : ''}
                    </span>
                    <strong>{formatMoney(e.amount, 'CNY')}</strong>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: AI CONVERSATIONAL DATA REVIEW (8 Data Modules + Privacy Preview) */}
      {tab === 'ai_chat' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(340px, 1fr) 1.15fr', gap: 18 }}>
          {/* Left: 8-Source Data Selector */}
          <div className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 15.5 }}>由你决定 AI 可以看到什么</h3>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  已选 {selectedKeys.length} / 最多 100 条 · 切换模块不会丢失已选记录
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setShowPayloadPreview(true)}
              >
                <Eye size={13} /> 预览发送字段
              </button>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
              {(
                [
                  ['goods', '物品'],
                  ['subs', '订阅'],
                  ['sub_bills', '订阅账单'],
                  ['ledger', '价值账本'],
                  ['seeds', '种草/冷静池'],
                  ['usage', '使用明细'],
                  ['time', '时间记录'],
                  ['mood', '心情记录'],
                ] as const
              ).map(([mId, label]) => (
                <button
                  key={mId}
                  type="button"
                  className={`pill-chip ${!aiOnlySelected && aiModule === mId ? 'active' : ''}`}
                  onClick={() => {
                    setAiOnlySelected(false);
                    setAiModule(mId);
                  }}
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                className={`pill-chip ${aiOnlySelected ? 'active' : ''}`}
                onClick={() => setAiOnlySelected((v) => !v)}
              >
                只看已选 ({selectedKeys.length})
              </button>
            </div>

            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <div className="search-input-wrap" style={{ flex: 1 }}>
                <Search size={13} />
                <input
                  className="input-field"
                  style={{ width: '100%', minWidth: 0, padding: '6px 10px 6px 28px' }}
                  value={aiSearch}
                  onChange={(e) => setAiSearch(e.target.value)}
                  placeholder="搜索当前类别名称..."
                />
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  const next = new Set(selectedKeys);
                  for (const r of visibleAiRows) {
                    if (next.size >= 100) break;
                    next.add(r.key);
                  }
                  setSelectedKeys(Array.from(next));
                }}
              >
                <CheckSquare size={13} /> 全选当前
              </button>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={() => setSelectedKeys([])}
              >
                清空
              </button>
            </div>

            <label
              style={{
                fontSize: 12,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '6px 10px',
                borderRadius: 8,
                background: 'var(--bg-subtle)',
              }}
            >
              <input
                type="checkbox"
                checked={includePrivateNotes}
                onChange={(e) => setIncludePrivateNotes(e.target.checked)}
              />
              包含备注与心情正文（默认关闭脱敏；已粉碎心情、已删除物品永不参与选择）
            </label>

            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                maxHeight: 330,
                overflowY: 'auto',
              }}
            >
              {visibleAiRows.map((r) => {
                const checked = selectedKeys.includes(r.key);
                return (
                  <label
                    key={r.key}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 8,
                      border: checked
                        ? '1px solid var(--accent-primary)'
                        : '1px solid var(--border-subtle)',
                      background: checked ? 'var(--accent-soft)' : 'var(--bg-surface)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleAiRow(r.key)}
                      />
                      <div style={{ minWidth: 0 }}>
                        <div
                          style={{
                            fontWeight: 600,
                            fontSize: 13,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {r.title}
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                          {r.subtitle}
                        </div>
                      </div>
                    </div>
                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }} className="tabular">
                      {r.dateStr}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Right: Multi-turn AI Review Conversation */}
          <div className="surface-card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', minHeight: 500 }}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Bot size={18} />
                  <h3 style={{ margin: 0, fontSize: 16 }}>AI 复盘助手</h3>
                </div>
                {chatMessages.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={() => setChatMessages([])}
                  >
                    <RefreshCw size={12} /> 开启新对话
                  </button>
                )}
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
                {[
                  '哪些物品用得最值？',
                  '哪些订阅值得保留或精简？',
                  '帮我复盘近期消费习惯与时间投入',
                ].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className="pill-chip"
                    onClick={() => handleRunAiAnalysis(preset)}
                  >
                    <Sparkles size={11} /> {preset}
                  </button>
                ))}
              </div>

              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                  maxHeight: 360,
                  overflowY: 'auto',
                  padding: '4px 2px',
                }}
              >
                {chatMessages.length === 0 ? (
                  <div
                    style={{
                      padding: '42px 20px',
                      textAlign: 'center',
                      color: 'var(--text-muted)',
                      background: 'var(--bg-subtle)',
                      borderRadius: 12,
                    }}
                  >
                    在左侧勾选你希望分析的数据范围（最多 100 条），点击上方快捷问题或在下方提问，即可生成数据驱动的复盘建议。
                  </div>
                ) : (
                  chatMessages.map((msg, i) => (
                    <div
                      key={i}
                      style={{
                        alignSelf: msg.role === 'user' ? 'flex-end' : 'flex-start',
                        maxWidth: '90%',
                        padding: '12px 15px',
                        borderRadius: 14,
                        background:
                          msg.role === 'user' ? 'var(--accent-primary)' : 'var(--bg-subtle)',
                        color: msg.role === 'user' ? 'var(--text-inverse)' : 'var(--text-primary)',
                        whiteSpace: 'pre-wrap',
                        fontSize: 13.5,
                        lineHeight: 1.65,
                      }}
                    >
                      {msg.text
                        .split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g)
                        .map((part, pIdx) => {
                          if (part.startsWith('**') && part.endsWith('**')) {
                            return <strong key={pIdx}>{part.slice(2, -2)}</strong>;
                          }
                          if (part.startsWith('*') && part.endsWith('*')) {
                            return (
                              <em key={pIdx} style={{ opacity: 0.85 }}>
                                {part.slice(1, -1)}
                              </em>
                            );
                          }
                          return <React.Fragment key={pIdx}>{part}</React.Fragment>;
                        })}
                    </div>
                  ))
                )}
                {chatLoading && (
                  <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                    正在分析你选择的数据…
                  </div>
                )}
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleRunAiAnalysis();
              }}
              style={{ display: 'flex', gap: 8, marginTop: 14 }}
            >
              <input
                className="input-field"
                style={{ flex: 1 }}
                value={chatQuestion}
                onChange={(e) => setChatQuestion(e.target.value)}
                placeholder="继续追问同一批记录，例如：哪些开支可以减少？"
              />
              <button type="submit" className="btn btn-primary" disabled={chatLoading}>
                <Send size={14} /> 发送复盘
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Privacy JSON Payload Preview Modal */}
      {showPayloadPreview && (
        <div className="modal-backdrop" onClick={() => setShowPayloadPreview(false)}>
          <div className="modal-panel wide" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>预览分析内容（实际参与分析的脱敏字段 JSON）</h3>
              <button className="icon-btn" onClick={() => setShowPayloadPreview(false)}>
                <X size={16} />
              </button>
            </div>
            <div className="modal-body">
              <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 0 }}>
                图片、本地文件路径和未勾选记录绝不会包含在下方载荷中：
              </p>
              <pre
                style={{
                  background: 'var(--bg-subtle)',
                  padding: 14,
                  borderRadius: 10,
                  fontSize: 12,
                  maxHeight: 380,
                  overflow: 'auto',
                }}
              >
                {JSON.stringify(selectedPayloads, null, 2)}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
