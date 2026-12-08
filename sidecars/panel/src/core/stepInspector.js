/**
 * @fileoverview 单步稳定键与剪贴板反馈工具 (`stepInspector.js`)。
 * 保持零 DOM 耦合，供 `StepTableWidget` / `BridgeStatusNotice` / `fileExportClient` 及单元测试复用。
 */

/**
 * 同 `StepTableWidget` 保持一致的单步稳定选择键。
 *
 * @param {object|null|undefined} st
 * @param {string} [fallbackCascadeId='']
 * @returns {string}
 */
export function getStepSelectionKey(st, fallbackCascadeId = '') {
  if (!st || typeof st !== 'object') return '';
  const agentKey =
    st.agentCascadeId || st.agentId || st.cascadeId || fallbackCascadeId || 'conv';
  return `${agentKey}-${st.stepIndex}`;
}

/**
 * 轻量剪贴板复制工具（优先 Clipboard API，降级至隐藏 textarea execCommand）。
 *
 * @param {string} text
 * @returns {Promise<boolean>}
 */
export async function copyPlainTextToClipboard(text) {
  const str = String(text ?? '');
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(str);
      return true;
    }
  } catch {
    // 降级到 DOM 复制
  }
  try {
    if (typeof document !== 'undefined' && document.body && typeof document.execCommand === 'function') {
      const ta = document.createElement('textarea');
      ta.value = str;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select?.();
      const ok = document.execCommand('copy');
      if (typeof ta.remove === 'function') {
        ta.remove();
      } else {
        document.body.removeChild?.(ta);
      }
      return Boolean(ok);
    }
  } catch {
    // 忽略非浏览器环境异常
  }
  return false;
}

/**
 * 统一的「已复制」临时反馈计时器控制器（自动重置定时器并在组件销毁时清理）。
 *
 * @param {{
 *   durationMs?: number,
 *   onChange?: (copiedKey: any) => void,
 *   onCleanup?: (cleanupFn: () => void) => void,
 * }} [options={}]
 */
export function createCopiedFeedbackController({
  durationMs = 1800,
  onChange = null,
  onCleanup = null,
} = {}) {
  let activeKey = null;
  let timer = null;
  let disposed = false;

  function clear() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (activeKey !== null) {
      activeKey = null;
      if (!disposed) onChange?.(null);
    }
  }

  function trigger(key = true) {
    if (disposed) return;
    if (timer) clearTimeout(timer);
    activeKey = key;
    onChange?.(activeKey);
    timer = setTimeout(() => {
      timer = null;
      if (disposed) return;
      activeKey = null;
      onChange?.(null);
    }, durationMs);
    timer?.unref?.();
  }

  onCleanup?.(() => {
    disposed = true;
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    activeKey = null;
  });

  return {
    isCopied: (key = true) => activeKey === key,
    getActiveKey: () => activeKey,
    trigger,
    clear,
  };
}
