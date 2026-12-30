import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCheck,
  FileText,
  ScanLine,
  Sparkles,
  Trash2,
  Upload,
  X,
  ZoomIn,
} from 'lucide-react';
import { useWorkbench } from '../store/WorkbenchContext';
import { todayISO } from '../utils/calculators';

interface StagedOcrItem {
  tempId: string;
  name: string;
  price: string;
  purchaseDate: string;
  categoryId: number;
  iconName: string;
  sourceLabel: string;
  previewImageUrl?: string;
}

interface Props {
  onClose: () => void;
}

function parseOrderTextToItems(rawText: string, sourceLabel: string, previewUrl?: string): StagedOcrItem[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 2);

  // Extract order date if present
  let detectedDate = todayISO();
  const dateMatch = rawText.match(/(20\d{2})[-./年](\d{1,2})[-./月](\d{1,2})/);
  if (dateMatch) {
    detectedDate = `${dateMatch[1]}-${dateMatch[2].padStart(2, '0')}-${dateMatch[3].padStart(2, '0')}`;
  }

  const noiseKeywords = [
    '订单编号',
    '交易号',
    '创建时间',
    '付款时间',
    '发货时间',
    '运费',
    '优惠券',
    '满减',
    '红包抵扣',
    '收货地址',
    '合计',
    '实付款',
    '物流',
    '复制',
    '联系卖家',
    '退款',
  ];

  const extracted: StagedOcrItem[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (noiseKeywords.some((kw) => line.startsWith(kw))) continue;

    // Pattern: Title + ¥123.45 on same line OR Title followed by price on next line
    const inlineMatch = line.match(/^(.{2,38}?)\s*[¥￥$]\s*(\d+(?:,\d{3})*(?:\.\d{1,2})?)/);
    if (inlineMatch) {
      const title = inlineMatch[1].replace(/[|:：]+$/, '').trim();
      const price = inlineMatch[2].replace(/,/g, '');
      if (title.length >= 2 && !noiseKeywords.some((kw) => title.includes(kw))) {
        extracted.push({
          tempId: `${Date.now()}_${Math.random()}`,
          name: title,
          price,
          purchaseDate: detectedDate,
          categoryId: 1,
          iconName: 'basic_1.png',
          sourceLabel,
          previewImageUrl: previewUrl,
        });
        continue;
      }
    }

    if (i + 1 < lines.length && line.length >= 3 && line.length <= 42 && !/[¥￥$\d]{4,}/.test(line)) {
      const nextPrice = lines[i + 1].match(/^(?:实付|单价|价格)?\s*[:：]?\s*[¥￥$]\s*(\d+(?:,\d{3})*(?:\.\d{1,2})?)/);
      if (nextPrice) {
        extracted.push({
          tempId: `${Date.now()}_${Math.random()}`,
          name: line,
          price: nextPrice[1].replace(/,/g, ''),
          purchaseDate: detectedDate,
          categoryId: 1,
          iconName: 'basic_1.png',
          sourceLabel,
          previewImageUrl: previewUrl,
        });
        i += 1;
      }
    }
  }

  if (extracted.length === 0) {
    // Fallback: grab standalone实付 price and first meaningful line
    const anyPrice = rawText.match(/[¥￥$]\s*(\d+(?:\.\d{1,2})?)/);
    const firstClean = lines.find((l) => !noiseKeywords.some((kw) => l.includes(kw))) || '待核对订单商品';
    extracted.push({
      tempId: `${Date.now()}_${Math.random()}`,
      name: firstClean.slice(0, 36),
      price: anyPrice ? anyPrice[1] : '0',
      purchaseDate: detectedDate,
      categoryId: 1,
      iconName: 'basic_1.png',
      sourceLabel,
      previewImageUrl: previewUrl,
    });
  }

  return extracted;
}

