import React, { useMemo, useState } from 'react';
import {
  Bell,
  Calendar,
  Check,
  Clock,
  Edit3,
  Hash,
  History,
  Image as ImageIcon,
  Layers,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  Share2,
  Star,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  CurrencyCode,
  GoodsItem,
  MoneyItemEntry,
} from '../types/models';
import { useWorkbench } from '../store/WorkbenchContext';
import {
  computeGoodsMetrics,
  CURRENCIES,
  formatCompanionDuration,
  formatMoney,
  todayISO,
} from '../utils/calculators';
import { resolveIconUrl } from '../data/iconCatalog';
import { ImagePickerAndEditorModal } from './ImagePickerAndEditorModal';

/* ---------------- 1. Goods Editor Modal ---------------- */
interface EditorProps {
  initialItem?: GoodsItem | null;
  onClose: () => void;
}

export const GoodsEditorModal: React.FC<EditorProps> = ({ initialItem, onClose }) => {
  const {
    goods,
    goodsCategories,
    exchangeRates,
    reminders,
    saveGoods,
    refreshLiveExchangeRates,
    notify,
  } = useWorkbench();

  const existingReminder = useMemo(
    () =>
      initialItem
        ? reminders.find(
            (r) => r.sourceType === 'goods' && r.sourceId === initialItem.id && r.eventType === 'warranty'
          )
        : undefined,
    [initialItem, reminders]
  );

  const [name, setName] = useState(initialItem?.name || '');
  const [price, setPrice] = useState(initialItem ? String(initialItem.price) : '');
  const [currency, setCurrency] = useState<CurrencyCode>(initialItem?.currency || 'CNY');
  const [rateToCny, setRateToCny] = useState(
    String(initialItem?.exchangeRateToCny ?? exchangeRates[initialItem?.currency || 'CNY'] ?? 1)
  );
  const [purchaseDate, setPurchaseDate] = useState(initialItem?.purchaseDate || todayISO());
  const [categoryId, setCategoryId] = useState<number>(initialItem?.categoryId ?? 1);
  const [iconName, setIconName] = useState(initialItem?.iconName || 'digital_1.png');
  const [favorite, setFavorite] = useState(Boolean(initialItem?.favorite));
  const [tags, setTags] = useState<string[]>(initialItem?.tags || []);
  const [tagDraft, setTagDraft] = useState('');
  const [remarks, setRemarks] = useState(initialItem?.remarks || '');

  // Cost & Amortization options
  const [enableTargetDaily, setEnableTargetDaily] = useState(
    initialItem?.paybackTargetDaily != null && initialItem.paybackTargetDaily > 0
  );
  const [targetDaily, setTargetDaily] = useState(
    initialItem?.paybackTargetDaily ? String(initialItem.paybackTargetDaily) : ''
  );
  const [enableCustomDaily, setEnableCustomDaily] = useState(
    initialItem?.dailyAvgPrice != null && initialItem.dailyAvgPrice > 0
  );
  const [customDaily, setCustomDaily] = useState(
    initialItem?.dailyAvgPrice ? String(initialItem.dailyAvgPrice) : ''
  );
  const [enableExpectedDate, setEnableExpectedDate] = useState(
    Boolean(initialItem?.expectedRetirementDate)
  );
  const [expectedDate, setExpectedDate] = useState(initialItem?.expectedRetirementDate || '');

  // Usage tracking
  const [enableUsage, setEnableUsage] = useState(initialItem?.useCount != null);
  const [useCount, setUseCount] = useState(
    initialItem?.useCount != null ? String(initialItem.useCount) : '0'
  );
  const [enableUseTotal, setEnableUseTotal] = useState(
    initialItem?.useTotal != null && initialItem.useTotal > 0
  );
  const [useTotal, setUseTotal] = useState(
    initialItem?.useTotal != null ? String(initialItem.useTotal) : '10'
  );

  // Surcharges & Incomes
  const [surcharges, setSurcharges] = useState<MoneyItemEntry[]>(initialItem?.surcharges || []);
  const [incomes, setIncomes] = useState<MoneyItemEntry[]>(initialItem?.incomes || []);

  // Lifecycle & Warranty
  const [isRetired, setIsRetired] = useState(Boolean(initialItem?.retirementDate));
  const [retirementDate, setRetirementDate] = useState(initialItem?.retirementDate || todayISO());
  const [resalePrice, setResalePrice] = useState(
    initialItem?.resalePrice != null ? String(initialItem.resalePrice) : ''
  );
  const [warrantyDate, setWarrantyDate] = useState(initialItem?.warrantyDate || '');
  const [warrantyRemind, setWarrantyRemind] = useState(Boolean(existingReminder?.enabled));
  const [daysBefore, setDaysBefore] = useState(existingReminder?.daysBefore ?? 7);
  const [reminderTime, setReminderTime] = useState(existingReminder?.reminderTime || '09:00');

  const [showIconPicker, setShowIconPicker] = useState(false);

  // Popular historical tags for quick autocomplete
  const popularTags = useMemo(() => {
    const freq = new Map<string, number>();
    goods.forEach((g) => {
      if (!g.deleteDate) {
        (g.tags || []).forEach((t) => freq.set(t, (freq.get(t) || 0) + 1));
      }
    });
    return Array.from(freq.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map((e) => e[0]);
  }, [goods]);

  const handleCurrencyChange = (nextCode: CurrencyCode) => {
    setCurrency(nextCode);
    setRateToCny(String(exchangeRates[nextCode] || 1));
  };

  const addTag = (raw: string) => {
    const clean = raw.trim();
    if (!clean || tags.includes(clean)) return;
    setTags([...tags, clean]);
    setTagDraft('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      notify('资产名称不能为空', 'error');
      return;
    }
    const parsedPrice = Number(price);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      notify('请输入有效的购买价格（≥ 0）', 'error');
      return;
    }
    const parsedRate = currency === 'CNY' ? 1 : Number(rateToCny);
    if (!(parsedRate > 0)) {
      notify('请填写有效的固定汇率', 'error');
      return;
    }

    saveGoods(
      {
        id: initialItem?.id,
        sortOrder: initialItem?.sortOrder,
        name: name.trim(),
        price: parsedPrice,
        currency,
        exchangeRateToCny: parsedRate,
        purchaseDate: purchaseDate || todayISO(),
        categoryId,
        iconName,
        favorite,
        tags,
        remarks: remarks.trim(),
        paybackTargetDaily:
          enableTargetDaily && Number(targetDaily) > 0 ? Number(targetDaily) : null,
        dailyAvgPrice:
          enableCustomDaily && Number(customDaily) > 0 ? Number(customDaily) : null,
        expectedRetirementDate: enableExpectedDate && expectedDate ? expectedDate : null,
        useCount: enableUsage ? Math.max(0, Math.floor(Number(useCount) || 0)) : null,
        useTotal:
          enableUsage && enableUseTotal && Number(useTotal) > 0
            ? Math.max(1, Math.floor(Number(useTotal)))
            : null,
        surcharges,
        incomes,
        retirementDate: isRetired ? retirementDate || todayISO() : null,
        resalePrice: isRetired && resalePrice !== '' ? Math.max(0, Number(resalePrice) || 0) : null,
        warrantyDate: warrantyDate || null,
      },
      {
        enabled: Boolean(warrantyDate) && warrantyRemind,
        daysBefore,
        reminderTime,
      }
    );
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>{initialItem ? '编辑物品资产' : '手动录入新物品'}</h3>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              className={`pill-chip ${favorite ? 'active' : ''}`}
              onClick={() => setFavorite((f) => !f)}
            >
              <Star size={13} fill={favorite ? 'currentColor' : 'none'} />
              {favorite ? '已收藏' : '收藏'}
            </button>
            <button className="icon-btn" onClick={onClose}>
              <X size={16} />
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* Basic Info */}
          <div style={{ display: 'flex', gap: 18, alignItems: 'flex-start' }}>
            <button
              type="button"
              onClick={() => setShowIconPicker(true)}
              style={{
                width: 84,
                height: 84,
                borderRadius: 16,
                border: '1px dashed var(--border-strong)',
                background: 'var(--bg-subtle)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 4,
                flexShrink: 0,
                padding: 8,
              }}
              title="点击选择插画、品牌图或上传抠图"
            >
              <img
                src={resolveIconUrl(iconName)}
                alt="图标"
                style={{ width: 48, height: 48, objectFit: 'contain' }}
              />
              <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>更换图片</span>
            </button>

            <div className="form-grid" style={{ flex: 1 }}>
              <div className="form-field full">
                <label className="form-label">资产名称 *</label>
                <input
                  className="input-field"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="建议使用容易检索的名称，例如：工作电脑 MacBook Pro"
                  required
                />
              </div>

              <div className="form-field">
                <label className="form-label">实际购买价格 *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  className="input-field tabular"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  placeholder="0.00"
                  required
                />
              </div>

              <div className="form-field">
                <label className="form-label">购买日期 *</label>
                <input
                  type="date"
                  className="input-field tabular"
                  value={purchaseDate}
                  onChange={(e) => setPurchaseDate(e.target.value)}
                  required
                />
              </div>
            </div>
          </div>

          {/* Currency, Category, Tags */}
          <div className="form-grid">
            <div className="form-field">
              <label className="form-label">
                <span>币种与锁定汇率</span>
                {currency !== 'CNY' && (
                  <button
                    type="button"
                    className="btn-ghost"
                    style={{ border: 'none', fontSize: 11, padding: '0 4px' }}
                    onClick={async () => {
                      await refreshLiveExchangeRates();
                      setRateToCny(String(exchangeRates[currency] || 1));
                    }}
                  >
                    <RefreshCw size={11} /> 获取参考汇率
                  </button>
                )}
              </label>
              <div style={{ display: 'flex', gap: 8 }}>
                <select
                  className="select-field"
                  style={{ flex: 1 }}
                  value={currency}
                  onChange={(e) => handleCurrencyChange(e.target.value as CurrencyCode)}
                >
                  {CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} · {c.name} ({c.symbol})
                    </option>
                  ))}
                </select>
                {currency !== 'CNY' && (
                  <input
                    type="number"
                    step="0.0001"
                    className="input-field tabular"
                    style={{ width: 120 }}
                    value={rateToCny}
                    onChange={(e) => setRateToCny(e.target.value)}
                    title="1原币兑人民币固定汇率"
                    placeholder="兑CNY汇率"
                  />
                )}
              </div>
              {currency !== 'CNY' && (
                <span className="form-hint">
                  汇率保存后固定用于该件物品，不随每日市场波动改写历史花费。
                </span>
              )}
            </div>

            <div className="form-field">
              <label className="form-label">所属分类</label>
              <select
                className="select-field"
                value={categoryId}
                onChange={(e) => setCategoryId(Number(e.target.value))}
              >
                <option value={0}>未分类</option>
                {goodsCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field full">
              <label className="form-label">多维标签（回车添加）</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
                {tags.map((t) => (
                  <span key={t} className="pill-chip active">
                    #{t}
                    <button
                      type="button"
                      style={{ background: 'none', border: 'none', color: 'inherit', padding: 0 }}
                      onClick={() => setTags(tags.filter((x) => x !== t))}
                    >
                      ×
                    </button>
                  </span>
                ))}
                <input
                  className="input-field"
                  style={{ flex: 1, minWidth: 160, padding: '5px 10px' }}
                  value={tagDraft}
                  onChange={(e) => setTagDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addTag(tagDraft);
                    }
                  }}
                  placeholder="输入标签如 通勤、生产力、高频，按回车添加..."
                />
              </div>
              {popularTags.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center' }}>
                  <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>热门标签：</span>
                  {popularTags
                    .filter((pt) => !tags.includes(pt))
                    .map((pt) => (
                      <button
                        key={pt}
                        type="button"
                        className="pill-chip"
                        style={{ fontSize: 11, padding: '2px 8px' }}
                        onClick={() => addTag(pt)}
                      >
                        + {pt}
                      </button>
                    ))}
                </div>
              )}
            </div>
          </div>

          {/* Cost Planning & Usage Section */}
          <div
            className="surface-card"
            style={{ background: 'var(--bg-subtle)', display: 'flex', flexDirection: 'column', gap: 14 }}
          >
            <div style={{ fontWeight: 650, fontSize: 13.5 }}>成本摊销目标与使用次数</div>
            <div className="form-grid">
              <div className="form-field">
                <label className="form-label">
                  <span>
                    <input
                      type="checkbox"
                      checked={enableTargetDaily}
                      onChange={(e) => setEnableTargetDaily(e.target.checked)}
                    />{' '}
                    目标日均价（显示回本进度环）
                  </span>
                </label>
                {enableTargetDaily && (
                  <input
                    type="number"
                    step="0.01"
                    className="input-field tabular"
                    value={targetDaily}
                    onChange={(e) => setTargetDaily(e.target.value)}
                    placeholder={`希望降到的每日成本 (${currency})`}
                  />
                )}
              </div>

              <div className="form-field">
                <label className="form-label">
                  <span>
                    <input
                      type="checkbox"
                      checked={enableUsage}
                      onChange={(e) => setEnableUsage(e.target.checked)}
                    />{' '}
                    记录使用次数（计算次均成本）
                  </span>
                </label>
                {enableUsage && (
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <input
                      type="number"
                      min="0"
                      className="input-field tabular"
                      style={{ width: 100 }}
                      value={useCount}
                      onChange={(e) => setUseCount(e.target.value)}
                      placeholder="已用次数"
                    />
                    <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}>
                      <input
                        type="checkbox"
                        checked={enableUseTotal}
                        onChange={(e) => setEnableUseTotal(e.target.checked)}
                      />
                      设总次数(次卡)
                    </label>
                    {enableUseTotal && (
                      <input
                        type="number"
                        min="1"
                        className="input-field tabular"
                        style={{ width: 90 }}
                        value={useTotal}
                        onChange={(e) => setUseTotal(e.target.value)}
                        placeholder="总次数"
                      />
                    )}
                  </div>
                )}
              </div>

              <div className="form-field">
                <label className="form-label">
                  <span>
                    <input
                      type="checkbox"
                      checked={enableCustomDaily}
                      onChange={(e) => setEnableCustomDaily(e.target.checked)}
                    />{' '}
                    自定义日均价（覆盖自动分摊展示）
                  </span>
                </label>
                {enableCustomDaily && (
                  <input
                    type="number"
                    step="0.01"
                    className="input-field tabular"
                    value={customDaily}
                    onChange={(e) => setCustomDaily(e.target.value)}
                    placeholder={`直接指定的日均价 (${currency})`}
                  />
                )}
              </div>

              <div className="form-field">
                <label className="form-label">
                  <span>
                    <input
                      type="checkbox"
                      checked={enableExpectedDate}
                      onChange={(e) => setEnableExpectedDate(e.target.checked)}
                    />{' '}
                    目标到期日（按预计使用期限摊销）
                  </span>
                </label>
                {enableExpectedDate && (
                  <input
                    type="date"
                    className="input-field tabular"
                    value={expectedDate}
                    onChange={(e) => setExpectedDate(e.target.value)}
                  />
                )}
              </div>
            </div>
          </div>

          {/* Surcharges & Incomes */}
          <div className="form-grid">
            <div className="surface-card" style={{ padding: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ fontWeight: 600, fontSize: 13 }}>附加费（配件 / 维修 / 延保）</span>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() =>
                    setSurcharges([
                      ...surcharges,
                      { id: String(Date.now()), name: '', amount: 0, date: todayISO() },
                    ])
                  }
                >
                  <Plus size={12} /> 添加附加费
                </button>
              </div>
              {surcharges.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>暂无附加费记录</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {surcharges.map((s, idx) => (
                    <div key={s.id} style={{ display: 'flex', gap: 6 }}>
                      <input
                        className="input-field"
                        style={{ flex: 1, padding: '5px 8px' }}
                        placeholder="项目名称"
                        value={s.name}
                        onChange={(e) => {
                          const next = [...surcharges];
                          next[idx] = { ...s, name: e.target.value };
                          setSurcharges(next);
                        }}
                      />
                      <input
                        type="number"
                        step="0.01"
                        className="input-field tabular"
                        style={{ width: 95, padding: '5px 8px' }}
                        placeholder="金额"
                        value={s.amount || ''}
                        onChange={(e) => {
                          const next = [...surcharges];
                          next[idx] = { ...s, amount: Number(e.target.value) || 0 };
                          setSurcharges(next);
                        }}
                      />
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => setSurcharges(surcharges.filter((_, i) => i !== idx))}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="surface-card" style={{ padding: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ fontWeight: 600, fontSize: 13 }}>收益项（生产力回血 / 补贴）</span>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() =>
                    setIncomes([
                      ...incomes,
                      { id: String(Date.now()), name: '', amount: 0, date: todayISO() },
                    ])
                  }
                >
                  <Plus size={12} /> 添加收益
                </button>
              </div>
              {incomes.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>暂无收益抵扣记录</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {incomes.map((inc, idx) => (
                    <div key={inc.id} style={{ display: 'flex', gap: 6 }}>
                      <input
                        className="input-field"
                        style={{ flex: 1, padding: '5px 8px' }}
                        placeholder="收益说明"
                        value={inc.name}
                        onChange={(e) => {
                          const next = [...incomes];
                          next[idx] = { ...inc, name: e.target.value };
                          setIncomes(next);
                        }}
                      />
                      <input
                        type="number"
                        step="0.01"
                        className="input-field tabular"
                        style={{ width: 95, padding: '5px 8px' }}
                        placeholder="金额"
                        value={inc.amount || ''}
                        onChange={(e) => {
                          const next = [...incomes];
                          next[idx] = { ...inc, amount: Number(e.target.value) || 0 };
                          setIncomes(next);
                        }}
                      />
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => setIncomes(incomes.filter((_, i) => i !== idx))}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Warranty Reminder & Retirement */}
          <div className="form-grid">
            <div className="form-field">
              <label className="form-label">质保 / 保质到期日期</label>
              <input
                type="date"
                className="input-field tabular"
                value={warrantyDate}
                onChange={(e) => setWarrantyDate(e.target.value)}
              />
              {warrantyDate && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4, flexWrap: 'wrap' }}>
                  <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}>
                    <input
                      type="checkbox"
                      checked={warrantyRemind}
                      onChange={(e) => setWarrantyRemind(e.target.checked)}
                    />
                    <Bell size={12} /> 开启到期提醒
                  </label>
                  {warrantyRemind && (
                    <>
                      <select
                        className="select-field"
                        style={{ padding: '3px 8px', fontSize: 12 }}
                        value={daysBefore}
                        onChange={(e) => setDaysBefore(Number(e.target.value))}
                      >
                        <option value={0}>当天提醒</option>
                        <option value={1}>提前 1 天</option>
                        <option value={3}>提前 3 天</option>
                        <option value={7}>提前 7 天</option>
                        <option value={14}>提前 14 天</option>
                        <option value={30}>提前 30 天</option>
                      </select>
                      <input
                        type="time"
                        className="input-field tabular"
                        style={{ padding: '3px 8px', fontSize: 12 }}
                        value={reminderTime}
                        onChange={(e) => setReminderTime(e.target.value)}
                      />
                    </>
                  )}
                </div>
              )}
            </div>

            <div className="form-field">
              <label className="form-label">物品服役状态与二手出售</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className={`btn btn-sm ${!isRetired ? 'btn-primary' : ''}`}
                  onClick={() => setIsRetired(false)}
                >
                  服役中
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${isRetired ? 'btn-primary' : ''}`}
                  onClick={() => setIsRetired(true)}
                >
                  已退役 / 售出
                </button>
              </div>
              {isRetired && (
                <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                  <input
                    type="date"
                    className="input-field tabular"
                    style={{ flex: 1 }}
                    value={retirementDate}
                    onChange={(e) => setRetirementDate(e.target.value)}
                    title="退役日期"
                  />
                  <input
                    type="number"
                    step="0.01"
                    className="input-field tabular"
                    style={{ flex: 1 }}
                    value={resalePrice}
                    onChange={(e) => setResalePrice(e.target.value)}
                    placeholder={`二手出售价 (${currency})`}
                  />
                </div>
              )}
            </div>

            <div className="form-field full">
              <label className="form-label">备注（型号、规格、渠道、保养记录等）</label>
              <textarea
                rows={2}
                className="textarea-field"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="避免在此填入银行卡密码或私密口令..."
              />
            </div>
          </div>

          <div className="modal-footer" style={{ margin: '0 -22px -20px' }}>
            <button type="button" className="btn" onClick={onClose}>
              取消
            </button>
            <button type="submit" className="btn btn-primary">
              <Check size={15} /> 保存物品记录
            </button>
          </div>
        </form>
      </div>

      {showIconPicker && (
        <ImagePickerAndEditorModal
          initialIcon={iconName}
          defaultQuery={name}
          mode="goods"
          onSelect={(ref) => setIconName(ref)}
          onClose={() => setShowIconPicker(false)}
        />
      )}
    </div>
  );
};

/* ---------------- 2. Goods Usage & Audit History Modal ---------------- */
export const GoodsUsageModal: React.FC<{ item: GoodsItem; onClose: () => void }> = ({
  item,
  onClose,
}) => {
  const {
    goods,
    goodsUsage,
    settings,
    addGoodsUsage,
    updateUsageTimestamp,
    undoGoodsUsage,
    deleteGoodsUsage,
  } = useWorkbench();

  const liveItem = goods.find((g) => g.id === item.id) || item;
  const metrics = computeGoodsMetrics(liveItem, settings);
  const records = useMemo(
    () =>
      goodsUsage
        .filter((u) => u.goodsId === liveItem.id)
        .sort((a, b) => b.occurredAt - a.occurredAt),
    [goodsUsage, liveItem.id]
  );

  const [backdateStr, setBackdateStr] = useState('');
  const [note, setNote] = useState('');
  const [editingTimeId, setEditingTimeId] = useState<number | null>(null);
  const [editTimeVal, setEditTimeVal] = useState('');

  const getTimestamp = (): number => {
    if (!backdateStr) return Date.now();
    const parsed = new Date(backdateStr).getTime();
    return Number.isFinite(parsed) ? parsed : Date.now();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Hash size={18} />
            <h3>使用次数打卡与历史明细 · {liveItem.name}</h3>
          </div>
          <button className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="summary-strip" style={{ marginBottom: 0 }}>
            <div className="stat-card">
              <span className="stat-label">当前累计使用</span>
              <span className="stat-value tabular">
                {liveItem.useCount ?? 0} 次
                {liveItem.useTotal ? ` / 共 ${liveItem.useTotal} 次` : ''}
              </span>
              {metrics.remainingUses != null && (
                <span className="stat-sub">剩余可用 {metrics.remainingUses} 次</span>
              )}
            </div>
            <div className="stat-card">
              <span className="stat-label">单次均摊成本</span>
              <span className="stat-value tabular">
                {metrics.perUseCost != null
                  ? formatMoney(metrics.perUseCost, liveItem.currency)
                  : '—'}
              </span>
              <span className="stat-sub">
                {liveItem.useTotal ? '按次卡总次数固定分摊' : '随每次使用持续摊薄'}
              </span>
            </div>
          </div>

          <div
            className="surface-card"
            style={{ background: 'var(--bg-subtle)', display: 'flex', flexDirection: 'column', gap: 10 }}
          >
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input
                type="datetime-local"
                className="input-field tabular"
                value={backdateStr}
                onChange={(e) => setBackdateStr(e.target.value)}
                title="留空则为当前时间；选择过去时间可补录"
              />
              <input
                className="input-field"
                style={{ flex: 1, minWidth: 160 }}
                placeholder="使用场景备注（选填）..."
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                className="btn btn-primary"
                style={{ flex: 1 }}
                onClick={() => {
                  if (addGoodsUsage(liveItem.id, 1, getTimestamp(), note.trim() || undefined)) {
                    setNote('');
                  }
                }}
              >
                <Plus size={15} /> 增加一次 (+1)
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => addGoodsUsage(liveItem.id, -1, getTimestamp(), note.trim() || '计数校准')}
              >
                <Minus size={15} /> 减少一次 (-1)
              </button>
            </div>
          </div>

          <div>
            <div style={{ fontWeight: 600, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
              <History size={15} /> 变动历史记录 ({records.length})
            </div>
            {records.length === 0 ? (
              <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>
                还没有逐次打卡明细（旧累计次数不会自动伪造历史时间点）。
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 270, overflowY: 'auto' }}>
                {records.map((r) => {
                  const isUndone = Boolean(r.undoneAt);
                  return (
                    <div
                      key={r.id}
                      style={{
                        padding: '10px 12px',
                        borderRadius: 10,
                        border: '1px solid var(--border-subtle)',
                        background: 'var(--bg-surface)',
                        opacity: isUndone ? 0.58 : 1,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                      }}
                    >
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span
                            className={`badge ${r.delta > 0 ? 'badge-gui' : 'badge-xu'}`}
                          >
                            {r.delta > 0 ? `+${r.delta}` : r.delta} 次
                          </span>
                          <span
                            style={{
                              fontSize: 12.5,
                              textDecoration: isUndone ? 'line-through' : 'none',
                            }}
                            className="tabular"
                          >
                            {new Date(r.occurredAt).toLocaleString('zh-CN', {
                              year: 'numeric',
                              month: '2-digit',
                              day: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                          {isUndone && (
                            <span className="badge badge-fou">已撤销</span>
                          )}
                        </div>
                        {r.note && (
                          <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                            {r.note}
                          </div>
                        )}
                        {editingTimeId === r.id && (
                          <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                            <input
                              type="datetime-local"
                              className="input-field tabular"
                              style={{ padding: '3px 8px', fontSize: 12 }}
                              value={editTimeVal}
                              onChange={(e) => setEditTimeVal(e.target.value)}
                            />
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              onClick={() => {
                                const ts = new Date(editTimeVal).getTime();
                                if (Number.isFinite(ts)) {
                                  updateUsageTimestamp(r.id, ts);
                                  setEditingTimeId(null);
                                }
                              }}
                            >
                              保存时间
                            </button>
                          </div>
                        )}
                      </div>

                      <div style={{ display: 'flex', gap: 4 }}>
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          title="只修改发生时间，不重复增减次数"
                          onClick={() => {
                            const d = new Date(r.occurredAt);
                            const localIso = new Date(d.getTime() - d.getTimezoneOffset() * 60000)
                              .toISOString()
                              .slice(0, 16);
                            setEditTimeVal(localIso);
                            setEditingTimeId(editingTimeId === r.id ? null : r.id);
                          }}
                        >
                          <Clock size={12} /> 改时间
                        </button>
                        {!isUndone && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            title="抵消本次增减并保留撤销痕迹"
                            onClick={() => undoGoodsUsage(r.id)}
                          >
                            <RotateCcw size={12} /> 撤销
                          </button>
                        )}
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 28, height: 28 }}
                          title={
                            isUndone
                              ? '删除已撤销记录（不会再次抵扣次数）'
                              : '彻底删除并抵消该记录对次数的影响'
                          }
                          onClick={() => deleteGoodsUsage(r.id)}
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
        </div>
      </div>
    </div>
  );
};

/* ---------------- 3. Goods Exhibition Detail Card Modal ---------------- */
export const GoodsDetailCardModal: React.FC<{
  item: GoodsItem;
  categoryTitle: string;
  onEdit: () => void;
  onShare: () => void;
  onOpenUsage: () => void;
  onClose: () => void;
}> = ({ item, categoryTitle, onEdit, onShare, onOpenUsage, onClose }) => {
  const { settings } = useWorkbench();
  const m = computeGoodsMetrics(item, settings);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span className="badge badge-xu">{categoryTitle}</span>
          <button className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div className="modal-body" style={{ textAlign: 'center', padding: '24px 26px' }}>
          <div
            style={{
              height: 160,
              borderRadius: 16,
              background: 'var(--bg-subtle)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 18,
              padding: 20,
            }}
          >
            <img
              src={resolveIconUrl(item.iconName)}
              alt={item.name}
              style={{ maxHeight: '100%', maxWidth: '100%', objectFit: 'contain' }}
            />
          </div>

          <h3 className="serif" style={{ margin: '0 0 6px', fontSize: 21 }}>
            {item.name}
          </h3>
          <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 16 }}>
            购入于 {item.purchaseDate} · 已陪伴{' '}
            {formatCompanionDuration(m.companionDays, settings.formatDaysAsYMD)}
            {m.isRetired ? ` · 已退役` : ''}
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: 10,
              textAlign: 'left',
              marginBottom: 16,
            }}
          >
            <div className="stat-card" style={{ padding: 12 }}>
              <span className="stat-label">账面净成本</span>
              <span className="stat-value tabular" style={{ fontSize: 18 }}>
                {formatMoney(m.displayNetCost, item.currency)}
              </span>
              {item.price !== m.displayNetCost && (
                <span className="stat-sub">原价 {formatMoney(item.price, item.currency)}</span>
              )}
            </div>
            <div className="stat-card" style={{ padding: 12 }}>
              <span className="stat-label">日均持有成本</span>
              <span className="stat-value tabular" style={{ fontSize: 18 }}>
                {formatMoney(m.dailyCost, item.currency)}/天
              </span>
              {m.perUseCost != null && (
                <span className="stat-sub">
                  次均 {formatMoney(m.perUseCost, item.currency)} ({item.useCount}次)
                </span>
              )}
            </div>
          </div>

          {item.tags.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'center', marginBottom: 12 }}>
              {item.tags.map((t) => (
                <span key={t} className="pill-chip">
                  <Tag size={11} /> {t}
                </span>
              ))}
            </div>
          )}

          {item.remarks && (
            <p
              style={{
                fontSize: 13,
                color: 'var(--text-secondary)',
                background: 'var(--bg-subtle)',
                padding: '10px 14px',
                borderRadius: 10,
                textAlign: 'left',
              }}
            >
              {item.remarks}
            </p>
          )}
        </div>
        <div className="modal-footer" style={{ justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-sm" onClick={onEdit}>
              <Edit3 size={13} /> 编辑资料
            </button>
            {item.useCount != null && (
              <button type="button" className="btn btn-sm" onClick={onOpenUsage}>
                <Layers size={13} /> 次数打卡
              </button>
            )}
          </div>
          <button type="button" className="btn btn-sm btn-primary" onClick={onShare}>
            <Share2 size={13} /> 生成分享卡片
          </button>
        </div>
      </div>
    </div>
  );
};
