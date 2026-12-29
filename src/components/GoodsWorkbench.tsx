import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Edit3,
  Frame,
  Grid,
  Hash,
  LayoutGrid,
  LayoutList,
  Plus,
  Receipt,
  ScanLine,
  Search,
  Share2,
  ShieldAlert,
  Sparkles,
  Star,
  Tag,
  Trash2,
} from 'lucide-react';
import { GoodsItem, GoodsViewMode } from '../types/models';
import { useWorkbench } from '../store/WorkbenchContext';
import {
  computeGoodsMetrics,
  convertToBaseCurrency,
  formatCompanionDuration,
  formatMoney,
} from '../utils/calculators';
import { resolveIconUrl } from '../data/iconCatalog';
import {
  GoodsDetailCardModal,
  GoodsEditorModal,
  GoodsUsageModal,
} from './GoodsEditorAndModals';
import { GoodsWallView } from './GoodsWallView';
import { ShareCardStudioModal, ShareStudioInput } from './ShareCardStudioModal';
import { PrivacyEyeButton } from './PrivacyEyeButton';

interface Props {
  onOpenOcrModal: () => void;
  initialWallMode?: boolean;
}

type SortKey =
  | 'custom'
  | 'price_desc'
  | 'price_asc'
  | 'date_desc'
  | 'date_asc'
  | 'daily_desc'
  | 'daily_asc'
  | 'use_desc'
  | 'warranty_asc';

