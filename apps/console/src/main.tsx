import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { ErrorBoundary } from './ErrorBoundary';
import { I18nProvider } from './i18n';
import { hydrateTauriStore } from './appStorage';
import { isTauriShell } from './useBackends';
import { initTheme } from './themePref';
import './styles.css';
import './workspace.css';

// Tauri 壳内先水合偏好（plugin-store → localStorage）再挂 React——
// 语言/场地首帧即正确,消费方保持同步读零改动;浏览器环境为 no-op 直挂
// tauri-shell 类：overlay 标题栏模式下 header 为红绿灯让位并充当拖拽区
// 主题：渲染前先应用(§10.4-9 三态,免闪变),并持续跟随系统深浅
document.documentElement.classList.toggle('tauri-shell', isTauriShell());
initTheme();
void hydrateTauriStore().finally(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary>
        <I18nProvider>
          <App />
        </I18nProvider>
      </ErrorBoundary>
    </StrictMode>,
  );
});
