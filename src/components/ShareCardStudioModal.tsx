import React, { useRef, useState } from 'react';
import { toPng } from 'html-to-image';
import { Download, Eye, EyeOff, Receipt, Share2, Sparkles, X } from 'lucide-react';
import {
  CurrencyCode,
  GoodsItem,
  SubscriptionItem,
  SubscriptionPayment,
  WorkbenchSettings,
} from '../types/models';
import {
  computeGoodsMetrics,
  computeSubscriptionMetrics,
  convertToBaseCurrency,
  cycleLabel,
  formatCompanionDuration,
  formatMoney,
  todayISO,
} from '../utils/calculators';
import { resolveIconUrl } from '../data/iconCatalog';

export type ShareStudioInput =
  | {
      kind: 'single_goods';
      item: GoodsItem;
      categoryTitle: string;
    }
  | {
      kind: 'goods_receipt';
      title: string;
      items: GoodsItem[];
    }
  | {
      kind: 'subs_receipt';
      title: string;
      items: SubscriptionItem[];
      payments: SubscriptionPayment[];
    };

interface Props {
  input: ShareStudioInput;
  settings: WorkbenchSettings;
  exchangeRates: Record<CurrencyCode, number>;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

const PALETTES = [
  { id: 'warm-paper', label: '暖柔纸', bg: '#FAF7F0', fg: '#191815', sub: '#6E695F', accent: '#C84B31' },
  { id: 'pure-white', label: '简约白', bg: '#FFFFFF', fg: '#141414', sub: '#6B6B6B', accent: '#1F1F1F' },
  { id: 'sumi-dark', label: '深邃黑', bg: '#171614', fg: '#F5F2EA', sub: '#9D988E', accent: '#E07A5F' },
  { id: 'morandi', label: '莫兰迪青', bg: '#E3EAE5', fg: '#1D2722', sub: '#5A6B62', accent: '#2B6B55' },
  { id: 'crema', label: '克雷玛棕', bg: '#F2EAE0', fg: '#2C221B', sub: '#7A6A5E', accent: '#A24B2E' },
];

export const ShareCardStudioModal: React.FC<Props> = ({
  input,
  settings,
  exchangeRates,
  onClose,
  onNotify,
}) => {
  const [paletteId, setPaletteId] = useState('warm-paper');
  const [singleTemplate, setSingleTemplate] = useState<'new_member' | 'companion' | 'worth_it'>('companion');
  const [hideAmount, setHideAmount] = useState(false);
  const [hideNames, setHideNames] = useState(false);
  const [customTagline, setCustomTagline] = useState('');
  const [exporting, setExporting] = useState(false);
  const cardRef = useRef<HTMLDivElement | null>(null);

  const pal = PALETTES.find((p) => p.id === paletteId) || PALETTES[0];

  const handleDownload = async () => {
    if (!cardRef.current) return;
    setExporting(true);
    try {
      const dataUrl = await toPng(cardRef.current, {
        pixelRatio: 2.5,
        cacheBust: true,
        backgroundColor: pal.bg,
      });
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `aiji_share_${todayISO()}.png`;
      a.click();
      onNotify('高清分享图已生成并下载！');
    } catch {
      onNotify('导出图片时部分跨域图标被跳过，请重试或换用内置图标');
    } finally {
      setExporting(false);
    }
  };

  const renderSingleGoodsCard = (item: GoodsItem, categoryTitle: string) => {
    const m = computeGoodsMetrics(item, settings);
    const defaultQuote =
      singleTemplate === 'new_member'
        ? '从今天开始，看看它会怎样进入我的生活。'
        : singleTemplate === 'worth_it'
        ? '买的时候觉得贵，认真用久以后很轻。'
        : '时间让喜欢变成了长久的陪伴。';

    return (
      <div
        ref={cardRef}
        className="receipt-paper"
        style={{ background: pal.bg, color: pal.fg }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span
            style={{
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: '0.08em',
              color: pal.accent,
              textTransform: 'uppercase',
            }}
          >
            {singleTemplate === 'new_member'
              ? 'NEW MEMBER · 新成员入列'
              : singleTemplate === 'worth_it'
              ? 'WORTH EVERY USE · 用得值得'
              : 'COMPANION · 陪伴时刻'}
          </span>
          <span style={{ fontSize: 11, color: pal.sub }} className="tabular">
            {categoryTitle}
          </span>
        </div>

        <div
          style={{
            margin: '22px 0',
            padding: '26px 16px',
            borderRadius: 14,
            background: 'rgba(128,128,128,0.07)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <img
            src={resolveIconUrl(item.iconName)}
            alt={item.name}
            crossOrigin={undefined}
            style={{ width: 112, height: 112, objectFit: 'contain' }}
          />
        </div>

        <h4
          className="serif"
          style={{ margin: '0 0 6px', fontSize: 21, fontWeight: 700, lineHeight: 1.3 }}
        >
          {hideNames ? '一件心爱之物' : item.name}
        </h4>
        <p style={{ margin: '0 0 18px', fontSize: 12.5, color: pal.sub }}>
          {customTagline || defaultQuote}
        </p>

        <div className="receipt-dashed" />

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div>
            <div style={{ fontSize: 11, color: pal.sub }}>相识于</div>
            <div style={{ fontSize: 14, fontWeight: 600 }} className="tabular">
              {item.purchaseDate}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: pal.sub }}>已陪伴</div>
            <div style={{ fontSize: 14, fontWeight: 600 }} className="tabular">
              {formatCompanionDuration(m.companionDays, settings.formatDaysAsYMD)}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: pal.sub }}>入手净成本</div>
            <div style={{ fontSize: 15, fontWeight: 700 }} className="tabular">
              {hideAmount ? '¥ ****' : formatMoney(m.displayNetCost, item.currency)}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: pal.sub }}>
              {m.perUseCost != null ? '单次均摊' : '日均持有成本'}
            </div>
            <div
              style={{ fontSize: 15, fontWeight: 700, color: pal.accent }}
              className="tabular"
            >
              {hideAmount
                ? '¥ ** / 天'
                : m.perUseCost != null
                ? `${formatMoney(m.perUseCost, item.currency)} / 次`
                : `${formatMoney(m.dailyCost, item.currency)} / 天`}
            </div>
          </div>
        </div>

