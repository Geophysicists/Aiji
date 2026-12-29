import React from 'react';
import {
  Clock,
  CreditCard,
  Heart,
  Landmark,
  PackagePlus,
  ScanLine,
  Snowflake,
  Sprout,
  Wallet,
  X,
} from 'lucide-react';

export type QuickActionType =
  | 'manual_goods'
  | 'ocr_goods'
  | 'new_wealth'
  | 'new_sub'
  | 'value_record'
  | 'cooling'
  | 'seed'
  | 'time'
  | 'mood';

interface Props {
  onSelect: (action: QuickActionType) => void;
  onClose: () => void;
}

const ACTIONS: Array<{
  id: QuickActionType;
  title: string;
  desc: string;
  icon: React.ReactNode;
}> = [
  {
    id: 'manual_goods',
    title: '手动录入物品',
    desc: '记录在用器物，自动核算陪伴天数与日均/次均成本',
    icon: <PackagePlus size={20} />,
  },
  {
    id: 'ocr_goods',
    title: '订单截图识图添加',
    desc: '端侧 OCR 批量提取电商订单商品名、实付价与日期',
    icon: <ScanLine size={20} />,
  },
  {
    id: 'new_wealth',
    title: '新增财富 / 信用 / 贷款账户',
    desc: '统一管理理财资金、信用卡与房贷分期，还款打卡自动同步账本',
    icon: <Landmark size={20} />,
  },
  {
    id: 'new_sub',
    title: '新增周期订阅 / 买断',
    desc: '管理月付/年付会员、试用提醒及一次性永久买断软件',
    icon: <CreditCard size={20} />,
  },
  {
    id: 'value_record',
    title: '价值记账 (值/需/耗 · 主/复/偶)',
    desc: '记录日常收支与价值属性，支持独立筛选日常支出与还贷支出',
    icon: <Wallet size={20} />,
  },
  {
    id: 'cooling',
    title: '购物冷静池',
    desc: '先冻结冲动消费 3h / 24h / 72h，让头脑恢复理性',
    icon: <Snowflake size={20} />,
  },
  {
    id: 'seed',
    title: '种草清单',
    desc: '收藏心动好物与渠道链接，从容评估真实需求',
    icon: <Sprout size={20} />,
  },
  {
    id: 'time',
    title: '时间切片记录',
    desc: '记录专注或休闲时段属于「值·投资」「需·恢复」还是「耗·虚度」',
    icon: <Clock size={20} />,
  },
  {
    id: 'mood',
    title: '情绪与瞬间感悟',
    desc: '美好时刻「珍藏心底」，烦闷琐事一键「粉碎封存」',
    icon: <Heart size={20} />,
  },
];

export const QuickAddCommandModal: React.FC<Props> = ({ onSelect, onClose }) => {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" style={{ maxWidth: 640 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h3>✨ Ai 记 · 快速新建记录</h3>
            <div className="desktop-only" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              快捷键 Ctrl / ⌘ + K 可随时呼出此快速记录面板
            </div>
          </div>
          <button className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div
          className="modal-body"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
            gap: 10,
          }}
        >
          {ACTIONS.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => {
                onSelect(a.id);
                onClose();
              }}
              style={{
                padding: '14px 16px',
                borderRadius: 12,
                border: '1px solid var(--border-subtle)',
                background: 'var(--bg-subtle)',
                display: 'flex',
                alignItems: 'flex-start',
                gap: 12,
                textAlign: 'left',
                transition: 'transform 0.12s ease, background 0.12s ease',
              }}
            >
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 10,
                  background: 'var(--bg-surface)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  border: '1px solid var(--border-subtle)',
                }}
              >
                {a.icon}
              </div>
              <div>
                <div style={{ fontWeight: 650, fontSize: 14 }}>{a.title}</div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                  {a.desc}
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
