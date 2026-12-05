import { useEffect, useRef } from 'react';

export interface ExitConfirmProps {
  open: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

/**
 * 「归去」的二次确认：墨色遮罩上浮一张竹简卡片。不是 .sheet（那是右/底部抽屉，绑着 ui.sheet），
 * 这里只用 Hud 自己的一份状态，不碰存档与界面状态。焦点先落在「且住」，免得一路回车就退出。
 */
export default function ExitConfirm({ open, onCancel, onConfirm }: ExitConfirmProps) {
  const cancel = useRef<HTMLButtonElement>(null);
  // 回调用 ref 兜着：Hud 每次重画都会给新的回调，effect 不该因此反复抢焦点
  const cancelFn = useRef(onCancel);
  cancelFn.current = onCancel;
  useEffect(() => {
    if (!open) return;
    cancel.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); cancelFn.current(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  if (!open) return null;
  return (
    <div className="exit-mask" onClick={(e) => { if (e.target === e.currentTarget) onCancel(); }} data-testid="exit-mask">
      <section className="exit-card board" role="dialog" aria-modal="true" aria-labelledby="exit-title" aria-describedby="exit-desc">
        <h3 id="exit-title" className="exit-title">欲归去？</h3>
        <p id="exit-desc" className="exit-desc">此间进度已存，来日可再续游。</p>
        <div className="exit-actions">
          <button ref={cancel} type="button" className="exit-btn" onClick={onCancel} data-testid="exit-cancel">且住</button>
          <button type="button" className="exit-btn exit-btn-main" onClick={onConfirm} data-testid="exit-confirm">归去</button>
        </div>
      </section>
    </div>
  );
}