export const GoodsWorkbench: React.FC<Props> = ({ onOpenOcrModal, initialWallMode = false }) => {
  const {
    activeGoods,
    goodsCategories,
    settings,
    exchangeRates,
    formatSummaryMoney,
    updateSettings,
    deleteGoods,
    toggleGoodsFavorite,
    reorderGoods,
    notify,
  } = useWorkbench();

  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'retired' | 'favorite'>('all');
  const [categoryFilter, setCategoryFilter] = useState<number | 'all'>('all');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [showTagSheet, setShowTagSheet] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('custom');
  const [wallOpen, setWallOpen] = useState(initialWallMode);

  // Modals
  const [editingGoods, setEditingGoods] = useState<GoodsItem | null | 'new'>(null);
  const [usageModalGoods, setUsageModalGoods] = useState<GoodsItem | null>(null);
  const [detailCardGoods, setDetailCardGoods] = useState<GoodsItem | null>(null);
  const [shareInput, setShareInput] = useState<ShareStudioInput | null>(null);

  const viewMode = settings.defaultGoodsView;
  const setViewMode = (v: GoodsViewMode) => updateSettings({ defaultGoodsView: v });

  const categoryMap = useMemo(() => {
    const m = new Map<number, string>();
    m.set(0, '未分类');
    goodsCategories.forEach((c) => m.set(c.id, c.title));
    return m;
  }, [goodsCategories]);

  const allAvailableTags = useMemo(() => {
    const s = new Set<string>();
    activeGoods.forEach((g) => (g.tags || []).forEach((t) => s.add(t)));
    return Array.from(s);
  }, [activeGoods]);

  // Portfolio summary strictly honors `includeRetiredInTotal` and `calculateWithDepreciation`
  const portfolioSummary = useMemo(() => {
    const eligible = activeGoods.filter((g) =>
      settings.includeRetiredInTotal ? true : !g.retirementDate
    );
    let totalNetBase = 0;
    let totalDailyBase = 0;
    let paybackAchieved = 0;

    eligible.forEach((g) => {
      const m = computeGoodsMetrics(g, settings);
      totalNetBase += convertToBaseCurrency(
        m.displayNetCost,
        g.currency,
        g.exchangeRateToCny,
        settings.baseCurrency,
        exchangeRates
      );
      totalDailyBase += convertToBaseCurrency(
        m.dailyCost,
        g.currency,
        g.exchangeRateToCny,
        settings.baseCurrency,
        exchangeRates
      );
      if (m.paybackProgressPct != null && m.paybackProgressPct >= 100) {
        paybackAchieved += 1;
      }
    });

    const inServiceCount = activeGoods.filter((g) => !g.retirementDate).length;
    return {
      totalNetBase,
      totalDailyBase,
      inServiceCount,
      totalCount: activeGoods.length,
      paybackAchieved,
    };
  }, [activeGoods, settings, exchangeRates]);

  const filteredGoods = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = activeGoods.filter((g) => {
      if (statusFilter === 'active' && g.retirementDate) return false;
      if (statusFilter === 'retired' && !g.retirementDate) return false;
      if (statusFilter === 'favorite' && !g.favorite) return false;
      if (categoryFilter !== 'all' && g.categoryId !== categoryFilter) return false;
      if (selectedTags.length > 0 && !selectedTags.some((t) => g.tags.includes(t))) {
        return false;
      }
      if (q) {
        const hay = `${g.name} ${g.remarks || ''} ${g.tags.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      const ma = computeGoodsMetrics(a, settings);
      const mb = computeGoodsMetrics(b, settings);
      const baseA = convertToBaseCurrency(
        ma.displayNetCost,
        a.currency,
        a.exchangeRateToCny,
        settings.baseCurrency,
        exchangeRates
      );
      const baseB = convertToBaseCurrency(
        mb.displayNetCost,
        b.currency,
        b.exchangeRateToCny,
        settings.baseCurrency,
        exchangeRates
      );
      const dailyA = convertToBaseCurrency(
        ma.dailyCost,
        a.currency,
        a.exchangeRateToCny,
        settings.baseCurrency,
        exchangeRates
      );
      const dailyB = convertToBaseCurrency(
        mb.dailyCost,
        b.currency,
        b.exchangeRateToCny,
        settings.baseCurrency,
        exchangeRates
      );

      switch (sortKey) {
        case 'price_desc':
          return baseB - baseA;
        case 'price_asc':
          return baseA - baseB;
        case 'date_desc':
          return b.purchaseDate.localeCompare(a.purchaseDate);
        case 'date_asc':
          return a.purchaseDate.localeCompare(b.purchaseDate);
        case 'daily_desc':
          return dailyB - dailyA;
        case 'daily_asc':
          return dailyA - dailyB;
        case 'use_desc':
          return (b.useCount ?? -1) - (a.useCount ?? -1);
        case 'warranty_asc':
          return (ma.warrantyDaysLeft ?? 999999) - (mb.warrantyDaysLeft ?? 999999);
        default:
          return (a.sortOrder || 0) - (b.sortOrder || 0);
      }
    });
  }, [
    activeGoods,
    statusFilter,
    categoryFilter,
    selectedTags,
    searchQuery,
    sortKey,
    settings,
    exchangeRates,
  ]);

  const moveItemInCustomOrder = (index: number, dir: -1 | 1) => {
    const targetIdx = index + dir;
    if (targetIdx < 0 || targetIdx >= filteredGoods.length) return;
    const ids = filteredGoods.map((g) => g.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(targetIdx, 0, moved);
    reorderGoods(ids);
  };

  if (wallOpen) {
    const scopeKey = categoryFilter === 'all' ? 'all' : `cat_${categoryFilter}`;
    const scopeLabel =
      categoryFilter === 'all' ? '全部心爱之物' : categoryMap.get(categoryFilter) || '分类收藏';
    return (
      <GoodsWallView
        items={filteredGoods}
        scopeKey={scopeKey}
        scopeLabel={scopeLabel}
        onBack={initialWallMode ? undefined : () => setWallOpen(false)}
      />
    );
  }

  const renderPaybackBadge = (pct: number | null, remDays: number | null) => {
    if (pct == null) return null;
    if (pct >= 100) {
      return <span className="badge badge-gui">100% 已达成</span>;
    }
    return (
      <span
        className="badge badge-xu"
        title={remDays != null ? `按当前目标还需约 ${remDays} 天达标` : undefined}
      >
        目标 {pct}%{remDays != null ? ` · 剩${remDays}天` : ''}
      </span>
    );
  };

  return (
    <div>
      {/* Top Asset Summary Strip */}
      <div className="summary-strip">
        <div className="stat-card">
          <div className="stat-label">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              账面净资产汇总 ({settings.baseCurrency})
              <PrivacyEyeButton />
            </span>
            <span className="badge badge-xu">
              {settings.calculateWithDepreciation ? '含折旧抵扣' : '原值口径'}
            </span>
          </div>
          <div className="stat-value tabular">
            {formatSummaryMoney(portfolioSummary.totalNetBase, settings.baseCurrency)}
          </div>
          <div className="stat-sub">
            {settings.includeRetiredInTotal ? '已包含退役资产' : '仅统计在役资产'}
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-label">
            <span>日均持有总成本</span>
            <PrivacyEyeButton />
          </div>
          <div className="stat-value tabular">
            {formatSummaryMoney(portfolioSummary.totalDailyBase, settings.baseCurrency)}{' '}
            <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-muted)' }}>/ 天</span>
          </div>
          <div className="stat-sub">不是每天新扣钱，而是已花成本的时间分摊</div>
        </div>

        <div className="stat-card">
          <div className="stat-label">
            <span>收录物品规模</span>
          </div>
          <div className="stat-value tabular">
            {portfolioSummary.inServiceCount}{' '}
            <span style={{ fontSize: 14, fontWeight: 500, color: 'var(--text-muted)' }}>
              在役 / 共 {portfolioSummary.totalCount} 件
            </span>
          </div>
          <div className="stat-sub">
            已有 {portfolioSummary.paybackAchieved} 件达成「值回票价」目标
          </div>
        </div>
      </div>

      {/* Category Quick Bar + Receipt Share */}
      <div className="action-toolbar-row">
        <div className="chip-scroll-bar">
          <button
            type="button"
            className={`pill-chip ${categoryFilter === 'all' ? 'active' : ''}`}
            onClick={() => setCategoryFilter('all')}
          >
            全部分类 ({activeGoods.length})
          </button>
          {goodsCategories.map((cat) => {
            const cnt = activeGoods.filter((g) => g.categoryId === cat.id).length;
            return (
              <button
                key={cat.id}
                type="button"
                className={`pill-chip ${categoryFilter === cat.id ? 'active' : ''}`}
                onClick={() => setCategoryFilter(cat.id)}
              >
                {cat.title} ({cnt})
              </button>
            );
          })}
          <button
            type="button"
            className={`pill-chip ${categoryFilter === 0 ? 'active' : ''}`}
            onClick={() => setCategoryFilter(0)}
          >
            未分类 ({activeGoods.filter((g) => g.categoryId === 0).length})
          </button>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {categoryFilter !== 'all' && filteredGoods.length >= 2 && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() =>
                setShareInput({
                  kind: 'goods_receipt',
                  title: `${categoryMap.get(categoryFilter) || '精选'} · 收藏清单`,
                  items: filteredGoods,
                })
              }
            >
              <Receipt size={13} /> 分类收藏长小票
            </button>
          )}
          <button type="button" className="btn btn-sm" onClick={onOpenOcrModal}>
            <ScanLine size={13} /> 识图批量添加
          </button>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => setEditingGoods('new')}
          >
            <Plus size={14} /> 新增物品
          </button>
        </div>
      </div>

      {/* Filter, Sort & 5-View Switcher Toolbar */}
      <div className="filter-toolbar">
        <div className="filter-group">
          <div className="segmented-bar">
            {(
              [
                ['all', '全部'],
                ['active', '在役'],
                ['retired', '退役'],
                ['favorite', '收藏'],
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
              placeholder="搜索资产名称、备注、标签..."
            />
          </div>

          {allAvailableTags.length > 0 && (
            <button
              type="button"
              className={`btn btn-sm ${selectedTags.length > 0 ? 'btn-primary' : ''}`}
              onClick={() => setShowTagSheet((s) => !s)}
            >
              <Tag size={13} /> 标签筛选{selectedTags.length > 0 ? ` (${selectedTags.length})` : ''}
            </button>
          )}
        </div>

        <div className="filter-group">
          <select
            className="select-field"
            style={{ padding: '6px 10px', fontSize: 12.5 }}
            value={sortKey}
            onChange={(e) => setSortKey(e.target.value as SortKey)}
          >
            <option value="custom">默认排序 (可调序)</option>
            <option value="price_desc">金额从多到少</option>
            <option value="price_asc">金额从少到多</option>
            <option value="date_desc">购买日期从晚到早</option>
            <option value="date_asc">购买日期从早到晚</option>
            <option value="daily_desc">日均花费从高到低</option>
            <option value="daily_asc">日均花费从低到高</option>
            <option value="use_desc">使用次数从高到低</option>
            <option value="warranty_asc">保修到期最近</option>
          </select>

          {/* 5 Home Views + Wall */}
          <div className="segmented-bar" title="切换 5 种首页视图与置物墙">
            <button
              type="button"
              className={`segmented-tab ${viewMode === 'list' ? 'active' : ''}`}
              onClick={() => setViewMode('list')}
              title="默认列表"
            >
              <LayoutList size={14} /> 列表
            </button>
            <button
              type="button"
              className={`segmented-tab ${viewMode === 'grid2' ? 'active' : ''}`}
              onClick={() => setViewMode('grid2')}
              title="两列网格"
            >
              <LayoutGrid size={14} /> 两列
            </button>
            <button
              type="button"
              className={`segmented-tab ${viewMode === 'grid3' ? 'active' : ''}`}
              onClick={() => setViewMode('grid3')}
              title="三列网格"
            >
              <Grid size={14} /> 三列
            </button>
            <button
              type="button"
              className={`segmented-tab ${viewMode === 'gallery' ? 'active' : ''}`}
              onClick={() => setViewMode('gallery')}
              title="灵感画廊"
            >
              <Sparkles size={14} /> 画廊
            </button>
            <button
              type="button"
              className={`segmented-tab ${viewMode === 'companion' ? 'active' : ''}`}
              onClick={() => setViewMode('companion')}
              title="陪伴列表"
            >
              陪伴
            </button>
          </div>

          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setWallOpen(true)}
            title="打开独立置物墙展览画布"
          >
            <Frame size={14} /> 置物墙
          </button>
        </div>
      </div>

      {/* Multi-tag Filter Drawer */}
      {showTagSheet && (
        <div
          className="surface-card"
          style={{
            marginBottom: 16,
            padding: '12px 16px',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              多选标签（满足任一标签即匹配）：
            </span>
            {allAvailableTags.map((t) => {
              const active = selectedTags.includes(t);
              return (
                <button
                  key={t}
                  type="button"
                  className={`pill-chip ${active ? 'active' : ''}`}
                  onClick={() =>
                    setSelectedTags((prev) =>
                      prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]
                    )
                  }
                >
                  #{t}
                </button>
              );
            })}
          </div>
          {selectedTags.length > 0 && (
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => setSelectedTags([])}
            >
              清空标签条件
            </button>
          )}
        </div>
      )}

      {/* Empty State */}
      {filteredGoods.length === 0 ? (
        <div className="surface-card" style={{ textAlign: 'center', padding: '48px 20px' }}>
          <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 6 }}>
            当前筛选条件下没有找到物品
          </div>
          <p style={{ color: 'var(--text-muted)', margin: '0 0 16px' }}>
            找不到刚录入的物品时，可尝试恢复「全部状态」「全部分类」并清空标签和搜索词。
          </p>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setStatusFilter('all');
                setCategoryFilter('all');
                setSelectedTags([]);
                setSearchQuery('');
              }}
            >
              重置全部筛选
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setEditingGoods('new')}
            >
              <Plus size={14} /> 手动录入一件物品
            </button>
          </div>
        </div>
      ) : viewMode === 'list' || viewMode === 'companion' ? (
        <div className="goods-view-list">
          {filteredGoods.map((item, idx) => {
            const m = computeGoodsMetrics(item, settings);
            const catTitle = categoryMap.get(item.categoryId) || '未分类';
            return (
              <div key={item.id} className="goods-list-row">
                <div className="goods-row-main">
                  {settings.showGoodsIcon && (
                    <div
                      className="goods-thumb"
                      onClick={() => setDetailCardGoods(item)}
                      title="点击图片打开展示卡片"
                    >
                      <img src={resolveIconUrl(item.iconName)} alt={item.name} />
                    </div>
                  )}

                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={() => setEditingGoods(item)}
                        style={{
                          background: 'none',
                          border: 'none',
                          padding: 0,
                          fontWeight: 650,
                          fontSize: 15,
                          textAlign: 'left',
                          wordBreak: 'break-word',
                        }}
                        title="点击名称进入编辑"
                      >
                        {item.name}
                      </button>
                      <span className="pill-chip" style={{ fontSize: 11, padding: '1px 8px' }}>
                        {catTitle}
                      </span>
                      {m.isRetired && <span className="badge badge-xu">已退役</span>}
                      {renderPaybackBadge(m.paybackProgressPct, m.paybackRemainingDays)}
                      {settings.showWarrantyCountdown &&
                        m.warrantyDaysLeft != null &&
                        m.warrantyDaysLeft <= 60 && (
                          <span
                            className={`badge ${
                              m.warrantyDaysLeft < 0 ? 'badge-fou' : 'badge-luck'
                            }`}
                          >
                            <ShieldAlert size={11} />
                            {m.warrantyDaysLeft < 0
                              ? '已过保'
                              : `保修剩 ${m.warrantyDaysLeft} 天`}
                          </span>
                        )}
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: '4px 10px',
                        fontSize: 12.5,
                        color: 'var(--text-secondary)',
                        marginTop: 4,
                      }}
                      className="tabular"
                    >
                      {viewMode === 'companion' ? (
                        <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                          已温暖陪伴{' '}
                          {formatCompanionDuration(m.companionDays, settings.formatDaysAsYMD)}
                        </span>
                      ) : (
                        <span>
                          陪伴 {formatCompanionDuration(m.companionDays, settings.formatDaysAsYMD)}
                        </span>
                      )}
                      {settings.showPurchaseDate && <span>{item.purchaseDate} 购入</span>}
                      {item.tags.map((t) => (
                        <span key={t} style={{ color: 'var(--text-muted)' }}>
                          #{t}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Right / Mobile Bottom Cost & Quick Actions */}
                <div className="goods-row-aside">
                  <div className="goods-row-price tabular">
                    <div style={{ fontWeight: 700, fontSize: 15.5 }}>
                      {formatMoney(m.displayNetCost, item.currency)}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      {formatMoney(m.dailyCost, item.currency)} / 天
                      {m.dailyCostMode === 'custom'
                        ? ' (自定义)'
                        : m.dailyCostMode === 'expected_date'
                        ? ' (按期)'
                        : ''}
                    </div>
                  </div>

                  <div className="goods-row-actions">
                    {item.useCount != null && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => setUsageModalGoods(item)}
                        title="点击记录使用次数或查看历史"
                      >
                        <Hash size={12} />
                        <span className="tabular">
                          {item.useCount}次
                          {m.remainingUses != null ? `(剩${m.remainingUses})` : ''} ·{' '}
                          {formatMoney(m.perUseCost || 0, item.currency)}/次
                        </span>
                      </button>
                    )}
                    {sortKey === 'custom' && (
                      <>
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 28, height: 28 }}
                          disabled={idx === 0}
                          onClick={() => moveItemInCustomOrder(idx, -1)}
                          title="上移顺序"
                        >
                          <ArrowUp size={13} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 28, height: 28 }}
                          disabled={idx === filteredGoods.length - 1}
                          onClick={() => moveItemInCustomOrder(idx, 1)}
                          title="下移顺序"
                        >
                          <ArrowDown size={13} />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 30, height: 30 }}
                      onClick={() => toggleGoodsFavorite(item.id)}
                      title="收藏 / 取消收藏"
                    >
                      <Star
                        size={14}
                        fill={item.favorite ? '#D97706' : 'none'}
                        color={item.favorite ? '#D97706' : 'currentColor'}
                      />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 30, height: 30 }}
                      onClick={() =>
                        setShareInput({
                          kind: 'single_goods',
                          item,
                          categoryTitle: catTitle,
                        })
                      }
                      title="生成分享卡片"
                    >
                      <Share2 size={14} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 30, height: 30 }}
                      onClick={() => setEditingGoods(item)}
                      title="编辑物品"
                    >
                      <Edit3 size={14} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 30, height: 30 }}
                      onClick={() => {
                        if (
                          window.confirm(
                            `确定删除「${item.name}」吗？若只是停止使用，建议进入编辑设为「退役」以保留历史。`
                          )
                        ) {
                          deleteGoods(item.id);
                        }
                      }}
                      title="删除物品"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Grid2 / Grid3 / Inspiration Gallery Views */
        <div
          className={
            viewMode === 'grid3'
              ? 'goods-view-grid3'
              : viewMode === 'gallery'
              ? 'goods-view-gallery'
              : 'goods-view-grid2'
          }
        >
          {filteredGoods.map((item) => {
            const m = computeGoodsMetrics(item, settings);
            const catTitle = categoryMap.get(item.categoryId) || '未分类';
            return (
              <div key={item.id} className="goods-card">
                {settings.showGoodsIcon && (
                  <div
                    className="gallery-stage"
                    style={{ height: viewMode === 'grid3' ? 128 : viewMode === 'gallery' ? 200 : 155 }}
                    onClick={() => setDetailCardGoods(item)}
                  >
                    <img src={resolveIconUrl(item.iconName)} alt={item.name} />
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontWeight: 650,
                        fontSize: 15,
                        cursor: 'pointer',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                      onClick={() => setEditingGoods(item)}
                    >
                      {item.name}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }} className="tabular">
                      {catTitle} · 陪伴{' '}
                      {formatCompanionDuration(m.companionDays, settings.formatDaysAsYMD)}
                    </div>
                  </div>
                  <button
                    type="button"
                    style={{ background: 'none', border: 'none', padding: 2 }}
                    onClick={() => toggleGoodsFavorite(item.id)}
                  >
                    <Star
                      size={15}
                      fill={item.favorite ? '#D97706' : 'none'}
                      color={item.favorite ? '#D97706' : 'var(--text-muted)'}
                    />
                  </button>
                </div>

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'baseline',
                    paddingTop: 6,
                    borderTop: '1px solid var(--border-subtle)',
                  }}
                  className="tabular"
                >
                  <span style={{ fontWeight: 700, fontSize: 16 }}>
                    {formatMoney(m.displayNetCost, item.currency)}
                  </span>
                  <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                    {formatMoney(m.dailyCost, item.currency)}/天
                  </span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <div>{renderPaybackBadge(m.paybackProgressPct, m.paybackRemainingDays)}</div>
                  <div style={{ display: 'flex', gap: 4 }}>
                    {item.useCount != null && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => setUsageModalGoods(item)}
                      >
                        {item.useCount}次
                      </button>
                    )}
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 28, height: 28 }}
                      onClick={() =>
                        setShareInput({ kind: 'single_goods', item, categoryTitle: catTitle })
                      }
                    >
                      <Share2 size={13} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 28, height: 28 }}
                      onClick={() => setEditingGoods(item)}
                    >
                      <Edit3 size={13} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {editingGoods && (
        <GoodsEditorModal
          initialItem={editingGoods === 'new' ? null : editingGoods}
          onClose={() => setEditingGoods(null)}
        />
      )}

      {usageModalGoods && (
        <GoodsUsageModal
          item={usageModalGoods}
          onClose={() => setUsageModalGoods(null)}
        />
      )}

      {detailCardGoods && (
        <GoodsDetailCardModal
          item={detailCardGoods}
          categoryTitle={categoryMap.get(detailCardGoods.categoryId) || '未分类'}
          onClose={() => setDetailCardGoods(null)}
          onEdit={() => {
            const target = detailCardGoods;
            setDetailCardGoods(null);
            setEditingGoods(target);
          }}
          onOpenUsage={() => {
            const target = detailCardGoods;
            setDetailCardGoods(null);
            setUsageModalGoods(target);
          }}
          onShare={() => {
            const target = detailCardGoods;
            setDetailCardGoods(null);
            setShareInput({
              kind: 'single_goods',
              item: target,
              categoryTitle: categoryMap.get(target.categoryId) || '未分类',
            });
          }}
        />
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
