// Right Speech - Gmail Compose Detector
// Classic content script — no import/export. Uses window.RightSpeech.detector namespace.

(function () {
  'use strict';

  window.RightSpeech = window.RightSpeech || {};

  // ---------------------------------------------------------------------------
  // Selector arrays (ARIA-first, class fallback)
  // ---------------------------------------------------------------------------

  var COMPOSE_BODY_SELECTORS = [
    'div[role="textbox"][aria-label*="Body"]',
    'div[role="textbox"][aria-label*="Message Body"]',
    'div[role="textbox"][g_editable="true"]',
    'div[g_editable="true"]',
    'div.Am.Al.editable[contenteditable="true"]',
    'div[contenteditable="true"][aria-label*="Body"]'
  ];

  var COMPOSE_CONTAINER_SELECTORS = [
    'div[role="dialog"]',
    'div.AD',
    'form'
  ];

  var CONTAINER_ACTION_SELECTORS = [
    '[role="button"][data-tooltip*="Send"]',
    '[role="button"][data-tooltip*="Enviar"]',
    '[role="button"][data-tooltip*="Envoyer"]',
    '[role="button"][aria-label*="Send"]',
    '[role="button"][aria-label*="Enviar"]',
    '[role="button"][aria-label*="Envoyer"]',
    'div.T-I.J-J5-Ji.aoO.v7.T-I-atl',
    'div.T-I.T-I-atl'
  ];

  var SUBJECT_SELECTORS = [
    'input[name="subjectbox"]',
    'input[aria-label="Subject"]',
    'input[aria-label*="Subject"]'
  ];

  var RECIPIENT_SELECTORS = [
    'input[name="to"]',
    'input[aria-label*="To"]',
    'input[aria-label*="Recipients"]'
  ];

  // Selectors for elements to strip when extracting body text
  var STRIP_BODY_SELECTORS = [
    '.gmail_quote',
    '[data-smartmail="gmail_quote"]',
    'blockquote',
    '.gmail_signature',
    '[data-smartmail="gmail_signature"]'
  ];

  // Zero-width and invisible Unicode characters
  var ZERO_WIDTH_RE = /[\u200B\u200C\u200D\u200E\u200F\u2060\uFEFF]/g;

  // ---------------------------------------------------------------------------
  // Utility: queryFirst
  // ---------------------------------------------------------------------------

  /**
   * Try each selector in order against the given root and return the first
   * matching element, or null if none match.
   *
   * @param {Element|Document} root
   * @param {string[]} selectors
   * @returns {Element|null}
   */
  function queryFirst(root, selectors) {
    for (var i = 0; i < selectors.length; i++) {
      var el = root.querySelector(selectors[i]);
      if (el) {
        return el;
      }
    }
    return null;
  }

  // ---------------------------------------------------------------------------
  // findComposeContainer
  // ---------------------------------------------------------------------------

  /**
   * Walk up the DOM from a compose body element to find its container.
   * Uses COMPOSE_CONTAINER_SELECTORS in order, falling back to parentElement.
   *
   * @param {Element} bodyEl
   * @returns {Element|null}
   */
  function findComposeContainer(bodyEl) {
    for (var i = 0; i < COMPOSE_CONTAINER_SELECTORS.length; i++) {
      var container = bodyEl.closest(COMPOSE_CONTAINER_SELECTORS[i]);
      if (container) {
        return container;
      }
    }

    // Fallback: walk up until we find an ancestor that also contains
    // a likely send button. Gmail's wrapper classes vary across layouts.
    var current = bodyEl.parentElement;
    while (current && current !== document.body) {
      if (queryFirst(current, CONTAINER_ACTION_SELECTORS)) {
        return current;
      }
      current = current.parentElement;
    }

    return bodyEl.parentElement;
  }

  // ---------------------------------------------------------------------------
  // extractBodyText
  // ---------------------------------------------------------------------------

  /**
   * Clone the compose body, remove quoted text / signatures / blockquotes,
   * and return clean plaintext.
   *
   * @param {Element} bodyEl
   * @returns {string}
   */
  function extractBodyText(bodyEl) {
    var clone = bodyEl.cloneNode(true);

    for (var i = 0; i < STRIP_BODY_SELECTORS.length; i++) {
      var nodes = clone.querySelectorAll(STRIP_BODY_SELECTORS[i]);
      for (var j = 0; j < nodes.length; j++) {
        nodes[j].remove();
      }
    }

    var text = clone.textContent || '';

    // Strip zero-width characters
    text = text.replace(ZERO_WIDTH_RE, '');

    // Normalize whitespace: collapse 3+ newlines to 2, collapse runs of spaces
    text = text.replace(/\n{3,}/g, '\n\n');
    text = text.replace(/ {2,}/g, ' ');

    return text.trim();
  }

  // ---------------------------------------------------------------------------
  // extractEmail
  // ---------------------------------------------------------------------------

  /**
   * Extract structured email data from a compose container.
   *
   * @param {Element} container
   * @returns {{ body: string, subject: string, to: string } | null}
   */
  function extractEmail(container) {
    var bodyEl = queryFirst(container, COMPOSE_BODY_SELECTORS);
    if (!bodyEl) {
      return null;
    }

    var subjectEl = queryFirst(container, SUBJECT_SELECTORS);
    var recipientEl = queryFirst(container, RECIPIENT_SELECTORS);

    return {
      body: extractBodyText(bodyEl),
      subject: subjectEl ? subjectEl.value.trim() : '',
      to: recipientEl ? recipientEl.value.trim() : ''
    };
  }

  // ---------------------------------------------------------------------------
  // observeCompose
  // ---------------------------------------------------------------------------

  /**
   * Start watching for Gmail compose windows.
   *
   * Uses a MutationObserver on document.body to detect new compose windows and
   * input listeners to track user typing.
   *
   * @param {Object} callbacks
   * @param {function(Element, Element): void} callbacks.onComposeDetected
   *   Called when a new compose window is found. Receives (container, bodyEl).
   * @param {function(Element): void} callbacks.onComposeInput
   *   Called when the user types in a compose body. Receives (container).
   * @returns {MutationObserver}  The observer instance (call .disconnect() to stop).
   */
  function observeCompose(callbacks) {
    var onComposeDetected = callbacks.onComposeDetected;
    var onComposeInput = callbacks.onComposeInput;
    var seen = new WeakSet();

    /**
     * Check a single body element: if it hasn't been seen, register it and
     * fire the onComposeDetected callback.
     */
    function processBodyEl(bodyEl) {
      if (seen.has(bodyEl)) {
        return;
      }

      var container = findComposeContainer(bodyEl);
      if (!container) {
        return;
      }

      seen.add(bodyEl);

      if (typeof onComposeDetected === 'function') {
        onComposeDetected(container, bodyEl);
      }

      if (typeof onComposeInput === 'function') {
        bodyEl.addEventListener('input', function () {
          onComposeInput(container);
        });
      }
    }

    /**
     * Scan the entire document for compose body elements.
     */
    function scan() {
      for (var i = 0; i < COMPOSE_BODY_SELECTORS.length; i++) {
        var elements = document.querySelectorAll(COMPOSE_BODY_SELECTORS[i]);
        for (var j = 0; j < elements.length; j++) {
          processBodyEl(elements[j]);
        }
      }
    }

    // Initial scan for compose windows already in the DOM
    scan();

    // Watch for DOM mutations that may introduce new compose windows
    var observer = new MutationObserver(function () {
      scan();
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true
    });

    return observer;
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  window.RightSpeech.detector = {
    COMPOSE_BODY_SELECTORS: COMPOSE_BODY_SELECTORS,
    COMPOSE_CONTAINER_SELECTORS: COMPOSE_CONTAINER_SELECTORS,
    SUBJECT_SELECTORS: SUBJECT_SELECTORS,
    RECIPIENT_SELECTORS: RECIPIENT_SELECTORS,
    queryFirst: queryFirst,
    findComposeContainer: findComposeContainer,
    extractBodyText: extractBodyText,
    extractEmail: extractEmail,
    observeCompose: observeCompose
  };
})();
