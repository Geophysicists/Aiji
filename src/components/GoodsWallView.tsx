import React, { useEffect, useRef, useState } from 'react';
import { toPng } from 'html-to-image';
import {
  ArrowLeft,
  ArrowUpToLine,
  Download,
  Eye,
  EyeOff,
  LayoutGrid,
  Move,
  Sliders,
} from 'lucide-react';
import { GoodsItem, WallItemPlacement, WallLayoutConfig } from '../types/models';
import { useWorkbench } from '../store/WorkbenchContext';
import { convertToBaseCurrency, formatMoney, todayISO } from '../utils/calculators';
import { resolveIconUrl } from '../data/iconCatalog';

interface Props {
  items: GoodsItem[];
  scopeKey: string;
  scopeLabel: string;
  onBack?: () => void;
}

const WALL_STYLES: Array<{ id: WallLayoutConfig['bgStyle']; label: string }> = [
  { id: 'warm-paper', label: '暖柔纸' },
  { id: 'minimal-white', label: '简约白' },
  { id: 'warm-gray', label: '暖灰展墙' },
  { id: 'morandi-sage', label: '莫兰迪青' },
  { id: 'grid-note', label: '方格手账' },
  { id: 'deep-ink', label: '深邃黑' },
];

function buildAutoGridPlacements(items: GoodsItem[]): Record<number, WallItemPlacement> {
  const count = Math.max(1, items.length);
  const cols = Math.ceil(Math.sqrt(count * 1.4));
  const rows = Math.ceil(count / cols);
  const out: Record<number, WallItemPlacement> = {};
  items.forEach((g, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = Math.round(14 + ((col + 0.5) / cols) * 72);
    const y = Math.round(18 + ((row + 0.5) / Math.max(1, rows)) * 66);
    out[g.id] = {
      goodsId: g.id,
      x,
      y,
      scale: 1,
      rotation: ((idx % 3) - 1) * 2,
      zIndex: idx + 1,
    };
  });
  return out;
}

