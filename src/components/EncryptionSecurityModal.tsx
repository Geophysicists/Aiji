import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  X,
} from 'lucide-react';
import { DrillIntervalHours, EncryptionModalTab, useWorkbench } from '../store/WorkbenchContext';

const DRILL_OPTIONS: Array<{ value: DrillIntervalHours; label: string }> = [
  { value: 2, label: '每 2 小时提醒验证一次（高强度记忆期）' },
  { value: 12, label: '每 12 小时提醒验证一次' },
  { value: 24, label: '每 24 小时提醒验证一次（默认推荐）' },
  { value: 72, label: '每 3 天提醒验证一次' },
  { value: 168, label: '每 7 天提醒验证一次' },
];

function formatDateTime(ts?: number | null): string {
  if (!ts || ts <= 0) return '暂无记录';
  try {
    return new Date(ts).toLocaleString('zh-CN', { hour12: false });
  } catch {
    return '已记录';
  }
}

/* ============================================================================
 * 1. PROMINENT RED SCROLLING MARQUEE BAR (ACTIVE DURING SCHEME 2 E2EE)
 * ============================================================================ */
export const E2EERedMarqueeBar: React.FC = () => {
  const {
    isAuthenticated,
    encryptionStatus,
    e2eeLocked,
    triggerE2EEDrillNow,
    openEncryptionModal,
  } = useWorkbench();

  if (!isAuthenticated || encryptionStatus.mode !== 'e2ee' || e2eeLocked) {
    return null;
  }

  const warningCopy =
    '⚠️ 端到端零知识加密（方案二）开启中：你的独立加密主密码与应急恢复密钥均不保存在服务器，一旦同时遗忘，服务器管理员也无法为你解密或找回数据！请务必牢记独立主密码、妥善离线保存应急恢复密钥，并定期演练验证密码记忆。';

  return (
    <div className="e2ee-red-marquee-bar" role="status" aria-live="polite">
      <div className="e2ee-red-marquee-badge">
        <Lock size={13} />
        <span>端到端加密中</span>
      </div>
      <div className="e2ee-red-marquee-viewport">
        <div className="e2ee-red-marquee-track">
          <span>{warningCopy}</span>
          <span aria-hidden="true">{warningCopy}</span>
        </div>
      </div>
      <div className="e2ee-red-marquee-actions">
        <button
          type="button"
          className="e2ee-marquee-btn primary"
          onClick={() => triggerE2EEDrillNow()}
        >
          <KeyRound size={12} /> 立即验证密码
        </button>
        <button
          type="button"
          className="e2ee-marquee-btn"
          onClick={() => openEncryptionModal('overview')}
        >
          <Shield size={12} /> 加密安全
        </button>
      </div>
    </div>
  );
};

/* ============================================================================
 * 2. MANDATORY RECOVERY KIT & PASSWORD SAVE MODAL (FIRST ENABLE & PASSWORD CHANGE)
 * ============================================================================ */
