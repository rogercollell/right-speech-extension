/**
 * Main content script for the Right Speech extension.
 *
 * Orchestrates field detection, floating button placement, and
 * communication with the background service worker for analysis.
 */

(() => {
  'use strict';

  const BUTTON_SIZE = 32;
  const BUTTON_MARGIN = 6;

  /**
   * Create a floating Right Speech button for a compose field.
   * @param {HTMLElement} field
   * @returns {HTMLElement} The button wrapper
   */
  function createButton(field) {
    // Create a shadow host to isolate button styles
    const host = document.createElement('div');
    host.className = 'rs-button-host';
    host.style.cssText = 'position:absolute;z-index:2147483646;pointer-events:none;';
    const shadow = host.attachShadow({ mode: 'closed' });

    const style = document.createElement('style');
    style.textContent = `
      .rs-trigger {
        width: ${BUTTON_SIZE}px;
        height: ${BUTTON_SIZE}px;
        border-radius: 50%;
        border: none;
        background: #3a6b4a;
        color: #fff;
        font-size: 16px;
        line-height: 1;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        pointer-events: auto;
        box-shadow: 0 2px 8px rgba(0,0,0,0.15);
        transition: transform 0.15s, box-shadow 0.15s, opacity 0.2s;
        opacity: 0.6;
      }

      .rs-trigger:hover {
        transform: scale(1.1);
        box-shadow: 0 4px 12px rgba(0,0,0,0.2);
        opacity: 1;
      }

      .rs-trigger:active {
        transform: scale(0.95);
      }

      .rs-trigger.rs-loading {
        pointer-events: none;
        opacity: 0.5;
        animation: rs-pulse 1.2s ease-in-out infinite;
      }

      @keyframes rs-pulse {
        0%, 100% { opacity: 0.4; }
        50% { opacity: 0.8; }
      }

      .rs-trigger svg {
        width: 18px;
        height: 18px;
        fill: currentColor;
      }
    `;
    shadow.appendChild(style);

    const btn = document.createElement('button');
    btn.className = 'rs-trigger';
    btn.setAttribute('aria-label', 'Analyze with Right Speech');
    btn.title = 'Analyze with Right Speech';
    // Lotus-inspired icon (simplified SVG)
    btn.innerHTML = `<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
      <path d="M12 2C12 2 8 6 8 10C8 11.5 8.5 12.8 9.3 13.8C7.1 13.2 5 11 5 8C5 8 2 12 2 16C2 18.2 3.8 20 6 20C8 20 9.5 19 10.5 17.5C10.2 18.3 10 19.1 10 20H14C14 19.1 13.8 18.3 13.5 17.5C14.5 19 16 20 18 20C20.2 20 22 18.2 22 16C22 12 19 8 19 8C19 11 16.9 13.2 14.7 13.8C15.5 12.8 16 11.5 16 10C16 6 12 2 12 2Z"/>
    </svg>`;

    shadow.appendChild(btn);
    document.body.appendChild(host);

    // Position the button
    positionButton(host, field);

    // Keep position updated
    const resizeObserver = new ResizeObserver(() => positionButton(host, field));
    resizeObserver.observe(field);

    // Reposition on scroll (the field might be in a scrollable container)
    let scrollTimeout;
    const scrollHandler = () => {
      cancelAnimationFrame(scrollTimeout);
      scrollTimeout = requestAnimationFrame(() => positionButton(host, field));
    };
    window.addEventListener('scroll', scrollHandler, true);

    // Click handler
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      analyzeField(field, btn);
    });

    // Cleanup when field is removed
    const cleanupObserver = new MutationObserver(() => {
      if (!document.body.contains(field)) {
        host.remove();
        resizeObserver.disconnect();
        cleanupObserver.disconnect();
        window.removeEventListener('scroll', scrollHandler, true);
      }
    });
    cleanupObserver.observe(document.body, { childList: true, subtree: true });

    return host;
  }

  /**
   * Position the floating button at the bottom-right of the compose field.
   */
  function positionButton(host, field) {
    const rect = field.getBoundingClientRect();
    host.style.top = `${window.scrollY + rect.bottom - BUTTON_SIZE - BUTTON_MARGIN}px`;
    host.style.left = `${window.scrollX + rect.right - BUTTON_SIZE - BUTTON_MARGIN}px`;
  }

  /**
   * Analyze the text in a compose field.
   * @param {HTMLElement} field
   * @param {HTMLElement} btn
   */
  async function analyzeField(field, btn) {
    const text = ComposeDetector.extractText(field);

    if (!text || !text.trim()) {
      RSOverlay.showError(field, 'The compose field is empty. Write a message first, then analyze it.');
      return;
    }

    // Show loading states
    btn.classList.add('rs-loading');
    RSOverlay.showLoading(field);

    try {
      const result = await chrome.runtime.sendMessage({
        type: 'analyze',
        text: text.trim(),
      });

      btn.classList.remove('rs-loading');

      if (result.error) {
        RSOverlay.showError(field, result.error);
      } else {
        RSOverlay.showResult(field, result);
      }
    } catch (err) {
      btn.classList.remove('rs-loading');
      RSOverlay.showError(
        field,
        `Something went wrong: ${err.message}. Is Ollama running?`
      );
    }
  }

  /**
   * Initialize: start detecting compose fields and attaching buttons.
   */
  function init() {
    ComposeDetector.observe((field) => {
      ComposeDetector.markAttached(field);
      createButton(field);
    });
  }

  // Dismiss overlay on Escape
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      RSOverlay.dismiss();
    }
  });

  // Start
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