export const GoodsWallView: React.FC<Props> = ({
  items,
  scopeKey,
  scopeLabel,
  onBack,
}) => {
  const {
    wallLayouts,
    saveWallLayout,
    settings,
    exchangeRates,
    isAuthenticated,
    guestBlockedRevision,
    notify,
  } = useWorkbench();
  const saved = wallLayouts[scopeKey] || wallLayouts.all;

  const [isEditing, setIsEditing] = useState(true);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [exporting, setExporting] = useState(false);

  const buildSavedConfig = () => {
    const auto = buildAutoGridPlacements(items);
    return {
      title: saved?.title || `${scopeLabel} · 私藏置物墙`,
      bgStyle: saved?.bgStyle || 'warm-paper',
      showNames: saved?.showNames ?? true,
      showPrices: saved?.showPrices ?? true,
      placements: { ...auto, ...(saved?.placements || {}) },
    };
  };

  const [config, setConfig] = useState<WallLayoutConfig>(() => buildSavedConfig());

  // Revert local preview drag/slider changes whenever an unauthenticated write is blocked
  useEffect(() => {
    if (!isAuthenticated && guestBlockedRevision > 0) {
      setConfig(buildSavedConfig());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guestBlockedRevision, isAuthenticated]);

  // Ensure any newly visible item has a placement
  useEffect(() => {
    const missing = items.filter((g) => !config.placements[g.id]);
    if (missing.length > 0) {
      const auto = buildAutoGridPlacements(items);
      const merged = { ...auto, ...config.placements };
      setConfig((prev) => ({ ...prev, placements: merged }));
    }
  }, [items]);

  const persist = (next: WallLayoutConfig) => {
    saveWallLayout(scopeKey, next);
    if (isAuthenticated) {
      setConfig(next);
    }
  };

  const frameRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    id: number;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const handlePointerDown = (e: React.PointerEvent, goodsId: number) => {
    if (!isEditing) return;
    e.stopPropagation();
    setSelectedId(goodsId);
    const p = config.placements[goodsId];
    if (!p) return;
    dragRef.current = {
      id: goodsId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: p.x,
      origY: p.y,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current || !frameRef.current) return;
    const rect = frameRef.current.getBoundingClientRect();
    const dxPct = ((e.clientX - dragRef.current.startClientX) / rect.width) * 100;
    const dyPct = ((e.clientY - dragRef.current.startClientY) / rect.height) * 100;
    const nx = Math.max(6, Math.min(92, Math.round((dragRef.current.origX + dxPct) * 10) / 10));
    const ny = Math.max(12, Math.min(88, Math.round((dragRef.current.origY + dyPct) * 10) / 10));

    setConfig((prev) => ({
      ...prev,
      placements: {
        ...prev.placements,
        [dragRef.current!.id]: {
          ...prev.placements[dragRef.current!.id],
          x: nx,
          y: ny,
        },
      },
    }));
  };

  const handlePointerUp = () => {
    if (dragRef.current) {
      dragRef.current = null;
      saveWallLayout(scopeKey, config);
    }
  };

  const updateSelectedPlacement = (patch: Partial<WallItemPlacement>) => {
    if (!selectedId || !config.placements[selectedId]) return;
    const next: WallLayoutConfig = {
      ...config,
      placements: {
        ...config.placements,
        [selectedId]: { ...config.placements[selectedId], ...patch },
      },
    };
    persist(next);
  };

  const totalPurchaseAmount = items.reduce(
    (acc, g) =>
      acc +
      convertToBaseCurrency(
        g.price,
        g.currency,
        g.exchangeRateToCny,
        settings.baseCurrency,
        exchangeRates
      ),
    0
  );

  const exportFullWallPng = async () => {
    if (!frameRef.current) return;
    const prevEdit = isEditing;
    const prevSel = selectedId;
    setIsEditing(false);
    setSelectedId(null);
    setExporting(true);

    setTimeout(async () => {
      try {
        const url = await toPng(frameRef.current!, {
          pixelRatio: 2,
          cacheBust: true,
        });
        const a = document.createElement('a');
        a.href = url;
        a.download = `aiji_wall_${todayISO()}.png`;
        a.click();
        notify('完整置物墙展览海报已导出（不含操作按钮与选中框）！');
      } catch {
        notify('导出失败，请检查是否有外部跨域图片', 'error');
      } finally {
        setIsEditing(prevEdit);
        setSelectedId(prevSel);
        setExporting(false);
      }
    }, 120);
  };

  const selectedPlacement = selectedId ? config.placements[selectedId] : null;
  const selectedGoods = selectedId ? items.find((g) => g.id === selectedId) : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Top Wall Studio Toolbar */}
      <div className="filter-toolbar" style={{ marginBottom: 0 }}>
        <div className="filter-group">
          {onBack && (
            <button type="button" className="btn btn-sm" onClick={onBack}>
              <ArrowLeft size={14} /> 返回列表视图
            </button>
          )}
          <input
            className="input-field"
            style={{ fontWeight: 600, flex: '1 1 180px', minWidth: 0 }}
            value={config.title}
            onChange={(e) => persist({ ...config, title: e.target.value })}
            placeholder="给收藏展墙起个名字..."
          />
          <div className="chip-scroll-bar">
            {WALL_STYLES.map((ws) => (
              <button
                key={ws.id}
                type="button"
                className={`pill-chip ${config.bgStyle === ws.id ? 'active' : ''}`}
                onClick={() => persist({ ...config, bgStyle: ws.id })}
              >
                {ws.label}
              </button>
            ))}
          </div>
        </div>

        <div className="filter-group">
          <button
            type="button"
            className={`btn btn-sm ${config.showNames ? 'btn-primary' : ''}`}
            onClick={() => persist({ ...config, showNames: !config.showNames })}
          >
            {config.showNames ? <Eye size={13} /> : <EyeOff size={13} />} 名称
          </button>
          <button
            type="button"
            className={`btn btn-sm ${config.showPrices ? 'btn-primary' : ''}`}
            onClick={() => persist({ ...config, showPrices: !config.showPrices })}
          >
            {config.showPrices ? <Eye size={13} /> : <EyeOff size={13} />} 金额
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              if (window.confirm('重新自动排整齐当前物品？手动摆好的位置将被替换（物品数据不受影响）。')) {
                persist({ ...config, placements: buildAutoGridPlacements(items) });
                notify('已重新整齐排列墙面物品');
              }
            }}
          >
            <LayoutGrid size={13} /> 重新排整齐
          </button>
          <button
            type="button"
            className={`btn btn-sm ${isEditing ? 'btn-primary' : ''}`}
            onClick={() => {
              setIsEditing((e) => !e);
              setSelectedId(null);
            }}
          >
            <Move size={13} /> {isEditing ? '完成布置' : '布置物品'}
          </button>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={exporting}
            onClick={exportFullWallPng}
          >
            <Download size={13} /> {exporting ? '生成中...' : '分享整面墙'}
          </button>
        </div>
      </div>

      {/* Selected Item Transform Bar */}
      {isEditing && selectedPlacement && selectedGoods && (
        <div
          className="surface-card"
          style={{
            padding: '10px 16px',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 14,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
            <Sliders size={15} />
            <span>正在调整：{selectedGoods.name}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
              <span>大小 ({selectedPlacement.scale.toFixed(2)}x)</span>
              <input
                type="range"
                min="0.55"
                max="1.85"
                step="0.05"
                value={selectedPlacement.scale}
                onChange={(e) => updateSelectedPlacement({ scale: Number(e.target.value) })}
              />
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
              <span>角度 ({selectedPlacement.rotation}°)</span>
              <input
                type="range"
                min="-35"
                max="35"
                step="1"
                value={selectedPlacement.rotation}
                onChange={(e) => updateSelectedPlacement({ rotation: Number(e.target.value) })}
              />
            </label>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                const maxZ = Math.max(
                  1,
                  ...Object.values(config.placements).map((p) => p.zIndex || 1)
                );
                updateSelectedPlacement({ zIndex: maxZ + 1 });
              }}
            >
              <ArrowUpToLine size={13} /> 置于顶层
            </button>
          </div>
        </div>
      )}

      {/* Exhibition Canvas */}
      <div
        ref={frameRef}
        className={`wall-canvas-frame wall-bg-${config.bgStyle}`}
        onClick={() => setSelectedId(null)}
      >
        {/* Exhibition Header Watermark */}
        <div className="wall-header-watermark">
          <div style={{ minWidth: 0 }}>
            <h3 className="serif" style={{ margin: 0, fontSize: 21, fontWeight: 700 }}>
              {config.title}
            </h3>
            <div style={{ fontSize: 12, opacity: 0.68, marginTop: 2 }} className="tabular">
              收录 {items.length} 件精选器物
              {config.showPrices
                ? ` · 入手总额 ${formatMoney(totalPurchaseAmount, settings.baseCurrency)}`
                : ''}
            </div>
          </div>
          <div style={{ fontSize: 11.5, opacity: 0.55, fontWeight: 600, flexShrink: 0 }}>
            Ai 记 · 置物展览馆
          </div>
        </div>

        {items.length === 0 ? (
          <div
            style={{
              height: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              opacity: 0.6,
            }}
          >
            当前筛选范围内暂无可陈列物品
          </div>
        ) : (
          items.map((g) => {
            const p = config.placements[g.id] || {
              goodsId: g.id,
              x: 50,
              y: 50,
              scale: 1,
              rotation: 0,
              zIndex: 1,
            };
            const isSel = isEditing && selectedId === g.id;
            return (
              <div
                key={g.id}
                className={`wall-item-node ${isEditing ? 'editable' : ''} ${
                  isSel ? 'selected' : ''
                }`}
                style={{
                  left: `${p.x}%`,
                  top: `${p.y}%`,
                  zIndex: p.zIndex + 2,
                  transform: `translate(-50%, -50%) scale(${p.scale}) rotate(${p.rotation}deg)`,
                }}
                onPointerDown={(e) => handlePointerDown(e, g.id)}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onClick={(e) => e.stopPropagation()}
              >
                <img
                  src={resolveIconUrl(g.iconName)}
                  alt={g.name}
                  crossOrigin={g.iconName.startsWith('http') ? 'anonymous' : undefined}
                />
                {(config.showNames || config.showPrices) && (
                  <div className="wall-item-caption tabular">
                    {config.showNames ? g.name : ''}
                    {config.showNames && config.showPrices ? ' · ' : ''}
                    {config.showPrices ? formatMoney(g.price, g.currency, 0) : ''}
                  </div>
                )}
              </div>
            );
          })
        )}

        <div
          style={{
            position: 'absolute',
            bottom: 12,
            right: 18,
            fontSize: 11,
            opacity: 0.45,
            pointerEvents: 'none',
          }}
        >
          心中有数，岁月有记 · {todayISO()}
        </div>
      </div>

      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
        提示：在「布置物品」状态下可直接拖拽任意物品调整摆放位置，点击物品可缩放大小与旋转角度；改变位置或大小只影响墙面展览，不会修改物品的价格与使用数据。
      </div>
    </div>
  );
};
