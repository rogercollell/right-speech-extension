// Right Speech - Gmail UI Injector
// Classic content script — no import/export. Uses window.RightSpeech.injector namespace.

(function () {
  'use strict';

  window.RightSpeech = window.RightSpeech || {};

  // ---------------------------------------------------------------------------
  // Send-button selectors (ARIA-first, i18n variants, class fallback)
  // ---------------------------------------------------------------------------

  var SEND_BUTTON_SELECTORS = [
    '[role="button"][data-tooltip*="Send"]',
    '[role="button"][data-tooltip*="Enviar"]',
    '[role="button"][data-tooltip*="Envoyer"]',
    '[role="button"][aria-label*="Send"]',
    '[role="button"][aria-label*="Enviar"]',
    '[role="button"][aria-label*="Envoyer"]',
    'div.T-I.J-J5-Ji.aoO.v7.T-I-atl',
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

  function hasReflectionApi(el) {
    return !!el &&
      typeof el.clear === 'function' &&
      typeof el.appendText === 'function' &&
      typeof el.streamEnd === 'function';
  }

  function hasPresenceApi(el) {
    return !!el && typeof el.addEventListener === 'function' && 'state' in el;
  }

  function createPresenceElement() {
    if (window.RightSpeech && window.RightSpeech.PresenceIndicator) {
      try {
        return new window.RightSpeech.PresenceIndicator();
      } catch (e) {
        // Fall back to createElement if constructor instantiation fails.
      }
    }

    return document.createElement('right-speech-presence');
  }

  function createReflectionElement() {
    if (window.RightSpeech && window.RightSpeech.ReflectionPanel) {
      try {
        return new window.RightSpeech.ReflectionPanel();
      } catch (e) {
        // Fall back to createElement if constructor instantiation fails.
      }
    }

    return document.createElement('right-speech-reflection');
  }

  // ---------------------------------------------------------------------------
  // findToolbarArea
  // ---------------------------------------------------------------------------

  /**
   * Locate the send button for the given compose container.
   *
   * @param {Element} container  The compose container element.
   * @returns {Element|null}  The send button element, or null.
   */
  function findSendButton(container) {
    var current = container;
    while (current) {
      var sendBtn = queryFirst(current, SEND_BUTTON_SELECTORS);
      if (sendBtn) {
        return sendBtn;
      }
      current = current.parentElement;
    }
    return null;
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
    var existingPresence = container.querySelector('right-speech-presence');
    var existingReflection = container.querySelector('right-speech-reflection');

    // Reuse existing components when they expose the expected API.
    if (hasPresenceApi(existingPresence) && hasReflectionApi(existingReflection)) {
      return {
        presence: existingPresence,
        reflection: existingReflection
      };
    }

    // Clear stale/broken nodes left behind by previous content script loads.
    if (existingPresence) {
      existingPresence.remove();
    }
    if (existingReflection) {
      existingReflection.remove();
    }

    var sendBtn = findSendButton(container);
    if (!sendBtn) {
      return null;
    }

    // Ensure the compose container is a positioning context for the
    // reflection panel's position: absolute.
    var computedPosition = window.getComputedStyle(container).position;
    if (computedPosition === 'static' || computedPosition === '') {
      container.style.position = 'relative';
    }

    // Create and append the presence indicator near the send button
    var presence = createPresenceElement();
    sendBtn.insertAdjacentElement('afterend', presence);

    // Create and append the reflection panel inside the container
    var reflection = createReflectionElement();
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
    findSendButton: findSendButton,
    mount: mount,
    unmount: unmount
  };
})();
