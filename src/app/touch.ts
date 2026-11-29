import { useEffect, type RefObject } from 'react';

/**
 * 要按着不放的东西（大键、转向键、摇杆）：手指一碰就把系统自己的手势拦下。
 * iPhone、微信里按久了会出选字、放大镜、菜单，一出来就把正按着的手指掐断（pointercancel）。
 * 样式里的 user-select、touch-action 拦不全；React 挂的 touchstart 又是 passive 的，preventDefault 没用——所以单独挂一个不 passive 的。
 * （拦下以后指针事件照常来，只是不再补发 click：这几样都不靠 click。）
 */
export function useNoGesture(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const stop = (e: TouchEvent) => { if (e.cancelable) e.preventDefault(); };
    el.addEventListener('touchstart', stop, { passive: false });
    return () => el.removeEventListener('touchstart', stop);
  }, [ref]);
}

/**
 * 手还按着大键，大键却收起来了（事自己做完了）：右下那方做事的印、面板里的签可能正好在手指底下露出来，
 * 抬手那一下会被当成点了它，接着就做起别的来。所以这一下不算数；又按了新的一下、或过了几秒，就不再管。
 */
export function swallowRelease() {
  if (typeof window === 'undefined') return;
  const eat = (e: Event) => { e.preventDefault(); e.stopImmediatePropagation(); };
  const off = () => { window.removeEventListener('click', eat, true); window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', up, true); window.removeEventListener('pointerdown', off, true); };
  const up = () => { window.setTimeout(off, 350); };
  window.addEventListener('click', eat, true);
  window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', up, true);
  window.addEventListener('pointerdown', off, true);
  window.setTimeout(off, 8000);
}
