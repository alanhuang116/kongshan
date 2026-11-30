/**
 * 小工具入口：与 src/main.tsx 的区别只有三处——
 *   1. 不装 Service Worker（容器不支持）
 *   2. 不加载联网同步（容器不能主动联网）
 *   3. 挂载后移除静态首屏占位
 * 构建产物是经典脚本（IIFE），不是 ES module。
 */
import { createRoot } from 'react-dom/client';
import App from '../app/App';

const root = document.getElementById('root');
if (root) createRoot(root).render(<App />);

const splash = document.getElementById('boot-splash');
if (splash && splash.parentNode) splash.parentNode.removeChild(splash);
