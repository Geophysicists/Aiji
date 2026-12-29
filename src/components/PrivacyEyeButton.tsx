import React from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useWorkbench } from '../store/WorkbenchContext';

interface Props {
  showLabel?: boolean;
  size?: number;
}

export const PrivacyEyeButton: React.FC<Props> = ({ showLabel = false, size = 14 }) => {
  const { amountsHidden, toggleAmountsHidden } = useWorkbench();

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        toggleAmountsHidden();
      }}
      title={amountsHidden ? '点击显示汇总金额' : '点击隐藏汇总金额（隐私保护）'}
      aria-label={amountsHidden ? '显示金额' : '隐藏金额'}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
        padding: showLabel ? '3px 8px' : '3px 5px',
        borderRadius: 6,
        border: '1px solid transparent',
        background: amountsHidden ? 'var(--bg-subtle)' : 'transparent',
        color: amountsHidden ? 'var(--accent-primary)' : 'var(--text-muted)',
        cursor: 'pointer',
        fontSize: 11.5,
        lineHeight: 1,
        transition: 'all 0.15s ease',
      }}
    >
      {amountsHidden ? <EyeOff size={size} /> : <Eye size={size} />}
      {showLabel && <span>{amountsHidden ? '已隐藏' : '隐藏金额'}</span>}
    </button>
  );
};
