(() => {
  // Singleton guard — prevent duplicate initialization
  if (window.__dyrntInitialized) return;
  window.__dyrntInitialized = true;

  // Checkout URL patterns (tightened with word boundaries to reduce false positives)
  const CHECKOUT_PATTERNS = [
    /\/checkout\b/i,
    /\/cart\b/i,
    /\/payment\b/i,
    /\/order\b/i,
    /\/purchase\b/i,
    /\/buy\b/i,
    /\/basket\b/i,
    /\/pay\b/i,
    /\/billing\b/i,
    /\/place.?order/i,
    /\/complete.?order/i,
    /\/review.?order/i,
    /gp\/buy/i, // Amazon
    /\/submitorder/i,
  ];

  // Checkout button text patterns
  const BUTTON_PATTERNS = [
    /place\s*(your\s*)?order/i,
    /buy\s*now/i,
    /complete\s*(your\s*)?(purchase|order)/i,
    /pay\s*now/i,
    /submit\s*order/i,
    /confirm\s*(and\s*)?(pay|order|purchase)/i,
    /proceed\s*to\s*(checkout|payment)/i,
    /checkout/i,
  ];

  const STORAGE_KEY = "dyrnt_postponed";
  const STATS_KEY = "dyrnt_stats";
  let overlayShown = false;
  let interceptedClick = null;
  let shadowRoot = null;

  function isCheckoutPage() {
    const url = window.location.href;
    return CHECKOUT_PATTERNS.some((p) => p.test(url));
  }

  function isCheckoutButton(el) {
    const text = (el.textContent || "").trim();
    const ariaLabel = (el.getAttribute("aria-label") || "").trim();
    const value = (el.getAttribute("value") || "").trim();
    const combined = `${text} ${ariaLabel} ${value}`;
    return BUTTON_PATTERNS.some((p) => p.test(combined));
  }

  // Track stats via chrome.storage
  function trackAction(action) {
    try {
      chrome.storage.local.get(STATS_KEY, (result) => {
        const stats = result[STATS_KEY] || {
          shown: 0,
          proceeded: 0,
          postponed: 0,
          closed: 0,
        };
        stats.shown++;
        if (action === "buy") stats.proceeded++;
        if (action === "postpone") stats.postponed++;
        if (action === "close") stats.closed++;
        chrome.storage.local.set({ [STATS_KEY]: stats });
      });
    } catch (_) {
      // Extension context may be invalidated
    }
  }

  function showOverlay(e) {
    if (overlayShown) return;
    overlayShown = true;

    // Store the event target so we can optionally click it later
    interceptedClick = e ? e.target : null;
    if (e) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }

    // Create host element and Shadow DOM for style encapsulation
    const host = document.createElement("div");
    host.id = "dyrnt-host";
    host.style.cssText =
      "position:fixed;inset:0;z-index:2147483647;pointer-events:auto;";
    shadowRoot = host.attachShadow({ mode: "closed" });

    // Inject styles into Shadow DOM
    const style = document.createElement("style");
    style.textContent = getOverlayStyles();
    shadowRoot.appendChild(style);

    const overlay = document.createElement("div");
    overlay.id = "dyrnt-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-labelledby", "dyrnt-title");
    overlay.setAttribute("aria-describedby", "dyrnt-body");

    overlay.innerHTML = `
      <div class="dyrnt-backdrop"></div>
      <div class="dyrnt-modal">
        <div class="dyrnt-icon" aria-hidden="true">
          <svg width="48" height="48" viewBox="0 0 48 48" fill="none">
            <circle cx="24" cy="24" r="22" stroke="#E8C547" stroke-width="3"/>
            <line x1="24" y1="12" x2="24" y2="28" stroke="#E8C547" stroke-width="3" stroke-linecap="round"/>
            <circle cx="24" cy="35" r="2.5" fill="#E8C547"/>
          </svg>
        </div>
        <h2 class="dyrnt-title" id="dyrnt-title">Hold on a second.</h2>
        <p class="dyrnt-subtitle">Do you <em>really</em> need this?</p>
        <p class="dyrnt-body" id="dyrnt-body">Take a breath. Think about whether this purchase aligns with what actually matters to you.</p>
        <div class="dyrnt-actions" role="group" aria-label="Purchase decision">
          <button class="dyrnt-btn dyrnt-btn-buy" id="dyrnt-buy" type="button">
            Yes, I need this
          </button>
          <button class="dyrnt-btn dyrnt-btn-postpone" id="dyrnt-postpone" type="button">
            Let me sleep on it
            <span class="dyrnt-btn-sub">Revisit tomorrow</span>
          </button>
          <button class="dyrnt-btn dyrnt-btn-cancel" id="dyrnt-cancel" type="button">
            Nope, close this tab
          </button>
        </div>
        <p class="dyrnt-footer">Your future self will thank you for pausing.</p>
      </div>
    `;

    shadowRoot.appendChild(overlay);
    document.body.appendChild(host);

    // Animate in
    requestAnimationFrame(() => {
      overlay.classList.add("dyrnt-visible");
    });

    // Focus the postpone button (recommended action) for keyboard users
    const postponeBtn = shadowRoot.getElementById("dyrnt-postpone");
    requestAnimationFrame(() => {
      postponeBtn?.focus();
    });

    // Focus trap — keep Tab cycling within the modal
    const focusableEls = shadowRoot.querySelectorAll("button");
    const firstFocusable = focusableEls[0];
    const lastFocusable = focusableEls[focusableEls.length - 1];

    function trapFocus(e) {
      if (e.key === "Tab") {
        if (e.shiftKey) {
          if (shadowRoot.activeElement === firstFocusable) {
            e.preventDefault();
            lastFocusable.focus();
          }
        } else {
          if (shadowRoot.activeElement === lastFocusable) {
            e.preventDefault();
            firstFocusable.focus();
          }
        }
      }
      // ESC key to dismiss (proceeds with purchase, like "Yes I need this")
      if (e.key === "Escape") {
        e.preventDefault();
        handleBuy(host);
      }
    }

    shadowRoot.addEventListener("keydown", trapFocus);

    // Button handlers
    shadowRoot.getElementById("dyrnt-buy").addEventListener("click", () => {
      handleBuy(host);
    });

    shadowRoot
      .getElementById("dyrnt-postpone")
      .addEventListener("click", () => {
        trackAction("postpone");
        // Save current URL + timestamp via chrome.storage
        try {
          chrome.storage.local.get(STORAGE_KEY, (result) => {
            const postponed = result[STORAGE_KEY] || [];
            postponed.push({
              url: window.location.href,
              title: document.title,
              date: new Date().toISOString(),
              revisitAfter: new Date(
                Date.now() + 24 * 60 * 60 * 1000
              ).toISOString(),
            });
            chrome.storage.local.set({ [STORAGE_KEY]: postponed }, () => {
              removeOverlay(host);
              // Navigate away
              window.location.href = "about:blank";
            });
          });
        } catch (_) {
          // Fallback if storage fails
          removeOverlay(host);
          window.location.href = "about:blank";
        }
      });

    shadowRoot.getElementById("dyrnt-cancel").addEventListener("click", () => {
      trackAction("close");
      removeOverlay(host);
      // Use chrome.runtime to request background script to close the tab
      try {
        chrome.runtime.sendMessage({ action: "closeTab" });
      } catch (_) {
        // Fallback: try window.close, then navigate away
        try {
          window.close();
        } catch (__) {
          window.location.href = "about:blank";
        }
      }
    });
  }

  function handleBuy(host) {
    trackAction("buy");
    removeOverlay(host);
    if (interceptedClick) {
      interceptedClick.click();
    }
  }

  function removeOverlay(host) {
    if (!host) return;
    const overlay = shadowRoot?.getElementById("dyrnt-overlay");
    if (overlay) {
      overlay.classList.remove("dyrnt-visible");
      setTimeout(() => {
        try {
          host.remove();
        } catch (_) {}
      }, 300);
    } else {
      try {
        host.remove();
      } catch (_) {}
    }
    overlayShown = false;
    shadowRoot = null;
  }

  // --- DETECTION ---

  // 1. If we're on a checkout-like URL, show after page is ready
  if (isCheckoutPage()) {
    // Wait for DOM to be more stable instead of a fixed timeout
    if (document.readyState === "complete") {
      setTimeout(() => showOverlay(null), 400);
    } else {
      window.addEventListener(
        "load",
        () => setTimeout(() => showOverlay(null), 400),
        { once: true }
      );
    }
  }

  // 2. Intercept clicks on checkout/buy buttons
  document.addEventListener(
    "click",
    (e) => {
      if (overlayShown) return;
      const target = e.target.closest(
        "button, a, input[type='submit'], [role='button']"
      );
      if (target && isCheckoutButton(target)) {
        showOverlay(e);
      }
    },
    true // capture phase to intercept before the site's handlers
  );

  // 3. Watch for dynamically added checkout buttons (SPAs) — throttled
  let mutationTimer = null;
  const observer = new MutationObserver(() => {
    if (mutationTimer) return;
    mutationTimer = setTimeout(() => {
      mutationTimer = null;
      if (isCheckoutPage() && !overlayShown) {
        showOverlay(null);
      }
    }, 500);
  });

  if (document.body) {
    observer.observe(document.body, { childList: true, subtree: true });
  } else {
    // Body not yet available, wait for it
    document.addEventListener(
      "DOMContentLoaded",
      () => {
        observer.observe(document.body, { childList: true, subtree: true });
      },
      { once: true }
    );
  }

  // --- INLINE STYLES (injected into Shadow DOM) ---

  function getOverlayStyles() {
    return `
      #dyrnt-overlay {
        position: fixed;
        inset: 0;
        z-index: 2147483647;
        display: flex;
        align-items: center;
        justify-content: center;
        opacity: 0;
        transition: opacity 0.3s ease;
        font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, sans-serif;
      }

      #dyrnt-overlay.dyrnt-visible {
        opacity: 1;
      }

      .dyrnt-backdrop {
        position: absolute;
        inset: 0;
        background: rgba(0, 0, 0, 0.7);
        backdrop-filter: blur(8px);
        -webkit-backdrop-filter: blur(8px);
      }

      .dyrnt-modal {
        position: relative;
        background: #1a1a1e;
        border: 1px solid rgba(232, 197, 71, 0.2);
        border-radius: 20px;
        padding: 48px 40px 36px;
        max-width: 420px;
        width: 90vw;
        text-align: center;
        box-shadow:
          0 0 0 1px rgba(232, 197, 71, 0.05),
          0 24px 80px rgba(0, 0, 0, 0.6),
          0 0 120px rgba(232, 197, 71, 0.06);
        transform: translateY(20px) scale(0.96);
        transition: transform 0.35s cubic-bezier(0.16, 1, 0.3, 1);
      }

      #dyrnt-overlay.dyrnt-visible .dyrnt-modal {
        transform: translateY(0) scale(1);
      }

      .dyrnt-icon {
        margin-bottom: 20px;
        animation: dyrnt-pulse 2s ease-in-out infinite;
      }

      @keyframes dyrnt-pulse {
        0%, 100% { opacity: 1; }
        50% { opacity: 0.6; }
      }

      .dyrnt-title {
        font-size: 26px;
        font-weight: 700;
        color: #f0f0f0;
        margin: 0 0 8px;
        letter-spacing: -0.5px;
      }

      .dyrnt-subtitle {
        font-size: 17px;
        color: #b0b0b0;
        margin: 0 0 12px;
        font-weight: 400;
      }

      .dyrnt-subtitle em {
        color: #E8C547;
        font-style: italic;
      }

      .dyrnt-body {
        font-size: 14px;
        color: #808080;
        margin: 0 0 32px;
        line-height: 1.5;
      }

      .dyrnt-actions {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .dyrnt-btn {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        padding: 14px 20px;
        border-radius: 12px;
        border: 1px solid transparent;
        font-size: 15px;
        font-weight: 600;
        cursor: pointer;
        transition: all 0.2s ease;
        font-family: inherit;
        line-height: 1.3;
      }

      .dyrnt-btn:focus-visible {
        outline: 2px solid #E8C547;
        outline-offset: 2px;
      }

      .dyrnt-btn-sub {
        font-size: 12px;
        font-weight: 400;
        opacity: 0.6;
        margin-top: 2px;
      }

      /* Yes, buy — subdued, not encouraged */
      .dyrnt-btn-buy {
        background: rgba(255, 255, 255, 0.05);
        color: #999;
        border-color: rgba(255, 255, 255, 0.1);
      }
      .dyrnt-btn-buy:hover {
        background: rgba(255, 255, 255, 0.1);
        color: #ccc;
      }

      /* Postpone — the recommended action */
      .dyrnt-btn-postpone {
        background: linear-gradient(135deg, #E8C547, #D4A017);
        color: #1a1a1e;
        box-shadow: 0 4px 20px rgba(232, 197, 71, 0.3);
      }
      .dyrnt-btn-postpone:hover {
        transform: translateY(-1px);
        box-shadow: 0 6px 28px rgba(232, 197, 71, 0.4);
      }
      .dyrnt-btn-postpone .dyrnt-btn-sub {
        color: rgba(26, 26, 30, 0.6);
      }

      /* Cancel & close — noticeable but secondary */
      .dyrnt-btn-cancel {
        background: rgba(220, 60, 60, 0.1);
        color: #e05555;
        border-color: rgba(220, 60, 60, 0.2);
      }
      .dyrnt-btn-cancel:hover {
        background: rgba(220, 60, 60, 0.2);
      }

      .dyrnt-footer {
        font-size: 12px;
        color: #555;
        margin: 20px 0 0;
        font-style: italic;
      }
    `;
  }
})();