export const OcrImportModal: React.FC<Props> = ({ onClose }) => {
  const { goodsCategories, isAuthenticated, saveGoods, notify } = useWorkbench();
  const [staged, setStaged] = useState<StagedOcrItem[]>([]);
  const [scanning, setScanning] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [manualPasteText, setManualPasteText] = useState('');
  const [zoomedImage, setZoomedImage] = useState<string | null>(null);

  const handleImageFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    setScanning(true);
    try {
      const Tesseract = await import('tesseract.js');
      for (let idx = 0; idx < files.length; idx++) {
        const file = files[idx];
        setProgressText(`正在端侧 OCR 识别第 ${idx + 1} / ${files.length} 张订单截图 (${file.name})...`);
        const previewUrl = URL.createObjectURL(file);
        try {
          const result = await Tesseract.recognize(file, 'chi_sim+eng');
          const parsed = parseOrderTextToItems(result.data.text || '', file.name, previewUrl);
          setStaged((prev) => [...prev, ...parsed]);
        } catch {
          setStaged((prev) => [
            ...prev,
            {
              tempId: `${Date.now()}_${idx}`,
              name: file.name.replace(/\.[^.]+$/, ''),
              price: '0',
              purchaseDate: todayISO(),
              categoryId: 1,
              iconName: 'basic_1.png',
              sourceLabel: `${file.name} (请对照原图核对金额)`,
              previewImageUrl: previewUrl,
            },
          ]);
        }
      }
      notify(`订单扫描完成，请核对实付金额与日期后确认入库`);
    } finally {
      setScanning(false);
      setProgressText('');
    }
  };

  const loadSampleOrders = () => {
    const sampleBatch: StagedOcrItem[] = [
      {
        tempId: `demo_1_${Date.now()}`,
        name: 'Logitech MX Master 3S 无线鼠标',
        price: '549.00',
        purchaseDate: '2026-11-11',
        categoryId: 1,
        iconName: 'digital_38.png',
        sourceLabel: '示例订单 #1 · 京东自营双十一实付单（满减后）',
      },
      {
        tempId: `demo_2_${Date.now()}`,
        name: 'AeroPress 爱乐压便携咖啡手冲壶',
        price: '238.00',
        purchaseDate: '2026-11-11',
        categoryId: 2,
        iconName: 'kitchen_3.png',
        sourceLabel: '示例订单 #1 · 京东自营双十一合并订单',
      },
      {
        tempId: `demo_3_${Date.now()}`,
        name: '米家屏幕挂灯 1S 护眼台灯',
        price: '179.00',
        purchaseDate: '2026-12-03',
        categoryId: 2,
        iconName: 'dianqi_12.png',
        sourceLabel: '示例订单 #2 · 淘宝订单详情截图',
      },
    ];
    setStaged((prev) => [...prev, ...sampleBatch]);
    notify('已载入 3 条多商品电商订单识图示范条目，可修改后逐条或批量入库');
  };

  const parsePastedOrderText = () => {
    if (!manualPasteText.trim()) return;
    const items = parseOrderTextToItems(manualPasteText, '文本订单粘贴提取');
    setStaged((prev) => [...prev, ...items]);
    setManualPasteText('');
    notify(`已从粘贴的订单文本提取 ${items.length} 件待确认物品`);
  };

  const updateStaged = (tempId: string, patch: Partial<StagedOcrItem>) => {
    setStaged((prev) => prev.map((it) => (it.tempId === tempId ? { ...it, ...patch } : it)));
  };

  const confirmSingle = (it: StagedOcrItem) => {
    if (!it.name.trim()) {
      notify('物品名称不能为空', 'error');
      return;
    }
    saveGoods({
      name: it.name.trim(),
      price: Math.max(0, Number(it.price) || 0),
      currency: 'CNY',
      exchangeRateToCny: 1,
      purchaseDate: it.purchaseDate || todayISO(),
      iconName: it.iconName,
      categoryId: it.categoryId,
      tags: ['识图入库'],
      surcharges: [],
      incomes: [],
      favorite: false,
      remarks: `通过订单识图录入（${it.sourceLabel}）`,
    });
    if (!isAuthenticated) return;
    setStaged((prev) => prev.filter((x) => x.tempId !== it.tempId));
  };

  const confirmAll = () => {
    const valid = staged.filter((s) => s.name.trim().length > 0);
    if (valid.length === 0) return;
    if (!isAuthenticated) {
      saveGoods({
        name: valid[0].name.trim(),
        price: Math.max(0, Number(valid[0].price) || 0),
        currency: 'CNY',
        exchangeRateToCny: 1,
        purchaseDate: valid[0].purchaseDate || todayISO(),
        iconName: valid[0].iconName,
        categoryId: valid[0].categoryId,
        tags: ['识图入库'],
        surcharges: [],
        incomes: [],
        favorite: false,
        remarks: `通过订单识图批量录入（${valid[0].sourceLabel}）`,
      });
      return;
    }
    valid.forEach((it) => {
      saveGoods({
        name: it.name.trim(),
        price: Math.max(0, Number(it.price) || 0),
        currency: 'CNY',
        exchangeRateToCny: 1,
        purchaseDate: it.purchaseDate || todayISO(),
        iconName: it.iconName,
        categoryId: it.categoryId,
        tags: ['识图入库'],
        surcharges: [],
        incomes: [],
        favorite: false,
        remarks: `通过订单识图批量录入（${it.sourceLabel}）`,
      });
    });
    setStaged([]);
    notify(`已批量确认入库 ${valid.length} 件物品！`);
    onClose();
  };

  const handleRequestClose = () => {
    if (staged.length > 0) {
      const ok = window.confirm(`当前还有 ${staged.length} 个临时识别物品未确认入库，退出后将丢失，确定退出吗？`);
      if (!ok) return;
    }
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={handleRequestClose}>
      <div className="modal-panel wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <ScanLine size={18} />
            <h3>订单截图批量识图添加（端侧 OCR · 逐项核对后入库）</h3>
          </div>
          <button className="icon-btn" onClick={handleRequestClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div
            style={{
              padding: 16,
              borderRadius: 12,
              background: 'var(--bg-subtle)',
              border: '1px dashed var(--border-strong)',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <div>
              <div style={{ fontWeight: 600, marginBottom: 4 }}>
                支持一次选择多张淘宝 / 京东 / 拼多多 / Apple 订单截图，边识别边核对
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                请重点核对：满减/优惠券后的「实付金额」、一单多商品拆分价格、以及下单日期 vs 物流日期。
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="btn" onClick={loadSampleOrders}>
                <Sparkles size={14} /> 载入示例电商订单体验
              </button>
              <label className="btn btn-primary" style={{ cursor: 'pointer' }}>
                <Upload size={14} /> 选择一张或多张订单截图
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleImageFiles}
                  style={{ display: 'none' }}
                />
              </label>
            </div>
          </div>

          {scanning && (
            <div className="surface-card" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <ScanLine size={18} />
              <span>{progressText || '正在整理你的订单截图...'}</span>
            </div>
          )}

          {/* Quick paste e-commerce order text */}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input
              className="input-field"
              style={{ flex: '1 1 220px', minWidth: 0 }}
              value={manualPasteText}
              onChange={(e) => setManualPasteText(e.target.value)}
              placeholder="或直接粘贴电商订单文本（例如：Sony SD存储卡 128G ¥189.00 2026-10-18）快速解析..."
            />
            <button type="button" className="btn" onClick={parsePastedOrderText}>
              <FileText size={14} /> 解析订单文本
            </button>
          </div>

          {/* Staging List */}
          <div>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 6,
                marginBottom: 10,
              }}
            >
              <span style={{ fontWeight: 600 }}>
                待确认入库列表 ({staged.length} 件)
              </span>
              {staged.length > 0 && (
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  <AlertCircle size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                  核对实付价与日期无误后请点击确认入库
                </span>
              )}
            </div>

            {staged.length === 0 ? (
              <div
                style={{
                  padding: '32px 16px',
                  textAlign: 'center',
                  color: 'var(--text-muted)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 12,
                }}
              >
                识别到的物品会陆续出现在这里，无需等待全部图片识别完成即可编辑与确认。
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {staged.map((it) => (
                  <div
                    key={it.tempId}
                    className="surface-card ocr-staged-grid"
                    style={{ padding: '12px 14px' }}
                  >
                    <div className="ocr-col-full">
                      <input
                        className="input-field"
                        style={{ width: '100%', fontWeight: 600 }}
                        value={it.name}
                        onChange={(e) => updateStaged(it.tempId, { name: e.target.value })}
                        placeholder="商品名称"
                      />
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                        {it.sourceLabel}
                        {it.previewImageUrl && (
                          <button
                            type="button"
                            className="btn-ghost"
                            style={{
                              border: 'none',
                              fontSize: 11,
                              marginLeft: 6,
                              textDecoration: 'underline',
                            }}
                            onClick={() => setZoomedImage(it.previewImageUrl!)}
                          >
                            <ZoomIn size={11} /> 放大查看原图
                          </button>
                        )}
                      </div>
                    </div>

                    <input
                      type="number"
                      step="0.01"
                      className="input-field tabular"
                      value={it.price}
                      onChange={(e) => updateStaged(it.tempId, { price: e.target.value })}
                      placeholder="实付金额"
                    />

                    <input
                      type="date"
                      className="input-field tabular"
                      value={it.purchaseDate}
                      onChange={(e) => updateStaged(it.tempId, { purchaseDate: e.target.value })}
                    />

                    <select
                      className="select-field"
                      value={it.categoryId}
                      onChange={(e) =>
                        updateStaged(it.tempId, { categoryId: Number(e.target.value) })
                      }
                    >
                      <option value={0}>未分类</option>
                      {goodsCategories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title}
                        </option>
                      ))}
                    </select>

                    <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => confirmSingle(it)}
                        title="确认加入物品"
                      >
                        <Check size={13} /> 入库
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 30, height: 30 }}
                        onClick={() =>
                          setStaged((prev) => prev.filter((x) => x.tempId !== it.tempId))
                        }
                        title="移除此条结果"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn" onClick={handleRequestClose}>
            关闭
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={staged.length === 0}
            onClick={confirmAll}
          >
            <CheckCheck size={15} /> 批量确认入库 ({staged.length})
          </button>
        </div>
      </div>

      {zoomedImage && (
        <div
          className="modal-backdrop"
          style={{ zIndex: 140 }}
          onClick={() => setZoomedImage(null)}
        >
          <img
            src={zoomedImage}
            alt="订单原图放大核对"
            style={{ maxWidth: '90vw', maxHeight: '88vh', borderRadius: 12 }}
          />
        </div>
      )}
    </div>
  );
};
