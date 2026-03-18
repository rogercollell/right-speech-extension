// Right Speech - Gmail UI Injector
// Classic content script — no import/export. Uses window.RightSpeech.injector namespace.

(function () {
  'use strict';

  window.RightSpeech = window.RightSpeech || {};

  // ---------------------------------------------------------------------------
  // Send-button selectors (ARIA-first, i18n variants, class fallback)
  // ---------------------------------------------------------------------------

  var SEND_BUTTON_SELECTORS = [
    '[data-tooltip="Send"]',
    '[data-tooltip="Enviar"]',
    '[data-tooltip="Envoyer"]',
    'div.T-I.T-I-atl'
  ];

  // ---------------------------------------------------------------------------
  // Utility: queryFirst
  // ---------------------------------------------------------------------------

  /**
   * Try each selector in order against the given root and return the first
   * matching element, or null if none match.
   *
   * @param {Element} root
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
  // findToolbarArea
  // ---------------------------------------------------------------------------

  /**
   * Locate the toolbar row that contains the send button inside the given
   * compose container. Returns the send button's parent row so that the
   * presence indicator can be appended next to it.
   *
   * @param {Element} container  The compose container element.
   * @returns {Element|null}  The parent row of the send button, or null.
   */
  function findToolbarArea(container) {
    var sendBtn = queryFirst(container, SEND_BUTTON_SELECTORS);
    if (!sendBtn) {
      return null;
    }
    return sendBtn.parentElement;
  }

  // ---------------------------------------------------------------------------
  // mount
  // ---------------------------------------------------------------------------

  /**
   * Mount the Right Speech Web Components into a Gmail compose container.
   *
   * Creates a <right-speech-presence> element (appended to the toolbar area
   * near the send button) and a <right-speech-reflection> element (appended
   * to the container). Ensures the container has position: relative so the
   * reflection panel's position: absolute anchors correctly.
   *
   * Skips mounting if elements are already present in the container.
   *
   * @param {Element} container  The compose container element.
   * @returns {{ presence: HTMLElement, reflection: HTMLElement } | null}
   */
  function mount(container) {
    // Skip if already mounted
    if (
      container.querySelector('right-speech-presence') ||
      container.querySelector('right-speech-reflection')
    ) {
      return null;
    }

    var toolbarArea = findToolbarArea(container);
    if (!toolbarArea) {
      return null;
    }

    // Ensure the compose container is a positioning context for the
    // reflection panel's position: absolute.
    var computedPosition = window.getComputedStyle(container).position;
    if (computedPosition === 'static' || computedPosition === '') {
      container.style.position = 'relative';
    }

    // Create and append the presence indicator near the send button
    var presence = document.createElement('right-speech-presence');
    toolbarArea.appendChild(presence);

    // Create and append the reflection panel inside the container
    var reflection = document.createElement('right-speech-reflection');
    container.appendChild(reflection);

    return { presence: presence, reflection: reflection };
  }

  // ---------------------------------------------------------------------------
  // unmount
  // ---------------------------------------------------------------------------

  /**
   * Remove Right Speech Web Components from a compose container.
   *
   * @param {Element} container  The compose container element.
   */
  function unmount(container) {
    var presence = container.querySelector('right-speech-presence');
    if (presence) {
      presence.remove();
    }

    var reflection = container.querySelector('right-speech-reflection');
    if (reflection) {
      reflection.remove();
    }
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  window.RightSpeech.injector = {
    SEND_BUTTON_SELECTORS: SEND_BUTTON_SELECTORS,
    findToolbarArea: findToolbarArea,
    mount: mount,
    unmount: unmount
  };
})();
