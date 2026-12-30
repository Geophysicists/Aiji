import React, { useState } from 'react';
import { AlertCircle, LogIn, Play, UserPlus, X } from 'lucide-react';
import { useWorkbench } from '../store/WorkbenchContext';

interface Props {
  onOpenRegister: () => void;
  onOpenLogin: () => void;
}

export const GuestEditPromptModal: React.FC<Props> = ({ onOpenRegister, onOpenLogin }) => {
  const {
    guestEditPromptOpen,
    dismissGuestEditPrompt,
    authConfig,
    loginTrialAccount,
  } = useWorkbench();

  const [loggingTrial, setLoggingTrial] = useState(false);

  if (!guestEditPromptOpen) return null;

  const trialEnabled = authConfig.trialEnabled !== false;
  const trialUser = authConfig.trialUsername || 'demo';
  const trialPass = authConfig.trialPassword || 'demo123456';

  const handleTrialClick = async () => {
    setLoggingTrial(true);
    try {
      await loginTrialAccount();
    } catch {
      // toast handled in context
    } finally {
      setLoggingTrial(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      style={{ zIndex: 1400 }}
      onClick={dismissGuestEditPrompt}
    >
      <div
        className="modal-panel"
        style={{ maxWidth: 460 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <AlertCircle size={19} color="var(--color-fou)" />
            <h3 style={{ margin: 0 }}>未登录账户操作提醒</h3>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={dismissGuestEditPrompt}
            aria-label="关闭提醒"
          >
            <X size={16} />
          </button>
        </div>

        <div
          className="modal-body"
          style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
        >
          <div
            style={{
              padding: '12px 14px',
              borderRadius: 10,
              background: 'rgba(220, 38, 38, 0.08)',
              border: '1px solid rgba(220, 38, 38, 0.24)',
              fontSize: 13.5,
              lineHeight: 1.65,
              color: 'var(--text-primary)',
            }}
          >
            <strong>目前未登录账户，修改数据无法保存。</strong>
            <br />
            请注册个人账户使用（数据独立加密保存至云端数据库），或者登录下方非管理员试用账号体验完整读写功能。
          </div>

          {trialEnabled && (
            <div
              className="surface-card"
              style={{
                padding: '12px 14px',
                background: 'var(--bg-subtle)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 6,
                }}
              >
                <span style={{ fontWeight: 650, fontSize: 13 }}>
                  公开体验试用账号
                </span>
                <span className="badge badge-neutral">普通用户 · 非管理员权限</span>
              </div>
              <div
                className="tabular"
                style={{
                  fontSize: 12.5,
                  color: 'var(--text-secondary)',
                  display: 'flex',
                  gap: 16,
                  flexWrap: 'wrap',
                }}
              >
                <span>
                  账号：<code>{trialUser}</code>
                </span>
                <span>
                  密码：<code>{trialPass}</code>
                </span>
              </div>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 9, marginTop: 2 }}>
            {authConfig.allowRegistration && (
              <button
                type="button"
                className="btn btn-primary"
                style={{ justifyContent: 'center' }}
                onClick={() => {
                  dismissGuestEditPrompt();
                  onOpenRegister();
                }}
              >
                <UserPlus size={15} /> 注册个人账户使用
              </button>
            )}

            {trialEnabled && (
              <button
                type="button"
                className="btn"
                style={{
                  justifyContent: 'center',
                  borderColor: 'var(--accent-primary)',
                  color: 'var(--accent-primary)',
                  fontWeight: 600,
                }}
                disabled={loggingTrial}
                onClick={handleTrialClick}
              >
                <Play size={14} />{' '}
                {loggingTrial
                  ? '正在登录试用账号...'
                  : `一键登录试用账号体验 (@${trialUser})`}
              </button>
            )}

            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn"
                style={{ flex: 1, justifyContent: 'center' }}
                onClick={() => {
                  dismissGuestEditPrompt();
                  onOpenLogin();
                }}
              >
                <LogIn size={14} /> 登录已有账户
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                style={{ flex: 1, justifyContent: 'center' }}
                onClick={dismissGuestEditPrompt}
              >
                继续只读浏览
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
