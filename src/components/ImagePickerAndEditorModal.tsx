import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  FlipHorizontal,
  Globe,
  Image as ImageIcon,
  RotateCw,
  Scissors,
  Search,
  Sparkles,
  Store,
  Upload,
  X,
} from 'lucide-react';
import { BUILTIN_ICON_GROUPS, resolveIconUrl } from '../data/iconCatalog';
import { aijiApi } from '../services/apiClient';

interface Props {
  initialIcon: string;
  defaultQuery?: string;
  mode?: 'goods' | 'subscription';
  onSelect: (iconRef: string) => void;
  onClose: () => void;
}

interface AppStoreHit {
  trackId: number;
  trackName: string;
  sellerName: string;
  artworkUrl512?: string;
  artworkUrl100: string;
}

const BRAND_PRESETS = [
  { brand: 'Apple', model: 'MacBook Pro / Air', icon: 'basic_1.png', cat: '电脑' },
  { brand: 'Apple', model: 'iPhone Pro 系列', icon: 'digital_1.png', cat: '手机' },
  { brand: 'Apple', model: 'iPad Pro / Air', icon: 'digital_14.png', cat: '平板' },
  { brand: 'Apple', model: 'Apple Watch Ultra', icon: 'jewelry_3.png', cat: '穿戴' },
  { brand: 'Sony', model: 'WH-1000XM5 头戴降噪', icon: 'digital_12.png', cat: '音频' },
  { brand: 'Ricoh / Fujifilm', model: '微单 / 街拍旁轴相机', icon: 'digital_8.png', cat: '相机' },
  { brand: 'DJI 大疆', model: '航拍无人机 / 云台', icon: 'digital_22.png', cat: '无人机' },
  { brand: 'Nintendo', model: 'Switch 掌机 / 手柄', icon: 'toys_8.png', cat: '游戏' },
  { brand: 'Dyson', model: '高速吹风机 / 吸尘器', icon: 'dianqi_9.png', cat: '家电' },
  { brand: 'Herman Miller', model: 'Aeron / Embody 工学椅', icon: 'furniture_3.png', cat: '家具' },
  { brand: 'DeLonghi', model: '半自动意式咖啡机', icon: 'kitchen_1.png', cat: '餐厨' },
  { brand: ' Brompton / 公路车', model: '折叠自行车 / 骑行通勤', icon: 'traffic_5.png', cat: '出行' },
];

const FILTERS = [
  { id: 'none', label: '无滤镜', css: 'none' },
  { id: 'clarendon', label: '克拉伦登', css: 'contrast(1.18) saturate(1.22)' },
  { id: 'juno', label: '朱诺暖调', css: 'sepia(0.14) contrast(1.12) saturate(1.25)' },
  { id: 'walden', label: '瓦尔登', css: 'brightness(1.06) sepia(0.18) saturate(0.92)' },
  { id: 'crema', label: '克雷玛', css: 'sepia(0.22) contrast(0.95) brightness(1.04)' },
  { id: 'inkwell', label: '墨水井黑白', css: 'grayscale(1) contrast(1.18)' },
];