export const E2EERecoveryKitModal: React.FC = () => {
  const { recoveryKitPrompt, currentUser, acknowledgeRecoveryKit, notify } = useWorkbench();
  const [showPwd, setShowPwd] = useState(false);
  const [confirmedSaved, setConfirmedSaved] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  useEffect(() => {
    setConfirmedSaved(false);
    setShowPwd(false);
    setCopiedField(null);
  }, [recoveryKitPrompt]);

  if (!recoveryKitPrompt) return null;

  const isInitial = recoveryKitPrompt.kind === 'initial_enable';
  const isRecoveryReset = recoveryKitPrompt.kind === 'recovery_reset';
  const uname = currentUser?.username || 'user';

  const buildKitText = () => {
    const lines = [
      '============================================================',
      'Ai 记 (Aiji) · 端到端零知识加密（方案二）离线救援凭证',
      '============================================================',
      `所属账号：@${uname}`,
      `生成/更新时间：${new Date().toLocaleString('zh-CN', { hour12: false })}`,
      `凭证类型：${
        isInitial
          ? '首次开启端到端加密（含新生成应急恢复密钥）'
          : isRecoveryReset
          ? '通过应急恢复密钥重设独立加密主密码'
          : '修改独立加密主密码'
      }`,
      '',
      `【独立加密主密码】：${recoveryKitPrompt.masterPassword}`,
    ];
    if (recoveryKitPrompt.recoveryKey) {
      lines.push(`【应急恢复密钥】：${recoveryKitPrompt.recoveryKey}`);
    } else {
      lines.push(
        '【应急恢复密钥】：（保持首次开启方案二时生成的 AIJI-RK-... 恢复密钥不变，依然长期有效，请与首次收到的邮件或离线备份一并妥善保管）'
      );
    }
    lines.push(
      '',
      '重要安全提示：',
      '1. 服务器绝不存储你的独立加密主密码与应急恢复密钥。',
      '2. 若遗忘独立加密主密码，可凭「应急恢复密钥」无损重设新主密码。',
      '3. 若同时丢失「独立加密主密码」与「应急恢复密钥」，任何人均无法恢复加密数据。',
      '============================================================'
    );
    return lines.join('\n');
  };

  const copyText = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(label);
      notify(`已复制${label}`);
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      notify('浏览器未能自动写入剪贴板，请手动选中复制或下载凭证文件', 'error');
    }
  };

  const downloadTxtKit = () => {
    const content = buildKitText();
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    a.href = url;
    a.download = `aiji_e2ee_recovery_kit_${uname}_${dateStr}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    notify('已下载离线救援凭证文本文件，请妥善保存');
  };

  return (
    <div className="modal-backdrop" style={{ zIndex: 1300 }}>
      <div className="modal-panel" style={{ maxWidth: 560 }}>
        <div className="modal-header">
          <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#b91c1c' }}>
            <ShieldAlert size={18} />
            {isInitial
              ? '请立即保存独立加密主密码与应急恢复密钥'
              : '独立加密主密码已更新 · 请立即保存最新凭证'}
          </h3>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Email Dispatch Result */}
          {isInitial ? (
            recoveryKitPrompt.emailSent ? (
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: 'rgba(22, 163, 74, 0.1)',
                  border: '1px solid rgba(22, 163, 74, 0.3)',
                  fontSize: 12.5,
                  lineHeight: 1.6,
                  display: 'flex',
                  gap: 8,
                  alignItems: 'flex-start',
                }}
              >
                <Mail size={16} color="var(--color-gui)" style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  <strong>恢复密钥备份邮件已自动发送：</strong>
                  系统已将下方首次生成的唯一「应急恢复密钥」发送至你的绑定邮箱{' '}
                  <strong>{recoveryKitPrompt.maskedEmail || '绑定邮箱'}</strong>（服务器未留存副本）。同时强烈建议再下载一份本地文件双重备份。
                </div>
              </div>
            ) : (
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: 'rgba(220, 38, 38, 0.09)',
                  border: '1px solid rgba(220, 38, 38, 0.35)',
                  fontSize: 12.5,
                  lineHeight: 1.6,
                  display: 'flex',
                  gap: 8,
                  alignItems: 'flex-start',
                }}
              >
                <AlertTriangle size={16} color="#dc2626" style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  <strong style={{ color: '#dc2626' }}>注意：未能自动发送邮箱备份！</strong>
                  <div>
                    {recoveryKitPrompt.emailError ||
                      '当前未绑定安全邮箱或站点未开启邮件服务，本弹窗关闭后将无法再次查看恢复密钥，请务必立即下载或复制保存！'}
                  </div>
                </div>
              </div>
            )
          ) : (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                background: 'rgba(217, 119, 6, 0.1)',
                border: '1px solid rgba(217, 119, 6, 0.35)',
                fontSize: 12.5,
                lineHeight: 1.6,
              }}
            >
              <strong>安全提醒：</strong>
              你的独立加密主密码已完成变更（服务器不保存密码明文）。你首次开启方案二时生成并发送到邮箱的
              <strong>「应急恢复密钥」保持不变、依然长期有效</strong>，请立即更新你的密码管理器或离线备份记录！
            </div>
          )}

          {/* Master Password Box */}
          <div
            style={{
              padding: 12,
              borderRadius: 10,
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <div style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>
              当前生效的「独立加密主密码」
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <code
                style={{
                  fontSize: 15,
                  fontWeight: 700,
                  wordBreak: 'break-all',
                  letterSpacing: showPwd ? 0.5 : 2,
                }}
              >
                {showPwd
                  ? recoveryKitPrompt.masterPassword
                  : '•'.repeat(Math.max(10, recoveryKitPrompt.masterPassword.length))}
              </code>
              <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setShowPwd((v) => !v)}
                  title={showPwd ? '隐藏主密码' : '显示主密码核对'}
                >
                  {showPwd ? <EyeOff size={13} /> : <Eye size={13} />}
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => copyText('独立加密主密码', recoveryKitPrompt.masterPassword)}
                >
                  {copiedField === '独立加密主密码' ? <Check size={13} /> : <Copy size={13} />} 复制
                </button>
              </div>
            </div>
          </div>

          {/* Recovery Key Box */}
          {recoveryKitPrompt.recoveryKey ? (
            <div
              style={{
                padding: 13,
                borderRadius: 10,
                background: '#18181b',
                color: '#fef08a',
                border: '1px solid #3f3f46',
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
                  fontSize: 12,
                  color: '#e4e4e7',
                }}
              >
                <span>
                  <strong>应急恢复密钥</strong>（遗忘独立密码时的唯一救命凭证）
                </span>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ background: '#27272a', color: '#fafafa', borderColor: '#52525b' }}
                  onClick={() => copyText('应急恢复密钥', recoveryKitPrompt.recoveryKey || '')}
                >
                  {copiedField === '应急恢复密钥' ? <Check size={13} /> : <Copy size={13} />} 复制密钥
                </button>
              </div>
              <code
                style={{
                  fontSize: 14.5,
                  fontWeight: 800,
                  letterSpacing: 1.1,
                  lineHeight: 1.5,
                  wordBreak: 'break-all',
                  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
                }}
              >
                {recoveryKitPrompt.recoveryKey}
              </code>
            </div>
          ) : (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                background: 'var(--bg-subtle)',
                border: '1px dashed var(--border-strong)',
                fontSize: 12.5,
                color: 'var(--text-secondary)',
                lineHeight: 1.6,
              }}
            >
              <strong>应急恢复密钥提醒：</strong>请确认你仍妥善保存着首次开启时生成的{' '}
              <code>AIJI-RK-...</code> 应急恢复密钥（可查阅绑定邮箱历史邮件或此前下载的离线救援文件）。
            </div>
          )}

          {/* Action Buttons: Copy All & Download TXT */}
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary"
              style={{ flex: '1 1 180px', justifyContent: 'center' }}
              onClick={downloadTxtKit}
            >
              <Download size={14} /> 下载离线救援凭证 (.txt)
            </button>
            <button
              type="button"
              className="btn"
              style={{ flex: '1 1 160px', justifyContent: 'center' }}
              onClick={() => copyText('完整加密救援凭证', buildKitText())}
            >
              <Copy size={14} /> 一键复制全部凭证
            </button>
          </div>

          <label
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 8,
              padding: '10px 12px',
              borderRadius: 10,
              background: 'rgba(220, 38, 38, 0.06)',
              border: '1px solid rgba(220, 38, 38, 0.25)',
              cursor: 'pointer',
              fontSize: 12.5,
              lineHeight: 1.55,
            }}
          >
            <input
              type="checkbox"
              checked={confirmedSaved}
              onChange={(e) => setConfirmedSaved(e.target.checked)}
              style={{ marginTop: 3 }}
            />
            <span>
              <strong>我已将独立加密主密码与应急恢复密钥妥善离线保存</strong>
              ，知晓服务器不留存任何密钥副本，若同时遗忘将无法恢复数据。
            </span>
          </label>
        </div>

        <div className="modal-footer">
          <button
            type="button"
            className="btn btn-primary"
            disabled={!confirmedSaved}
            onClick={acknowledgeRecoveryKit}
            style={{ width: '100%', justifyContent: 'center' }}
          >
            <ShieldCheck size={15} /> 我已妥善保存，继续使用工作台
          </button>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 3. FULL-SCREEN E2EE UNLOCK GATE (WHEN SESSION DEK IS NOT IN MEMORY)
 * ============================================================================ */
export const E2EEUnlockGate: React.FC = () => {
  const {
    currentUser,
    unlockE2EE,
    resetE2EEPasswordWithRecovery,
    logoutAccount,
  } = useWorkbench();

  const [useRecovery, setUseRecovery] = useState(false);
  const [masterPwd, setMasterPwd] = useState('');
  const [recoveryKeyInput, setRecoveryKeyInput] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [newPwdConfirm, setNewPwdConfirm] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await unlockE2EE(masterPwd);
      setMasterPwd('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '解锁失败，请核对独立加密主密码');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecoverySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (newPwd.length < 8) {
      setErrorMsg('新独立加密主密码长度至少需要 8 位');
      return;
    }
    if (newPwd !== newPwdConfirm) {
      setErrorMsg('两次输入的新独立加密主密码不一致');
      return;
    }
    setSubmitting(true);
    try {
      await resetE2EEPasswordWithRecovery(recoveryKeyInput, newPwd);
      setRecoveryKeyInput('');
      setNewPwd('');
      setNewPwdConfirm('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '恢复密钥校验未通过');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'var(--bg-canvas)',
        padding: 20,
      }}
    >
      <div
        className="surface-card"
        style={{
          maxWidth: 460,
          width: '100%',
          padding: 28,
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div
            style={{
              width: 42,
              height: 42,
              borderRadius: 12,
              background: 'rgba(220, 38, 38, 0.1)',
              color: '#dc2626',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Lock size={21} />
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: 17 }}>
              {useRecovery ? '使用应急恢复密钥重设主密码' : '解锁端到端加密工作台'}
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              当前账号 @{currentUser?.username} 已启用方案二（零知识端到端加密）
            </div>
          </div>
        </div>

        <div
          style={{
            padding: '10px 12px',
            borderRadius: 10,
            background: 'var(--bg-subtle)',
            fontSize: 12.5,
            color: 'var(--text-secondary)',
            lineHeight: 1.6,
          }}
        >
          数据库中的全部账本内容均为高强度端到端密文，解密密钥仅在当前浏览器页面内存中临时驻留，刷新页面后需输入独立加密主密码本地解锁。
        </div>

        {errorMsg && (
          <div
            style={{
              padding: '9px 12px',
              borderRadius: 8,
              background: 'rgba(220, 38, 38, 0.1)',
              color: '#dc2626',
              fontSize: 12.5,
              fontWeight: 600,
            }}
          >
            {errorMsg}
          </div>
        )}

        {!useRecovery ? (
          <form onSubmit={handleUnlockSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="form-field">
              <label className="form-label">独立加密主密码 *</label>
              <input
                type="password"
                className="input-field"
                value={masterPwd}
                onChange={(e) => setMasterPwd(e.target.value)}
                placeholder="请输入你的独立加密主密码"
                autoFocus
                required
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting || !masterPwd}
              style={{ justifyContent: 'center' }}
            >
              <Unlock size={15} /> {submitting ? '正在本地派生的密钥解锁...' : '立即解锁工作台'}
            </button>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 8,
                marginTop: 4,
              }}
            >
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={() => {
                  setErrorMsg(null);
                  setUseRecovery(true);
                }}
              >
                <KeyRound size={13} /> 忘记独立密码？用恢复密钥重设
              </button>
              <button type="button" className="btn btn-sm btn-ghost" onClick={logoutAccount}>
                <LogOut size={13} /> 退出账号
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleRecoverySubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="form-field">
              <label className="form-label">应急恢复密钥（检查绑定邮箱备份或救援 .txt 文件）*</label>
              <input
                className="input-field"
                value={recoveryKeyInput}
                onChange={(e) => setRecoveryKeyInput(e.target.value)}
                placeholder="AIJI-RK-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
                autoFocus
                required
              />
            </div>
            <div className="form-field">
              <label className="form-label">设置新的独立加密主密码 *（至少 8 位）</label>
              <input
                type="password"
                className="input-field"
                value={newPwd}
                onChange={(e) => setNewPwd(e.target.value)}
                minLength={8}
                required
              />
            </div>
            <div className="form-field">
              <label className="form-label">确认新的独立加密主密码 *</label>
              <input
                type="password"
                className="input-field"
                value={newPwdConfirm}
                onChange={(e) => setNewPwdConfirm(e.target.value)}
                minLength={8}
                required
              />
            </div>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting}
              style={{ justifyContent: 'center' }}
            >
              <RefreshCw size={14} /> {submitting ? '正在验证恢复密钥并重设...' : '验证恢复密钥并重设主密码'}
            </button>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => {
                setErrorMsg(null);
                setUseRecovery(false);
              }}
            >
              返回使用独立加密主密码解锁
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

/* ============================================================================
 * 4. PERIODIC MASTER-PASSWORD VERIFICATION DRILL MODAL (ANTI-FORGETTING)
 * ============================================================================ */
export const E2EEDrillModal: React.FC = () => {
  const {
    isAuthenticated,
    encryptionStatus,
    e2eeLocked,
    e2eeDrillDue,
    e2eeManualDrillOpen,
    e2eeDrillIntervalHours,
    e2eeLastVerifiedAt,
    recoveryKitPrompt,
    encryptionModalOpen,
    verifyE2EEPassword,
    snoozeE2EEDrill,
    openEncryptionModal,
  } = useWorkbench();

  const [pwd, setPwd] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const shouldOpen =
    isAuthenticated &&
    encryptionStatus.mode === 'e2ee' &&
    !e2eeLocked &&
    !recoveryKitPrompt &&
    !encryptionModalOpen &&
    (e2eeDrillDue || e2eeManualDrillOpen);

  useEffect(() => {
    if (shouldOpen) {
      setPwd('');
      setErrorMsg(null);
    }
  }, [shouldOpen]);

  if (!shouldOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await verifyE2EEPassword(pwd);
      setPwd('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '独立加密主密码不正确');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" style={{ zIndex: 1200 }}>
      <div className="modal-panel" style={{ maxWidth: 480 }}>
        <div className="modal-header">
          <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#dc2626' }}>
            <Clock size={18} /> 端到端加密 · 独立密码防遗忘定期核验
          </h3>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                background: 'rgba(220, 38, 38, 0.08)',
                border: '1px solid rgba(220, 38, 38, 0.28)',
                fontSize: 12.5,
                lineHeight: 1.65,
              }}
            >
              <strong>为什么要定期输入验证？</strong>
              <div>
                方案二采用零知识端到端加密，服务器无法代为找回密码。每隔{' '}
                <strong>
                  {e2eeDrillIntervalHours >= 24
                    ? `${e2eeDrillIntervalHours / 24} 天`
                    : `${e2eeDrillIntervalHours} 小时`}
                </strong>{' '}
                核验一次独立加密主密码（上次验证：{formatDateTime(e2eeLastVerifiedAt)}
                ），能有效强化记忆，避免长时间未输入导致遗忘而丢失数据。
              </div>
            </div>

            {errorMsg && (
              <div
                style={{
                  padding: '9px 12px',
                  borderRadius: 8,
                  background: 'rgba(220, 38, 38, 0.1)',
                  color: '#dc2626',
                  fontSize: 12.5,
                  fontWeight: 600,
                }}
              >
                {errorMsg}
              </div>
            )}

            <div className="form-field">
              <label className="form-label">请输入你的「独立加密主密码」完成本次核验 *</label>
              <input
                type="password"
                className="input-field"
                value={pwd}
                onChange={(e) => setPwd(e.target.value)}
                placeholder="输入独立加密主密码验证记忆"
                autoFocus
                required
              />
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 8,
              }}
            >
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                style={{ color: '#dc2626' }}
                onClick={() => openEncryptionModal('recovery_reset')}
              >
                <KeyRound size={13} /> 想不起来了？用应急恢复密钥重设
              </button>
              <button type="button" className="btn btn-sm btn-ghost" onClick={snoozeE2EEDrill}>
                稍后 10 分钟再提醒
              </button>
            </div>
          </div>

          <div className="modal-footer">
            <button type="submit" className="btn btn-primary" disabled={submitting || !pwd}>
              <ShieldCheck size={14} /> {submitting ? '核验中...' : '验证独立加密主密码'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* ============================================================================
 * 5. ENCRYPTION SECURITY CENTER MODAL (DUAL-SCHEME SELECTOR & KEY MANAGEMENT)
 * ============================================================================ */
export const EncryptionSecurityModal: React.FC = () => {
  const {
    isAuthenticated,
    currentUser,
    encryptionStatus,
    encryptionModalOpen,
    encryptionModalTab,
    e2eeDrillIntervalHours,
    e2eeLastVerifiedAt,
    closeEncryptionModal,
    enableE2EE,
    changeE2EEPassword,
    resetE2EEPasswordWithRecovery,
    disableE2EE,
    lockE2EE,
    setE2EEDrillIntervalHours,
    triggerE2EEDrillNow,
    refreshEncryptionStatus,
  } = useWorkbench();

  const [tab, setTab] = useState<EncryptionModalTab>(encryptionModalTab);

  // Form states
  const [enablePwd, setEnablePwd] = useState('');
  const [enablePwd2, setEnablePwd2] = useState('');
  const [enableAck, setEnableAck] = useState(false);

  const [oldPwd, setOldPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [newPwd2, setNewPwd2] = useState('');

  const [rkInput, setRkInput] = useState('');
  const [rkNewPwd, setRkNewPwd] = useState('');
  const [rkNewPwd2, setRkNewPwd2] = useState('');

  const [disablePwd, setDisablePwd] = useState('');
  const [disableAck, setDisableAck] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (encryptionModalOpen) {
      setTab(encryptionModalTab);
      setErrorMsg(null);
      setEnablePwd('');
      setEnablePwd2('');
      setEnableAck(false);
      setOldPwd('');
      setNewPwd('');
      setNewPwd2('');
      setRkInput('');
      setRkNewPwd('');
      setRkNewPwd2('');
      setDisablePwd('');
      setDisableAck(false);
      void refreshEncryptionStatus();
    }
  }, [encryptionModalOpen, encryptionModalTab, refreshEncryptionStatus]);

  if (!encryptionModalOpen) return null;

  const isE2EE = encryptionStatus.mode === 'e2ee';

  const handleEnableSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (enablePwd.length < 8) {
      setErrorMsg('独立加密主密码长度至少需要 8 位');
      return;
    }
    if (enablePwd !== enablePwd2) {
      setErrorMsg('两次输入的独立加密主密码不一致');
      return;
    }
    if (!enableAck) {
      setErrorMsg('请先勾选确认知晓零知识加密风险');
      return;
    }
    setSubmitting(true);
    try {
      await enableE2EE(enablePwd);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '开启端到端加密失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleChangePwdSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (newPwd.length < 8) {
      setErrorMsg('新独立加密主密码长度至少需要 8 位');
      return;
    }
    if (newPwd !== newPwd2) {
      setErrorMsg('两次输入的新独立加密主密码不一致');
      return;
    }
    if (newPwd === oldPwd) {
      setErrorMsg('新密码不能与原密码相同');
      return;
    }
    setSubmitting(true);
    try {
      await changeE2EEPassword(oldPwd, newPwd);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '修改独立加密主密码失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecoveryResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (rkNewPwd.length < 8) {
      setErrorMsg('新独立加密主密码长度至少需要 8 位');
      return;
    }
    if (rkNewPwd !== rkNewPwd2) {
      setErrorMsg('两次输入的新独立加密主密码不一致');
      return;
    }
    setSubmitting(true);
    try {
      await resetE2EEPasswordWithRecovery(rkInput, rkNewPwd);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '应急恢复密钥验证未通过');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDisableSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!disableAck) {
      setErrorMsg('请先勾选确认切回方案一');
      return;
    }
    setSubmitting(true);
    try {
      await disableE2EE(disablePwd);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '切回方案一失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={closeEncryptionModal}>
      <div className="modal-panel wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <ShieldCheck size={18} color={isE2EE ? '#dc2626' : 'var(--color-gui)'} />
            数据加密安全中心（双方案并存自选）
          </h3>
          <button type="button" className="icon-btn" onClick={closeEncryptionModal}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Side-by-side Scheme 1 vs Scheme 2 comparison cards */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
              gap: 12,
            }}
          >
            <div
              style={{
                padding: 14,
                borderRadius: 12,
                border: !isE2EE ? '2px solid var(--color-gui)' : '1px solid var(--border-subtle)',
                background: !isE2EE ? 'rgba(22, 163, 74, 0.06)' : 'var(--bg-subtle)',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 14 }}>方案一 · 服务端透明加密（默认）</strong>
                {!isE2EE && <span className="badge badge-gui">当前生效中</span>}
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                所有用户默认自动启用。数据写入数据库前自动高强度加密落盘，有效防范数据库文件或备份泄露；登录账号即可多端无感同步，忘记登录密码可通过邮箱找回，无丢数据风险。
              </div>
            </div>

            <div
              style={{
                padding: 14,
                borderRadius: 12,
                border: isE2EE ? '2px solid #dc2626' : '1px solid var(--border-subtle)',
                background: isE2EE ? 'rgba(220, 38, 38, 0.06)' : 'var(--bg-subtle)',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 14 }}>方案二 · 零知识端到端加密（自选）</strong>
                {isE2EE && (
                  <span
                    className="badge"
                    style={{ background: '#fef2f2', color: '#dc2626', border: '1px solid #fecaca' }}
                  >
                    当前生效中
                  </span>
                )}
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                使用「独立加密主密码 + 应急恢复密钥」在你的浏览器本地加密后再上传，服务器与管理员均零知识、无法解密任何记录。支持随时修改独立主密码或切回方案一。
              </div>
            </div>
          </div>

          {errorMsg && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                background: 'rgba(220, 38, 38, 0.1)',
                color: '#dc2626',
                fontSize: 12.5,
                fontWeight: 600,
              }}
            >
              {errorMsg}
            </div>
          )}

          {!isAuthenticated || !currentUser ? (
            <div className="surface-card" style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              当前尚未登录个人账号。公开只读空间默认由方案一保护；注册并登录个人专属账号后，可在此自由开启方案二端到端加密。
            </div>
          ) : !isE2EE ? (
            /* ---------------- SCHEME 1 ACTIVE -> ENABLE SCHEME 2 WIZARD ---------------- */
            !encryptionStatus.canEnable ? (
              <div
                style={{
                  padding: 14,
                  borderRadius: 12,
                  background: 'var(--bg-subtle)',
                  fontSize: 13,
                  color: 'var(--text-secondary)',
                  lineHeight: 1.65,
                }}
              >
                {encryptionStatus.canEnableReason ||
                  '公共体验试用账号不支持开启独立端到端加密，请退出试用并注册你的个人专属账号后使用。'}
              </div>
            ) : (
              <form
                onSubmit={handleEnableSubmit}
                className="surface-card"
                style={{ display: 'flex', flexDirection: 'column', gap: 13 }}
              >
                <div style={{ fontWeight: 700, fontSize: 15, display: 'flex', alignItems: 'center', gap: 7 }}>
                  <Lock size={16} color="#dc2626" /> 升级开启方案二（零知识端到端加密）
                </div>

                {encryptionStatus.emailBound ? (
                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: 10,
                      background: 'rgba(22, 163, 74, 0.08)',
                      border: '1px solid rgba(22, 163, 74, 0.25)',
                      fontSize: 12.5,
                      lineHeight: 1.6,
                    }}
                  >
                    <Mail size={14} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
                    当前已绑定安全邮箱 <strong>{encryptionStatus.email}</strong>：首次开启时，系统将自动生成唯一的
                    <strong>「应急恢复密钥」</strong>
                    {encryptionStatus.smtpConfigured
                      ? '并自动发送至该邮箱备份（服务器不保存副本）。'
                      : '（当前站点尚未配置邮件发送服务，稍后请在弹窗中手动下载保存）。'}
                  </div>
                ) : (
                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: 10,
                      background: 'rgba(217, 119, 6, 0.1)',
                      border: '1px solid rgba(217, 119, 6, 0.35)',
                      fontSize: 12.5,
                      lineHeight: 1.6,
                    }}
                  >
                    <strong>提示：当前账号尚未绑定安全邮箱。</strong>
                    建议先前往右上角「账号中心」绑定邮箱，以便首次生成应急恢复密钥时自动发信备份；若直接开启，请务必在下一步弹窗中手动下载离线救援文件。
                  </div>
                )}

                <div className="form-grid">
                  <div className="form-field">
                    <label className="form-label">设置独立加密主密码 *（至少 8 位，建议不同于登录密码）</label>
                    <input
                      type="password"
                      className="input-field"
                      value={enablePwd}
                      onChange={(e) => setEnablePwd(e.target.value)}
                      placeholder="至少 8 位字符"
                      minLength={8}
                      required
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">再次确认独立加密主密码 *</label>
                    <input
                      type="password"
                      className="input-field"
                      value={enablePwd2}
                      onChange={(e) => setEnablePwd2(e.target.value)}
                      placeholder="再次输入以防误输"
                      minLength={8}
                      required
                    />
                  </div>
                </div>

                <label
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 8,
                    fontSize: 12.5,
                    lineHeight: 1.55,
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={enableAck}
                    onChange={(e) => setEnableAck(e.target.checked)}
                    style={{ marginTop: 3 }}
                  />
                  <span>
                    我已知晓：开启方案二后，全部账本数据将在浏览器本地加密后存入数据库，每次刷新页面需输入独立加密主密码解锁；若同时遗忘「独立加密主密码」与「应急恢复密钥」，任何人均无法找回数据。
                  </span>
                </label>

                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="submit" className="btn btn-primary" disabled={submitting}>
                    <Lock size={14} />{' '}
                    {submitting ? '正在本地加密全量账本并生成恢复密钥...' : '开启方案二并生成恢复密钥'}
                  </button>
                </div>
              </form>
            )
          ) : (
            /* ---------------- SCHEME 2 ACTIVE -> MANAGEMENT TABS ---------------- */
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="segmented-bar" style={{ alignSelf: 'flex-start', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`segmented-tab ${tab === 'overview' || tab === 'enable' ? 'active' : ''}`}
                  onClick={() => {
                    setErrorMsg(null);
                    setTab('overview');
                  }}
                >
                  <Shield size={13} /> 防遗忘提醒与安全状态
                </button>
                <button
                  type="button"
                  className={`segmented-tab ${tab === 'change_password' ? 'active' : ''}`}
                  onClick={() => {
                    setErrorMsg(null);
                    setTab('change_password');
                  }}
                >
                  <KeyRound size={13} /> 修改独立主密码
                </button>
                <button
                  type="button"
                  className={`segmented-tab ${tab === 'recovery_reset' ? 'active' : ''}`}
                  onClick={() => {
                    setErrorMsg(null);
                    setTab('recovery_reset');
                  }}
                >
                  <RefreshCw size={13} /> 用恢复密钥重设
                </button>
                <button
                  type="button"
                  className={`segmented-tab ${tab === 'disable' ? 'active' : ''}`}
                  onClick={() => {
                    setErrorMsg(null);
                    setTab('disable');
                  }}
                >
                  <Unlock size={13} /> 切回方案一
                </button>
              </div>

              {(tab === 'overview' || tab === 'enable') && (
                <div className="surface-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                      gap: 10,
                      padding: 12,
                      borderRadius: 10,
                      background: 'var(--bg-subtle)',
                      fontSize: 12.5,
                    }}
                  >
                    <div>
                      <div style={{ color: 'var(--text-muted)' }}>开启时间</div>
                      <div style={{ fontWeight: 600 }}>{formatDateTime(encryptionStatus.enabledAt)}</div>
                    </div>
                    <div>
                      <div style={{ color: 'var(--text-muted)' }}>最近密码更新</div>
                      <div style={{ fontWeight: 600 }}>{formatDateTime(encryptionStatus.keyUpdatedAt)}</div>
                    </div>
                    <div>
                      <div style={{ color: 'var(--text-muted)' }}>最近密码验证演练</div>
                      <div style={{ fontWeight: 600 }}>{formatDateTime(e2eeLastVerifiedAt)}</div>
                    </div>
                  </div>

                  <div className="form-field">
                    <label className="form-label">
                      周期性防遗忘独立密码核验间隔（到期将弹窗提醒输入验证一次，防止长期不用遗忘密码）
                    </label>
                    <select
                      className="input-field"
                      value={e2eeDrillIntervalHours}
                      onChange={(e) =>
                        setE2EEDrillIntervalHours(Number(e.target.value) as DrillIntervalHours)
                      }
                    >
                      {DRILL_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => {
                        closeEncryptionModal();
                        triggerE2EEDrillNow();
                      }}
                    >
                      <CheckCircle2 size={14} /> 立即演练验证独立主密码
                    </button>
                    <button type="button" className="btn" onClick={lockE2EE}>
                      <Lock size={14} /> 立即清除内存密钥并锁定工作台
                    </button>
                  </div>
                </div>
              )}

              {tab === 'change_password' && (
                <form
                  onSubmit={handleChangePwdSubmit}
                  className="surface-card"
                  style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
                >
                  <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                    修改独立加密主密码采用信封重加密技术，毫秒级完成且无需重新上传全量账本数据；首次开启时生成的
                    <strong>「应急恢复密钥」依然保持有效</strong>。修改完成后系统将弹窗提醒你保存新密码。
                  </div>
                  <div className="form-field">
                    <label className="form-label">当前独立加密主密码 *</label>
                    <input
                      type="password"
                      className="input-field"
                      value={oldPwd}
                      onChange={(e) => setOldPwd(e.target.value)}
                      required
                    />
                  </div>
                  <div className="form-grid">
                    <div className="form-field">
                      <label className="form-label">新独立加密主密码 *（至少 8 位）</label>
                      <input
                        type="password"
                        className="input-field"
                        value={newPwd}
                        onChange={(e) => setNewPwd(e.target.value)}
                        minLength={8}
                        required
                      />
                    </div>
                    <div className="form-field">
                      <label className="form-label">确认新独立加密主密码 *</label>
                      <input
                        type="password"
                        className="input-field"
                        value={newPwd2}
                        onChange={(e) => setNewPwd2(e.target.value)}
                        minLength={8}
                        required
                      />
                    </div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <button type="submit" className="btn btn-primary" disabled={submitting}>
                      <KeyRound size={14} /> {submitting ? '正在更新密钥信封...' : '确认修改独立加密主密码'}
                    </button>
                  </div>
                </form>
              )}

              {tab === 'recovery_reset' && (
                <form
                  onSubmit={handleRecoveryResetSubmit}
                  className="surface-card"
                  style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
                >
                  <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                    如果你遗忘了独立加密主密码，可输入首次开启方案二时发送到绑定邮箱或下载保存的
                    <strong> 32 位应急恢复密钥（AIJI-RK-...）</strong>无损重设新的独立加密主密码。
                  </div>
                  <div className="form-field">
                    <label className="form-label">应急恢复密钥 *</label>
                    <input
                      className="input-field"
                      value={rkInput}
                      onChange={(e) => setRkInput(e.target.value)}
                      placeholder="AIJI-RK-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
                      required
                    />
                  </div>
                  <div className="form-grid">
                    <div className="form-field">
                      <label className="form-label">新独立加密主密码 *（至少 8 位）</label>
                      <input
                        type="password"
                        className="input-field"
                        value={rkNewPwd}
                        onChange={(e) => setRkNewPwd(e.target.value)}
                        minLength={8}
                        required
                      />
                    </div>
                    <div className="form-field">
                      <label className="form-label">确认新独立加密主密码 *</label>
                      <input
                        type="password"
                        className="input-field"
                        value={rkNewPwd2}
                        onChange={(e) => setRkNewPwd2(e.target.value)}
                        minLength={8}
                        required
                      />
                    </div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <button type="submit" className="btn btn-primary" disabled={submitting}>
                      <RefreshCw size={14} /> {submitting ? '正在校验恢复密钥...' : '无损重设独立主密码'}
                    </button>
                  </div>
                </form>
              )}

              {tab === 'disable' && (
                <form
                  onSubmit={handleDisableSubmit}
                  className="surface-card"
                  style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
                >
                  <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                    切回方案一将在当前浏览器本地验证主密码并解密全部账本数据，随后交由服务器使用方案一（服务端透明落盘加密）重新加密保存。切回后刷新页面不再需要输入独立加密主密码。
                  </div>
                  <div className="form-field">
                    <label className="form-label">验证当前独立加密主密码 *</label>
                    <input
                      type="password"
                      className="input-field"
                      value={disablePwd}
                      onChange={(e) => setDisablePwd(e.target.value)}
                      required
                    />
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={disableAck}
                      onChange={(e) => setDisableAck(e.target.checked)}
                    />
                    <span>我确认退出方案二端到端加密，并切换回方案一（服务端透明加密）</span>
                  </label>
                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <button type="submit" className="btn btn-primary" disabled={submitting}>
                      <Unlock size={14} /> {submitting ? '正在解密并切回方案一...' : '确认切回方案一'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
