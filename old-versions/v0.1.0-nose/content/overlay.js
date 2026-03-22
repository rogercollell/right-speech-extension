/**
 * Right Speech suggestion overlay.
 *
 * Renders the analysis results in a Shadow DOM panel near the compose field.
 * Provides Accept/Dismiss actions.
 */

const RSOverlay = (() => {
  let activeOverlay = null;

  /**
   * Principle labels for display
   */
  const PRINCIPLE_LABELS = {
    truthful: 'Truthful',
    'non-divisive': 'Non-divisive',
    gentle: 'Gentle',
    meaningful: 'Meaningful',
  };

  const PRINCIPLE_ICONS = {
    truthful: '\u25C9',       // ◉
    'non-divisive': '\u25C9',
    gentle: '\u25C9',
    meaningful: '\u25C9',
  };

  /**
   * Get the CSS for the overlay (injected into shadow DOM).
   */
  function getStyles() {
    return `
      :host {
        all: initial;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        font-size: 14px;
        line-height: 1.5;
        color: #1a1a1a;
      }

      .rs-overlay {
        position: fixed;
        z-index: 2147483647;
        background: #ffffff;
        border: 1px solid #d0d0d0;
        border-radius: 12px;
        box-shadow: 0 8px 32px rgba(0, 0, 0, 0.12), 0 2px 8px rgba(0, 0, 0, 0.08);
        max-width: 420px;
        min-width: 320px;
        max-height: 70vh;
        overflow-y: auto;
        animation: rs-slide-in 0.2s ease-out;
      }

      @keyframes rs-slide-in {
        from {
          opacity: 0;
          transform: translateY(8px);
        }
        to {
          opacity: 1;
          transform: translateY(0);
        }
      }

      .rs-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 14px 16px 12px;
        border-bottom: 1px solid #eee;
      }

      .rs-title {
        font-size: 14px;
        font-weight: 600;
        color: #333;
        letter-spacing: 0.01em;
      }

      .rs-close {
        background: none;
        border: none;
        cursor: pointer;
        font-size: 18px;
        color: #999;
        padding: 2px 6px;
        border-radius: 4px;
        line-height: 1;
      }

      .rs-close:hover {
        background: #f0f0f0;
        color: #333;
      }

      .rs-body {
        padding: 16px;
      }

      /* No issues state */
      .rs-clean {
        text-align: center;
        padding: 16px 8px;
        color: #4a7c59;
      }

      .rs-clean-icon {
        font-size: 28px;
        margin-bottom: 8px;
      }

      .rs-clean-text {
        font-size: 14px;
        font-weight: 500;
      }

      /* Flags section */
      .rs-flags-label {
        font-size: 12px;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        color: #888;
        margin-bottom: 10px;
      }

      .rs-flag {
        margin-bottom: 12px;
        padding: 10px 12px;
        background: #faf8f5;
        border-radius: 8px;
        border-left: 3px solid #c9a96e;
      }

      .rs-flag-quote {
        font-style: italic;
        color: #555;
        margin-bottom: 4px;
        font-size: 13px;
      }

      .rs-flag-detail {
        font-size: 12px;
        color: #777;
      }

      .rs-flag-principle {
        font-weight: 600;
        color: #8b6914;
      }

      /* Divider */
      .rs-divider {
        height: 1px;
        background: #eee;
        margin: 16px 0;
      }

      /* Rewrite section */
      .rs-rewrite-label {
        font-size: 12px;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        color: #888;
        margin-bottom: 8px;
      }

      .rs-rewrite-text {
        padding: 12px;
        background: #f5f9f5;
        border-radius: 8px;
        border: 1px solid #d5e5d5;
        color: #2a2a2a;
        font-size: 14px;
        line-height: 1.6;
        white-space: pre-wrap;
      }

      /* Summary */
      .rs-summary {
        margin-top: 12px;
        font-size: 12px;
        color: #888;
        font-style: italic;
      }

      /* Actions */
      .rs-actions {
        display: flex;
        gap: 8px;
        padding: 12px 16px 14px;
        border-top: 1px solid #eee;
      }

      .rs-btn {
        flex: 1;
        padding: 8px 16px;
        border-radius: 8px;
        font-size: 13px;
        font-weight: 500;
        cursor: pointer;
        border: none;
        transition: background 0.15s;
      }

      .rs-btn-accept {
        background: #3a6b4a;
        color: #fff;
      }

      .rs-btn-accept:hover {
        background: #2d5439;
      }

      .rs-btn-dismiss {
        background: #f0f0f0;
        color: #555;
      }

      .rs-btn-dismiss:hover {
        background: #e0e0e0;
      }

      /* Loading state */
      .rs-loading {
        text-align: center;
        padding: 32px 16px;
      }

      .rs-spinner {
        display: inline-block;
        width: 28px;
        height: 28px;
        border: 3px solid #e0e0e0;
        border-top-color: #3a6b4a;
        border-radius: 50%;
        animation: rs-spin 0.8s linear infinite;
      }

      @keyframes rs-spin {
        to { transform: rotate(360deg); }
      }

      .rs-loading-text {
        margin-top: 12px;
        color: #888;
        font-size: 13px;
      }

      /* Error state */
      .rs-error {
        padding: 16px;
        color: #8b3a3a;
        background: #fdf5f5;
        border-radius: 8px;
        font-size: 13px;
        line-height: 1.5;
      }

      .rs-error code {
        display: block;
        margin-top: 8px;
        padding: 8px;
        background: #f0e8e8;
        border-radius: 4px;
        font-family: monospace;
        font-size: 12px;
        word-break: break-all;
      }
    `;
  }

  /**
   * Create the overlay host element with shadow DOM.
   * @returns {{ host: HTMLElement, shadow: ShadowRoot }}
   */
  function createHost() {
    const host = document.createElement('div');
    host.id = 'rs-overlay-host';
    const shadow = host.attachShadow({ mode: 'closed' });

    const style = document.createElement('style');
    style.textContent = getStyles();
    shadow.appendChild(style);

    document.body.appendChild(host);
    return { host, shadow };
  }

  /**
   * Position the overlay near a compose field.
   * @param {HTMLElement} overlay - The overlay element
   * @param {HTMLElement} field - The compose field
   */
  function positionNear(overlay, field) {
    const rect = field.getBoundingClientRect();
    const overlayWidth = 420;
    const margin = 8;

    // Try to place below the field
    let top = rect.bottom + margin;
    let left = rect.left;

    // If it would go off the bottom, place above
    if (top + 300 > window.innerHeight) {
      top = Math.max(margin, rect.top - 300 - margin);
    }

    // If it would go off the right, shift left
    if (left + overlayWidth > window.innerWidth) {
      left = Math.max(margin, window.innerWidth - overlayWidth - margin);
    }

    overlay.style.top = `${top}px`;
    overlay.style.left = `${left}px`;
  }

  /**
   * Show a loading state overlay near a compose field.
   * @param {HTMLElement} field
   */
  function showLoading(field) {
    dismiss(); // Remove any existing overlay

    const { host, shadow } = createHost();

    const overlay = document.createElement('div');
    overlay.className = 'rs-overlay';
    overlay.innerHTML = `
      <div class="rs-header">
        <span class="rs-title">Right Speech</span>
        <button class="rs-close" aria-label="Close">\u00D7</button>
      </div>
      <div class="rs-loading">
        <div class="rs-spinner"></div>
        <div class="rs-loading-text">Reflecting on your words\u2026</div>
      </div>
    `;

    shadow.appendChild(overlay);
    positionNear(overlay, field);

    overlay.querySelector('.rs-close').addEventListener('click', dismiss);

    activeOverlay = { host, shadow, overlay, field };
  }

  /**
   * Show the analysis results.
   * @param {HTMLElement} field - The compose field
   * @param {{ flags: Array, rewrite: string, summary: string }} result
   */
  function showResult(field, result) {
    dismiss(); // Clean slate

    const { host, shadow } = createHost();

    const overlay = document.createElement('div');
    overlay.className = 'rs-overlay';

    const noFlags = !result.flags || result.flags.length === 0;

    let flagsHTML = '';
    if (!noFlags) {
      flagsHTML = `
        <div class="rs-flags-label">Flags</div>
        ${result.flags
          .map(
            (f) => `
          <div class="rs-flag">
            <div class="rs-flag-quote">\u201C${escapeHTML(f.text)}\u201D</div>
            <div class="rs-flag-detail">
              <span class="rs-flag-principle">${escapeHTML(PRINCIPLE_LABELS[f.principle] || f.principle)}</span>
              \u2014 ${escapeHTML(f.reason)}
            </div>
          </div>`
          )
          .join('')}
        <div class="rs-divider"></div>
      `;
    }

    let bodyHTML;
    if (noFlags) {
      bodyHTML = `
        <div class="rs-clean">
          <div class="rs-clean-icon">\u2714</div>
          <div class="rs-clean-text">This message follows Right Speech.</div>
        </div>
      `;
    } else {
      bodyHTML = `
        ${flagsHTML}
        <div class="rs-rewrite-label">Suggested rewrite</div>
        <div class="rs-rewrite-text">${escapeHTML(result.rewrite)}</div>
        <div class="rs-summary">${escapeHTML(result.summary)}</div>
      `;
    }

    overlay.innerHTML = `
      <div class="rs-header">
        <span class="rs-title">Right Speech</span>
        <button class="rs-close" aria-label="Close">\u00D7</button>
      </div>
      <div class="rs-body">
        ${bodyHTML}
      </div>
      ${
        noFlags
          ? `<div class="rs-actions">
              <button class="rs-btn rs-btn-dismiss">Close</button>
            </div>`
          : `<div class="rs-actions">
              <button class="rs-btn rs-btn-accept">Accept</button>
              <button class="rs-btn rs-btn-dismiss">Dismiss</button>
            </div>`
      }
    `;

    shadow.appendChild(overlay);
    positionNear(overlay, field);

    // Event listeners
    overlay.querySelector('.rs-close').addEventListener('click', dismiss);
    overlay.querySelector('.rs-btn-dismiss').addEventListener('click', dismiss);

    const acceptBtn = overlay.querySelector('.rs-btn-accept');
    if (acceptBtn) {
      acceptBtn.addEventListener('click', () => {
        ComposeDetector.replaceText(field, result.rewrite);
        dismiss();
      });
    }

    activeOverlay = { host, shadow, overlay, field };
  }

  /**
   * Show an error state.
   * @param {HTMLElement} field
   * @param {string} errorMessage
   */
  function showError(field, errorMessage) {
    dismiss();

    const { host, shadow } = createHost();

    const overlay = document.createElement('div');
    overlay.className = 'rs-overlay';
    overlay.innerHTML = `
      <div class="rs-header">
        <span class="rs-title">Right Speech</span>
        <button class="rs-close" aria-label="Close">\u00D7</button>
      </div>
      <div class="rs-body">
        <div class="rs-error">
          ${escapeHTML(errorMessage)}
        </div>
      </div>
      <div class="rs-actions">
        <button class="rs-btn rs-btn-dismiss">Close</button>
      </div>
    `;

    shadow.appendChild(overlay);
    positionNear(overlay, field);

    overlay.querySelector('.rs-close').addEventListener('click', dismiss);
    overlay.querySelector('.rs-btn-dismiss').addEventListener('click', dismiss);

    activeOverlay = { host, shadow, overlay, field };
  }

  /**
   * Dismiss/remove the active overlay.
   */
  function dismiss() {
    if (activeOverlay) {
      activeOverlay.host.remove();
      activeOverlay = null;
    }
  }

  /**
   * Escape HTML to prevent XSS from LLM output.
   */
  function escapeHTML(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  return { showLoading, showResult, showError, dismiss };
})();

if (typeof window !== 'undefined') {
  window.RSOverlay = RSOverlay;
}