export const ImagePickerAndEditorModal: React.FC<Props> = ({
  initialIcon,
  defaultQuery = '',
  mode = 'goods',
  onSelect,
  onClose,
}) => {
  const [tab, setTab] = useState<'builtin' | 'appstore' | 'brand' | 'upload'>(
    mode === 'subscription' ? 'appstore' : 'builtin'
  );
  const [activeGroup, setActiveGroup] = useState(BUILTIN_ICON_GROUPS[0].id);
  const [selectedRef, setSelectedRef] = useState(initialIcon || 'basic_1.png');

  // App Store Search
  const [appQuery, setAppQuery] = useState(defaultQuery);
  const [appRegion, setAppRegion] = useState<'cn' | 'us'>('cn');
  const [appResults, setAppResults] = useState<AppStoreHit[]>([]);
  const [appLoading, setAppLoading] = useState(false);

  // Iconify Search
  const [iconifyQuery, setIconifyQuery] = useState(defaultQuery || 'laptop');
  const [iconifyHits, setIconifyHits] = useState<string[]>([]);
  const [brandFilter, setBrandFilter] = useState('');

  // Upload & Smart Image Studio
  const [rawImageSrc, setRawImageSrc] = useState<string | null>(
    initialIcon?.startsWith('data:') ? initialIcon : null
  );
  const [rotation, setRotation] = useState(0);
  const [flipH, setFlipH] = useState(false);
  const [squareCrop, setSquareCrop] = useState(true);
  const [filterId, setFilterId] = useState('none');
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [removeBgTolerance, setRemoveBgTolerance] = useState(0); // 0 = off, >0 = smart bg cutout
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const searchAppStore = async (q: string, region: 'cn' | 'us') => {
    const term = q.trim();
    if (!term) return;
    setAppLoading(true);
    try {
      const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=software&country=${region}&limit=18`;
      const res = await fetch(url);
      const data = await res.json();
      setAppResults(data.results || []);
    } catch {
      setAppResults([]);
    } finally {
      setAppLoading(false);
    }
  };

  const searchIconify = async (q: string) => {
    const term = q.trim();
    if (!term) return;
    try {
      const res = await fetch(`https://api.iconify.design/search?query=${encodeURIComponent(term)}&limit=24`);
      const data = await res.json();
      setIconifyHits(data.icons || []);
    } catch {
      setIconifyHits([]);
    }
  };

  useEffect(() => {
    if (tab === 'appstore' && appQuery.trim()) {
      searchAppStore(appQuery, appRegion);
    }
  }, [tab, appRegion]);

  useEffect(() => {
    if (tab === 'brand' && iconifyHits.length === 0) {
      searchIconify(iconifyQuery || 'device');
    }
  }, [tab]);

  // Render Smart Image Studio Canvas whenever edits change
  useEffect(() => {
    if (!rawImageSrc || !canvasRef.current) return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const outSize = 360;
      const ratio = img.width / Math.max(1, img.height);
      const w = squareCrop ? outSize : ratio >= 1 ? outSize : Math.round(outSize * ratio);
      const h = squareCrop ? outSize : ratio >= 1 ? Math.round(outSize / ratio) : outSize;
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.clearRect(0, 0, w, h);
      ctx.save();
      const filterObj = FILTERS.find((f) => f.id === filterId);
      const baseCss = filterObj && filterObj.id !== 'none' ? filterObj.css : '';
      ctx.filter = `${baseCss} brightness(${brightness}%) contrast(${contrast}%)`.trim();

      ctx.translate(w / 2, h / 2);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.scale(flipH ? -1 : 1, 1);

      if (squareCrop) {
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, -w / 2, -h / 2, w, h);
      } else {
        ctx.drawImage(img, -w / 2, -h / 2, w, h);
      }
      ctx.restore();

      // Client-side Smart Salient Background Removal (edge corner chroma sampling)
      if (removeBgTolerance > 0) {
        const imgData = ctx.getImageData(0, 0, w, h);
        const px = imgData.data;
        const corners = [
          0,
          (w - 1) * 4,
          (h - 1) * w * 4,
          ((h - 1) * w + (w - 1)) * 4,
        ];
        let rBg = 0,
          gBg = 0,
          bBg = 0;
        corners.forEach((idx) => {
          rBg += px[idx];
          gBg += px[idx + 1];
          bBg += px[idx + 2];
        });
        rBg /= 4;
        gBg /= 4;
        bBg /= 4;

        const thresh = removeBgTolerance;
        for (let i = 0; i < px.length; i += 4) {
          const dr = px[i] - rBg;
          const dg = px[i + 1] - gBg;
          const db = px[i + 2] - bBg;
          const dist = Math.sqrt(dr * dr + dg * dg + db * db);
          if (dist < thresh) {
            px[i + 3] = 0;
          } else if (dist < thresh + 18) {
            px[i + 3] = Math.round(((dist - thresh) / 18) * px[i + 3]);
          }
        }
        ctx.putImageData(imgData, 0, 0);
      }

      setSelectedRef(canvas.toDataURL('image/png'));
    };
    img.src = rawImageSrc;
  }, [rawImageSrc, rotation, flipH, squareCrop, filterId, brightness, contrast, removeBgTolerance]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setRawImageSrc(reader.result);
        setTab('upload');
      }
    };
    reader.readAsDataURL(file);
  };

  const currentGroup = BUILTIN_ICON_GROUPS.find((g) => g.id === activeGroup) || BUILTIN_ICON_GROUPS[0];

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <ImageIcon size={18} />
            <h3>选择图标与智能图片工作坊</h3>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="关闭">
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              marginBottom: 16,
            }}
          >
            <div className="segmented-bar">
              <button
                type="button"
                className={`segmented-tab ${tab === 'builtin' ? 'active' : ''}`}
                onClick={() => setTab('builtin')}
              >
                <Sparkles size={14} /> 内置插画库 (605)
              </button>
              <button
                type="button"
                className={`segmented-tab ${tab === 'appstore' ? 'active' : ''}`}
                onClick={() => setTab('appstore')}
              >
                <Store size={14} /> App 应用图标
              </button>
              <button
                type="button"
                className={`segmented-tab ${tab === 'brand' ? 'active' : ''}`}
                onClick={() => setTab('brand')}
              >
                <Globe size={14} /> 品牌与矢量搜索
              </button>
              <button
                type="button"
                className={`segmented-tab ${tab === 'upload' ? 'active' : ''}`}
                onClick={() => setTab('upload')}
              >
                <Scissors size={14} /> 本地上传 & 智能抠图
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>当前预览：</span>
              <div className="goods-thumb" style={{ width: 42, height: 42, cursor: 'default' }}>
                <img src={resolveIconUrl(selectedRef)} alt="当前已选图标" />
              </div>
            </div>
          </div>

          {tab === 'builtin' && (
            <div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
                {BUILTIN_ICON_GROUPS.map((grp) => (
                  <button
                    key={grp.id}
                    type="button"
                    className={`pill-chip ${activeGroup === grp.id ? 'active' : ''}`}
                    onClick={() => setActiveGroup(grp.id)}
                  >
                    {grp.label} ({grp.icons.length})
                  </button>
                ))}
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(66px, 1fr))',
                  gap: 10,
                  maxHeight: 350,
                  overflowY: 'auto',
                  padding: 4,
                }}
              >
                {currentGroup.icons.map((iconFile) => {
                  const isSel = selectedRef === iconFile;
                  return (
                    <button
                      key={iconFile}
                      type="button"
                      onClick={() => setSelectedRef(iconFile)}
                      style={{
                        padding: 10,
                        borderRadius: 12,
                        border: isSel
                          ? '2px solid var(--accent-primary)'
                          : '1px solid var(--border-subtle)',
                        background: isSel ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        aspectRatio: '1 / 1',
                      }}
                    >
                      <img
                        src={resolveIconUrl(iconFile)}
                        alt={iconFile}
                        loading="lazy"
                        style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'appstore' && (
            <div>
              <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
                <input
                  className="input-field"
                  style={{ flex: 1, minWidth: 220 }}
                  value={appQuery}
                  onChange={(e) => setAppQuery(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && searchAppStore(appQuery, appRegion)}
                  placeholder="输入应用名称搜索官方图标，如 ChatGPT、Notion、网易云音乐..."
                />
                <select
                  className="select-field"
                  value={appRegion}
                  onChange={(e) => setAppRegion(e.target.value as 'cn' | 'us')}
                >
                  <option value="cn">中国区 App Store</option>
                  <option value="us">美国区 App Store</option>
                </select>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => searchAppStore(appQuery, appRegion)}
                >
                  <Search size={14} /> 搜索官方图标
                </button>
              </div>
              {appLoading ? (
                <p style={{ color: 'var(--text-muted)', padding: 24, textAlign: 'center' }}>
                  正在从 App Store 检索高清官方图标...
                </p>
              ) : appResults.length === 0 ? (
                <p style={{ color: 'var(--text-muted)', padding: 24, textAlign: 'center' }}>
                  输入软件中英文名点击搜索；中文搜不到时可切换「美国区」并用英文名试试。
                </p>
              ) : (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(145px, 1fr))',
                    gap: 10,
                    maxHeight: 350,
                    overflowY: 'auto',
                  }}
                >
                  {appResults.map((hit) => {
                    const url = hit.artworkUrl512 || hit.artworkUrl100;
                    const isSel = selectedRef === url;
                    return (
                      <button
                        key={hit.trackId}
                        type="button"
                        onClick={() => setSelectedRef(url)}
                        style={{
                          padding: 10,
                          borderRadius: 12,
                          border: isSel
                            ? '2px solid var(--accent-primary)'
                            : '1px solid var(--border-subtle)',
                          background: 'var(--bg-surface)',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          gap: 8,
                          textAlign: 'center',
                        }}
                      >
                        <img
                          src={hit.artworkUrl100}
                          alt={hit.trackName}
                          style={{ width: 52, height: 52, borderRadius: 12 }}
                        />
                        <div
                          style={{
                            fontSize: 12,
                            fontWeight: 600,
                            maxWidth: '100%',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {hit.trackName}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'brand' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              <div>
                <div className="form-label" style={{ marginBottom: 8 }}>
                  <span>热门品牌与型号预设</span>
                  <input
                    className="input-field"
                    style={{ padding: '4px 10px', fontSize: 12 }}
                    placeholder="筛选品牌或品类..."
                    value={brandFilter}
                    onChange={(e) => setBrandFilter(e.target.value)}
                  />
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))',
                    gap: 8,
                  }}
                >
                  {BRAND_PRESETS.filter(
                    (b) =>
                      !brandFilter ||
                      b.brand.toLowerCase().includes(brandFilter.toLowerCase()) ||
                      b.model.toLowerCase().includes(brandFilter.toLowerCase()) ||
                      b.cat.includes(brandFilter)
                  ).map((b, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setSelectedRef(b.icon)}
                      style={{
                        padding: '8px 10px',
                        borderRadius: 10,
                        border:
                          selectedRef === b.icon
                            ? '2px solid var(--accent-primary)'
                            : '1px solid var(--border-subtle)',
                        background: 'var(--bg-subtle)',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        textAlign: 'left',
                      }}
                    >
                      <img
                        src={resolveIconUrl(b.icon)}
                        alt={b.model}
                        style={{ width: 34, height: 34, objectFit: 'contain' }}
                      />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          {b.brand} · {b.cat}
                        </div>
                        <div
                          style={{
                            fontSize: 12,
                            fontWeight: 600,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {b.model}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="form-label" style={{ marginBottom: 8 }}>
                  <span>Iconify 海量矢量系统图标检索（支持英文关键词，如 camera, coffee, car, book）</span>
                </div>
                <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
                  <input
                    className="input-field"
                    style={{ flex: 1 }}
                    value={iconifyQuery}
                    onChange={(e) => setIconifyQuery(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && searchIconify(iconifyQuery)}
                    placeholder="输入英文词检索，如 camera, headphone, watch, bike..."
                  />
                  <button
                    type="button"
                    className="btn"
                    onClick={() => searchIconify(iconifyQuery)}
                  >
                    <Search size={14} /> 检索矢量图标
                  </button>
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(56px, 1fr))',
                    gap: 8,
                    maxHeight: 160,
                    overflowY: 'auto',
                  }}
                >
                  {iconifyHits.map((ic) => {
                    const ref = `iconify:${ic}`;
                    return (
                      <button
                        key={ic}
                        type="button"
                        title={ic}
                        onClick={() => setSelectedRef(ref)}
                        style={{
                          padding: 10,
                          borderRadius: 10,
                          border:
                            selectedRef === ref
                              ? '2px solid var(--accent-primary)'
                              : '1px solid var(--border-subtle)',
                          background: 'var(--bg-surface)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          aspectRatio: '1/1',
                        }}
                      >
                        <img
                          src={resolveIconUrl(ref)}
                          alt={ic}
                          style={{ width: 28, height: 28 }}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {tab === 'upload' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
              <div
                style={{
                  background:
                    'repeating-conic-gradient(var(--bg-subtle) 0% 25%, var(--bg-surface) 0% 50%) 50% / 18px 18px',
                  borderRadius: 14,
                  border: '1px solid var(--border-strong)',
                  minHeight: 280,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: 16,
                  gap: 12,
                }}
              >
                {rawImageSrc ? (
                  <canvas
                    ref={canvasRef}
                    style={{ maxWidth: '100%', maxHeight: 240, borderRadius: 8 }}
                  />
                ) : (
                  <div style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                    <Upload size={28} style={{ marginBottom: 8 }} />
                    <div>上传实拍照片或纯底商品图</div>
                    <div style={{ fontSize: 12 }}>支持裁剪、旋转、经典滤镜与端侧智能抠图</div>
                  </div>
                )}
                <label className="btn btn-primary" style={{ cursor: 'pointer' }}>
                  <Upload size={14} /> 选择本地图片
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleFileUpload}
                    style={{ display: 'none' }}
                  />
                </label>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={!rawImageSrc}
                    onClick={() => setRotation((r) => (r + 90) % 360)}
                  >
                    <RotateCw size={13} /> 旋转 90°
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={!rawImageSrc}
                    onClick={() => setFlipH((f) => !f)}
                  >
                    <FlipHorizontal size={13} /> 水平翻转
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${squareCrop ? 'btn-primary' : ''}`}
                    disabled={!rawImageSrc}
                    onClick={() => setSquareCrop((s) => !s)}
                  >
                    {squareCrop ? '1:1 居中裁剪' : '保留原图比例'}
                  </button>
                </div>

                <div className="form-field">
                  <span className="form-label">
                    <span>✨ 智能主体抠图（自动剥离纯色/摄影棚背景，适合置物墙展示）</span>
                    <span className="tabular">
                      {removeBgTolerance === 0 ? '关闭' : `强度 ${removeBgTolerance}`}
                    </span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={95}
                    value={removeBgTolerance}
                    disabled={!rawImageSrc}
                    onChange={(e) => setRemoveBgTolerance(Number(e.target.value))}
                  />
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={!rawImageSrc}
                      onClick={() => setRemoveBgTolerance(42)}
                    >
                      <Scissors size={12} /> 一键智能抠图
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      disabled={!rawImageSrc || removeBgTolerance === 0}
                      onClick={() => setRemoveBgTolerance(0)}
                    >
                      还原原背景
                    </button>
                  </div>
                </div>

                <div className="form-field">
                  <span className="form-label">经典胶片滤镜</span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {FILTERS.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        disabled={!rawImageSrc}
                        className={`pill-chip ${filterId === f.id ? 'active' : ''}`}
                        onClick={() => setFilterId(f.id)}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div className="form-field">
                    <span className="form-label">
                      <span>亮度</span>
                      <span className="tabular">{brightness}%</span>
                    </span>
                    <input
                      type="range"
                      min={60}
                      max={140}
                      value={brightness}
                      disabled={!rawImageSrc}
                      onChange={(e) => setBrightness(Number(e.target.value))}
                    />
                  </div>
                  <div className="form-field">
                    <span className="form-label">
                      <span>对比度</span>
                      <span className="tabular">{contrast}%</span>
                    </span>
                    <input
                      type="range"
                      min={60}
                      max={140}
                      value={contrast}
                      disabled={!rawImageSrc}
                      onChange={(e) => setContrast(Number(e.target.value))}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={async () => {
              let finalRef = selectedRef;
              if (selectedRef.startsWith('data:image/')) {
                try {
                  const uploaded = await aijiApi.uploadImageDataUrl(selectedRef);
                  if (uploaded?.url) {
                    finalRef = uploaded.url;
                  }
                } catch {
                  // Offline fallback keeps data URL
                }
              }
              onSelect(finalRef);
              onClose();
            }}
          >
            <Check size={15} /> 确定使用该图片
          </button>
        </div>
      </div>
    </div>
  );
};
