/**
 * 竖屏锁定（TapTap H5 要竖屏）。这是三层兜底的最后一层：
 *   1. 平台声明：上传时 --screen-orientation 1（TapTap 客户端/WebView 按竖屏打开）
 *   2. PWA：manifest.orientation = portrait（安装到桌面时锁）
 *   3. 本模块：用户首次交互后调 screen.orientation.lock('portrait')；
 *      横竖屏切回来、页面重新可见时再试一次。不支持/被拒就静默降级，
 *      绝不让锁方向失败影响游戏本身。
 *
 * 为什么不在加载时直接 lock：浏览器要求 lock 必须由用户手势触发，否则抛 NotAllowedError。
 * 为什么不用 CSS transform 旋转整个画布兜底：那会让 three.js 的拾取坐标错位，
 * 点按与看到的对不上，比横屏更糟——所以只在能真锁的环境锁，锁不了就交给前两层。
 */
export function lockPortrait(): void {
  if (typeof window === 'undefined' || typeof screen === 'undefined') return;

  const tryLock = () => {
    try {
      const so = (screen as unknown as { orientation?: { lock?: (o: string) => Promise<void> } }).orientation;
      if (so && typeof so.lock === 'function') {
        // lock 返回的 promise 被拒（不支持/被系统拒）时吞掉，不冒泡成未处理拒绝
        Promise.resolve(so.lock('portrait')).catch(() => { /* 静默降级 */ });
      }
    } catch {
      /* 有些环境访问 screen.orientation 会抛，无所谓 */
    }
  };

  // 首次用户手势：点/按/键任一即可触发锁方向
  const onFirstGesture = () => {
    tryLock();
    window.removeEventListener('pointerdown', onFirstGesture);
    window.removeEventListener('touchstart', onFirstGesture);
    window.removeEventListener('keydown', onFirstGesture);
  };
  window.addEventListener('pointerdown', onFirstGesture, { once: true });
  window.addEventListener('touchstart', onFirstGesture, { once: true });
  window.addEventListener('keydown', onFirstGesture, { once: true });

  // 切到后台再回来 / 横竖屏切换后，环境可能允许锁了，再补一次
  const onVisible = () => { if (document.visibilityState === 'visible') tryLock(); };
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('orientationchange', onVisible);
}
