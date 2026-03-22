/**
 * Compose field detection.
 *
 * Finds editable text fields across different web apps (Gmail, Slack, WhatsApp Web, etc.)
 * and watches for dynamically injected fields via MutationObserver.
 */

const ComposeDetector = (() => {
  const ATTR_MARKER = 'data-rs-attached';

  /**
   * Site-specific selectors for known compose fields.
   * These take priority over the generic selectors for better precision.
   */
  const SITE_SELECTORS = [
    // Gmail compose body
    'div.Am.Al.editable[contenteditable="true"]',
    // Gmail reply
    'div[aria-label="Message Body"][contenteditable="true"]',
    // Slack message input
    'div.ql-editor[contenteditable="true"]',
    // Slack (newer versions)
    'div[data-qa="message_input"] div[contenteditable="true"]',
    // WhatsApp Web
    'div[contenteditable="true"][data-tab="10"]',
    // WhatsApp Web (footer compose)
    'footer div[contenteditable="true"]',
    // Microsoft Teams
    'div[data-tid="ckeditor"] div[contenteditable="true"]',
    // Discord
    'div[role="textbox"][contenteditable="true"]',
  ];

  /**
   * Generic selectors — catch-all for unknown sites.
   */
  const GENERIC_SELECTORS = [
    'textarea',
    '[contenteditable="true"][role="textbox"]',
    '[contenteditable="true"]:not([aria-hidden="true"])',
  ];

  /**
   * Elements to ignore — too small, hidden, or not real compose fields.
   */
  function shouldIgnore(el) {
    // Skip if already attached
    if (el.hasAttribute(ATTR_MARKER)) return true;

    // Skip hidden elements
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return true;
    if (el.offsetWidth === 0 && el.offsetHeight === 0) return true;

    // Skip very small elements (likely not real compose fields)
    const rect = el.getBoundingClientRect();
    if (rect.width < 50 || rect.height < 20) return true;

    // Skip elements with aria-hidden
    if (el.getAttribute('aria-hidden') === 'true') return true;

    // Skip search inputs
    const type = el.getAttribute('type');
    if (type === 'search' || type === 'password' || type === 'email') return true;
    const role = el.getAttribute('role');
    if (role === 'search' || role === 'searchbox') return true;

    // Skip single-line inputs (not useful for message composition)
    if (el.tagName === 'INPUT') return true;

    return false;
  }

  /**
   * Find all compose fields currently in the DOM.
   * @returns {HTMLElement[]}
   */
  function findAll() {
    const found = new Set();

    // Try site-specific selectors first
    for (const sel of SITE_SELECTORS) {
      try {
        document.querySelectorAll(sel).forEach((el) => {
          if (!shouldIgnore(el)) found.add(el);
        });
      } catch (_) {
        // Selector might be invalid on some pages — skip
      }
    }

    // Then generic selectors
    for (const sel of GENERIC_SELECTORS) {
      try {
        document.querySelectorAll(sel).forEach((el) => {
          if (!shouldIgnore(el)) found.add(el);
        });
      } catch (_) {
        // Skip
      }
    }

    return Array.from(found);
  }

  /**
   * Mark an element as having the RS button attached.
   */
  function markAttached(el) {
    el.setAttribute(ATTR_MARKER, 'true');
  }

  /**
   * Check if an element already has the RS button.
   */
  function isAttached(el) {
    return el.hasAttribute(ATTR_MARKER);
  }

  /**
   * Extract text content from a compose field.
   * @param {HTMLElement} el
   * @returns {string}
   */
  function extractText(el) {
    if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
      return el.value;
    }
    // contenteditable — use innerText to preserve line breaks
    return el.innerText || '';
  }

  /**
   * Replace text content in a compose field.
   * Dispatches input events so frameworks (React, etc.) detect the change.
   * @param {HTMLElement} el
   * @param {string} newText
   */
  function replaceText(el, newText) {
    if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
      // Use native setter to bypass React's synthetic event system
      const nativeSetter = Object.getOwnPropertyDescriptor(
        window.HTMLTextAreaElement.prototype,
        'value'
      )?.set || Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        'value'
      )?.set;

      if (nativeSetter) {
        nativeSetter.call(el, newText);
      } else {
        el.value = newText;
      }
    } else {
      // contenteditable
      el.innerText = newText;
    }

    // Dispatch events so the app picks up the change
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  /**
   * Start observing the DOM for new compose fields.
   * Calls `onFound(element)` for each new field discovered.
   * @param {function(HTMLElement): void} onFound
   */
  function observe(onFound) {
    // Initial scan
    for (const el of findAll()) {
      if (!isAttached(el)) {
        onFound(el);
      }
    }

    // Watch for dynamically added fields
    const observer = new MutationObserver((mutations) => {
      // Debounce: only scan once per animation frame
      if (observer._pending) return;
      observer._pending = true;
      requestAnimationFrame(() => {
        observer._pending = false;
        for (const el of findAll()) {
          if (!isAttached(el)) {
            onFound(el);
          }
        }
      });
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
    });

    return observer;
  }

  return { findAll, markAttached, isAttached, extractText, replaceText, observe };
})();

if (typeof window !== 'undefined') {
  window.ComposeDetector = ComposeDetector;
}