        {m.paybackProgressPct != null && (
          <div style={{ marginTop: 14 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 11,
                color: pal.sub,
                marginBottom: 4,
              }}
            >
              <span>目标日均达标进度</span>
              <span className="tabular">{m.paybackProgressPct}%</span>
            </div>
            <div
              style={{
                height: 6,
                borderRadius: 99,
                background: 'rgba(128,128,128,0.16)',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${m.paybackProgressPct}%`,
                  height: '100%',
                  background: pal.accent,
                }}
              />
            </div>
          </div>
        )}

        <div className="receipt-dashed" />
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: 11,
            color: pal.sub,
          }}
        >
          <span>Ai 记 (Aiji) · 物有所归，时有所记</span>
          <span className="tabular">{todayISO()}</span>
        </div>
      </div>
    );
  };

  const renderGoodsReceipt = (title: string, items: GoodsItem[]) => {
    const totalBase = items.reduce((acc, g) => {
      const m = computeGoodsMetrics(g, settings);
      return (
        acc +
        convertToBaseCurrency(
          m.displayNetCost,
          g.currency,
          g.exchangeRateToCny,
          settings.baseCurrency,
          exchangeRates
        )
      );
    }, 0);

    const totalDailyBase = items.reduce((acc, g) => {
      const m = computeGoodsMetrics(g, settings);
      return (
        acc +
        convertToBaseCurrency(
          m.dailyCost,
          g.currency,
          g.exchangeRateToCny,
          settings.baseCurrency,
          exchangeRates
        )
      );
    }, 0);

    return (
      <div
        ref={cardRef}
        className="receipt-paper"
        style={{ background: pal.bg, color: pal.fg }}
      >
        <div style={{ textAlign: 'center' }}>
          <div
            style={{
              fontSize: 11,
              letterSpacing: '0.14em',
              color: pal.sub,
              marginBottom: 4,
            }}
          >
            AIJI ARCHIVE RECEIPT
          </div>
          <h4 className="serif" style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>
            {title}
          </h4>
          <p style={{ margin: '6px 0 0', fontSize: 12, color: pal.sub }}>
            {customTagline || `也没专门收集，不知不觉留下了 ${items.length} 件心头好。`}
          </p>
        </div>

        <div className="receipt-dashed" />

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {items.map((g, idx) => {
            const m = computeGoodsMetrics(g, settings);
            return (
              <div
                key={g.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  fontSize: 12.5,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <span style={{ color: pal.sub, width: 18 }} className="tabular">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <img
                    src={resolveIconUrl(g.iconName)}
                    alt=""
                    crossOrigin={undefined}
                    style={{ width: 22, height: 22, objectFit: 'contain' }}
                  />
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontWeight: 600,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        maxWidth: 165,
                      }}
                    >
                      {hideNames ? `私藏器物 #${idx + 1}` : g.name}
                    </div>
                    <div style={{ fontSize: 11, color: pal.sub }} className="tabular">
                      陪伴 {m.companionDays} 天
                    </div>
                  </div>
                </div>
                <div style={{ textAlign: 'right', flexShrink: 0 }} className="tabular">
                  <div style={{ fontWeight: 600 }}>
                    {hideAmount ? '***' : formatMoney(m.displayNetCost, g.currency)}
                  </div>
                  <div style={{ fontSize: 10.5, color: pal.sub }}>
                    {hideAmount ? '** /天' : `${formatMoney(m.dailyCost, g.currency)}/天`}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="receipt-dashed" />

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: pal.sub }}>收录件数</span>
            <span className="tabular" style={{ fontWeight: 600 }}>
              {items.length} 件
            </span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: pal.sub }}>合计账面净值 ({settings.baseCurrency})</span>
            <span className="tabular" style={{ fontWeight: 700, fontSize: 15 }}>
              {hideAmount ? '****' : formatMoney(totalBase, settings.baseCurrency)}
            </span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: pal.sub }}>合计日均摊销</span>
            <span className="tabular" style={{ fontWeight: 600, color: pal.accent }}>
              {hideAmount ? '** / 天' : `${formatMoney(totalDailyBase, settings.baseCurrency)} / 天`}
            </span>
          </div>
        </div>

        <div className="receipt-dashed" />
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: 10.5,
            color: pal.sub,
          }}
        >
          <span>非消费凭证 · Ai 记 (Aiji)</span>
          <span className="tabular">{todayISO()}</span>
        </div>
      </div>
    );
  };

  const renderSubsReceipt = (
    title: string,
    items: SubscriptionItem[],
    payments: SubscriptionPayment[]
  ) => {
    // Group cumulative & monthly by original currency (never cross-sum different currencies)
    const byCurrency = new Map<CurrencyCode, { cumulative: number; monthly: number }>();
    items.forEach((s) => {
      const m = computeSubscriptionMetrics(s, payments);
      const cur = byCurrency.get(s.currency) || { cumulative: 0, monthly: 0 };
      cur.cumulative += m.cumulativeSpent;
      cur.monthly += m.monthlyEquivalent;
      byCurrency.set(s.currency, cur);
    });

    return (
      <div
        ref={cardRef}
        className="receipt-paper"
        style={{ background: pal.bg, color: pal.fg }}
      >
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 11, letterSpacing: '0.14em', color: pal.sub, marginBottom: 4 }}>
            DIGITAL STACK RECEIPT
          </div>
          <h4 className="serif" style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>
            {title}
          </h4>
          <p style={{ margin: '6px 0 0', fontSize: 12, color: pal.sub }}>
            {customTagline || `${items.length} 个常用数字工具构成了我的日常工作流。`}
          </p>
        </div>

        <div className="receipt-dashed" />

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {items.map((s, idx) => {
            const m = computeSubscriptionMetrics(s, payments);
            return (
              <div
                key={s.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  fontSize: 12.5,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <img
                    src={resolveIconUrl(s.iconName)}
                    alt=""
                    crossOrigin={s.iconName.startsWith('http') ? 'anonymous' : undefined}
                    style={{ width: 22, height: 22, borderRadius: 5, objectFit: 'contain' }}
                  />
                  <div>
                    <div style={{ fontWeight: 600 }}>
                      {hideNames ? `数字服务 #${idx + 1}` : s.name}
                    </div>
                    <div style={{ fontSize: 11, color: pal.sub }}>
                      {cycleLabel(s.cycleUnit, s.cycleCount)}
                    </div>
                  </div>
                </div>
                <div style={{ textAlign: 'right' }} className="tabular">
                  <div style={{ fontWeight: 600 }}>
                    {hideAmount ? '***' : formatMoney(s.billingAmount, s.currency)}
                  </div>
                  <div style={{ fontSize: 10.5, color: pal.sub }}>
                    累计 {hideAmount ? '***' : formatMoney(m.cumulativeSpent, s.currency)}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="receipt-dashed" />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5 }}>
          {Array.from(byCurrency.entries()).map(([cur, tot]) => (
            <div key={cur} style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: pal.sub }}>{cur} 累计 / 预计月均</span>
              <span className="tabular" style={{ fontWeight: 700 }}>
                {hideAmount
                  ? '****'
                  : `${formatMoney(tot.cumulative, cur)} · 月均 ${formatMoney(tot.monthly, cur)}`}
              </span>
            </div>
          ))}
        </div>
        <div className="receipt-dashed" />
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: 10.5,
            color: pal.sub,
          }}
        >
          <span>分币种独立统计 · Ai 记 (Aiji)</span>
          <span className="tabular">{todayISO()}</span>
        </div>
      </div>
    );
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {input.kind === 'single_goods' ? <Share2 size={18} /> : <Receipt size={18} />}
            <h3>
              {input.kind === 'single_goods' ? '制作物品分享卡片' : '制作分类收藏长小票'}
            </h3>
          </div>
          <button className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div
          className="modal-body"
          style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 300px', gap: 24 }}
        >
          <div
            style={{
              background: 'var(--bg-subtle)',
              borderRadius: 16,
              padding: '28px 16px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              overflowY: 'auto',
            }}
          >
            {input.kind === 'single_goods' &&
              renderSingleGoodsCard(input.item, input.categoryTitle)}
            {input.kind === 'goods_receipt' &&
              renderGoodsReceipt(input.title, input.items)}
            {input.kind === 'subs_receipt' &&
              renderSubsReceipt(input.title, input.items, input.payments)}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {input.kind === 'single_goods' && (
              <div className="form-field">
                <span className="form-label">卡片叙事主题</span>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <button
                    type="button"
                    className={`btn ${singleTemplate === 'companion' ? 'btn-primary' : ''}`}
                    onClick={() => setSingleTemplate('companion')}
                  >
                    <Sparkles size={14} /> 陪伴时刻
                  </button>
                  <button
                    type="button"
                    className={`btn ${singleTemplate === 'new_member' ? 'btn-primary' : ''}`}
                    onClick={() => setSingleTemplate('new_member')}
                  >
                    新成员入列
                  </button>
                  <button
                    type="button"
                    className={`btn ${singleTemplate === 'worth_it' ? 'btn-primary' : ''}`}
                    onClick={() => setSingleTemplate('worth_it')}
                  >
                    用得值得
                  </button>
                </div>
              </div>
            )}

            <div className="form-field">
              <span className="form-label">纸张与配色风格</span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {PALETTES.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`pill-chip ${paletteId === p.id ? 'active' : ''}`}
                    onClick={() => setPaletteId(p.id)}
                  >
                    <span
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: '50%',
                        background: p.bg,
                        border: '1px solid rgba(128,128,128,0.4)',
                      }}
                    />
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="form-field">
              <span className="form-label">自定义寄语（选填）</span>
              <input
                className="input-field"
                value={customTagline}
                onChange={(e) => setCustomTagline(e.target.value)}
                placeholder="留空则使用默认文案..."
              />
            </div>

            <div className="form-field">
              <span className="form-label">隐私保护开关</span>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className={`btn btn-sm ${hideAmount ? 'btn-primary' : ''}`}
                  onClick={() => setHideAmount((v) => !v)}
                >
                  {hideAmount ? <EyeOff size={13} /> : <Eye size={13} />}
                  {hideAmount ? '金额已隐藏' : '隐藏金额'}
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${hideNames ? 'btn-primary' : ''}`}
                  onClick={() => setHideNames((v) => !v)}
                >
                  {hideNames ? '名称已脱敏' : '隐藏名称'}
                </button>
              </div>
              <span className="form-hint">
                公开分享前请检查图片中是否包含订单号、姓名或住址等敏感信息。
              </span>
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose}>
            关闭
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={exporting}
            onClick={handleDownload}
          >
            <Download size={15} /> {exporting ? '正在渲染高清长图...' : '下载高清 PNG 分享图'}
          </button>
        </div>
      </div>
    </div>
  );
};
