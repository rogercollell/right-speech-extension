// Right Speech - Gmail Adapter Entry Point
// Classic content script — no import/export. Loaded last in manifest content_scripts.
// Wires together detector, injector, and background streaming port.

(function () {
  'use strict';

  // ---------------------------------------------------------------------------
  // Per-compose state (WeakMap auto-cleans when Gmail removes DOM elements)
  // ---------------------------------------------------------------------------

  var composeState = new WeakMap();
  var MOUNT_RETRY_DELAY_MS = 250;
  var MOUNT_RETRY_ATTEMPTS = 12;

  // ---------------------------------------------------------------------------
  // Settings (cached, updated via storage change listener)
  // ---------------------------------------------------------------------------

  var settings = {
    practiceActive: true,
    autoReveal: false,
    onboardingShown: false
  };

  function hasReflectionApi(reflection) {
    return !!reflection &&
      typeof reflection.clear === 'function' &&
      typeof reflection.appendText === 'function' &&
      typeof reflection.streamEnd === 'function';
  }

  function hasPresenceApi(presence) {
    return !!presence && 'state' in presence;
  }

  function isComposeStateValid(state) {
    return !!state &&
      hasPresenceApi(state.presence) &&
      hasReflectionApi(state.reflection);
  }

  /**
   * Load settings from the service worker and merge into the local cache.
   */
  function loadSettings() {
    chrome.runtime.sendMessage({ type: 'GET_SETTINGS' }, function (resp) {
      if (resp) {
        settings.practiceActive = resp.practiceActive !== false;
        settings.autoReveal = resp.autoReveal === true;
        settings.onboardingShown = resp.onboardingShown === true;
      }
    });
  }

  // Initial load
  loadSettings();

  function initializeCompose(container, components) {
    var existingState = composeState.get(container);
    if (existingState) {
      return existingState;
    }

    var state = {
      debounceTimer: null,
      currentPort: null,
      presence: components.presence,
      reflection: components.reflection,
      lastHash: null
    };
    composeState.set(container, state);

    components.presence.addEventListener('presence-click', function () {
      if (state.reflection.hasAttribute('open')) {
        state.reflection.hide();
      } else {
        state.reflection.show();
      }
    });

    return state;
  }

  function mountCompose(container) {
    var state = composeState.get(container);
    if (isComposeStateValid(state)) {
      return state;
    }

    if (state) {
      if (state.debounceTimer) {
        clearTimeout(state.debounceTimer);
      }
      if (state.currentPort) {
        try {
          state.currentPort.disconnect();
        } catch (e) {
          // Ignore already-disconnected ports.
        }
      }
      composeState.delete(container);
      window.RightSpeech.injector.unmount(container);
    }

    var components = window.RightSpeech.injector.mount(container);
    if (!components) {
      return null;
    }

    return initializeCompose(container, components);
  }

  function retryMountCompose(container, attemptsLeft) {
    if (!settings.practiceActive || !container || !document.contains(container)) {
      return;
    }

    if (mountCompose(container) || attemptsLeft <= 0) {
      return;
    }

    setTimeout(function () {
      retryMountCompose(container, attemptsLeft - 1);
    }, MOUNT_RETRY_DELAY_MS);
  }

  function mountExistingComposeWindows() {
    var selectors = window.RightSpeech.detector.COMPOSE_BODY_SELECTORS;
    var seenContainers = new WeakSet();

    for (var i = 0; i < selectors.length; i++) {
      var bodies = document.querySelectorAll(selectors[i]);
      for (var j = 0; j < bodies.length; j++) {
        var container = window.RightSpeech.detector.findComposeContainer(bodies[j]);
        if (!container || seenContainers.has(container)) {
          continue;
        }

        seenContainers.add(container);
        retryMountCompose(container, MOUNT_RETRY_ATTEMPTS);
      }
    }
  }

  // Listen for storage changes (from popup settings, etc.)
  chrome.storage.onChanged.addListener(function (changes) {
    if (changes.practiceActive) {
      settings.practiceActive = changes.practiceActive.newValue !== false;

      // When practice is deactivated, hide all presence indicators
      if (!settings.practiceActive) {
        document.querySelectorAll('right-speech-presence').forEach(function (el) {
          el.style.display = 'none';
        });
      } else {
        document.querySelectorAll('right-speech-presence').forEach(function (el) {
          el.style.display = '';
        });
        mountExistingComposeWindows();
      }
    }
    if (changes.autoReveal) {
      settings.autoReveal = changes.autoReveal.newValue === true;
    }
    if (changes.onboardingShown) {
      settings.onboardingShown = changes.onboardingShown.newValue === true;
    }
  });

  // ---------------------------------------------------------------------------
  // requestAnalysis
  // ---------------------------------------------------------------------------

  var ONBOARDING_MESSAGE =
    'This is a space for practicing mindful communication. ' +
    "I'll offer gentle reflections on your emails \u2014 never judgment. " +
    "You're always free to send exactly what you wish.";

  /**
   * Run a streaming analysis for the given compose container.
   *
   * @param {Element} container  The compose container element.
   */
  function requestAnalysis(container) {
    var state = mountCompose(container);
    if (!state) {
      return;
    }

    // Skip if the reflection custom element failed to upgrade (e.g. after
    // extension reload without page reload). The presence dot may still
    // animate, but we cannot display reflections.
    if (!hasReflectionApi(state.reflection)) {
      return;
    }

    // Check if practice is active
    if (!settings.practiceActive) {
      return;
    }

    // Extract email data from the compose container
    var email = window.RightSpeech.detector.extractEmail(container);
    if (!email || !email.body || email.body.length < 12) {
      return;
    }

    // Set presence to reflecting
    if (state.presence) {
      state.presence.state = 'reflecting';
    }

    // Clear the reflection panel for a new analysis
    if (state.reflection) {
      state.reflection.clear();
    }

    // Disconnect any existing port from a previous analysis
    if (state.currentPort) {
      try {
        state.currentPort.disconnect();
      } catch (e) {
        // Port may already be disconnected — ignore
      }
      state.currentPort = null;
    }

    // Open a new streaming port to the service worker
    var port = chrome.runtime.connect({ name: 'right-speech-stream' });
    state.currentPort = port;
    var receivedFirstChunk = false;

    port.onMessage.addListener(function (msg) {
      // Guard: if this port was replaced by a newer analysis, ignore messages
      if (state.currentPort !== port) {
        return;
      }

      if (msg.type === 'STREAM_CHUNK') {
        // Show onboarding on first-ever chunk
        if (!receivedFirstChunk) {
          receivedFirstChunk = true;

          if (!settings.onboardingShown && state.reflection) {
            state.reflection.showOnboarding(ONBOARDING_MESSAGE);
            settings.onboardingShown = true;
            chrome.storage.local.set({ onboardingShown: true });
          }
        }

        // Append the streamed text to the reflection panel
        if (state.reflection) {
          state.reflection.appendText(msg.text);
        }

        // Auto-reveal the panel if the setting is on
        if (settings.autoReveal && state.reflection) {
          state.reflection.show();
        }

        // Set presence to spoken (reflection is available)
        if (state.presence) {
          state.presence.state = 'spoken';
        }
      }

      if (msg.type === 'STREAM_END') {
        if (state.reflection) {
          state.reflection.streamEnd();
        }
      }

      if (msg.type === 'STREAM_ERROR') {
        // Silent failure — reset presence to resting
        if (state.presence) {
          state.presence.state = 'resting';
        }
      }
    });

    port.onDisconnect.addListener(function () {
      // If still reflecting when port disconnects, reset to resting
      if (
        state.presence &&
        state.presence.state === 'reflecting'
      ) {
        state.presence.state = 'resting';
      }
      // Clear port reference if it is still the current one
      if (state.currentPort === port) {
        state.currentPort = null;
      }
    });

    // Send the analysis request
    port.postMessage({
      type: 'ANALYZE',
      body: email.body,
      subject: email.subject,
      to: email.to
    });
  }

  // ---------------------------------------------------------------------------
  // onComposeDetected
  // ---------------------------------------------------------------------------

  /**
   * Called when the detector finds a new compose window.
   *
   * @param {Element} container  The compose container element.
   * @param {Element} bodyEl     The compose body (contenteditable) element.
   */
  function onComposeDetected(container, bodyEl) {
    if (!settings.practiceActive) {
      return;
    }

    // Gmail often renders the toolbar after the body. Retry a few times
    // instead of giving up permanently if the first mount misses it.
    retryMountCompose(container, MOUNT_RETRY_ATTEMPTS);
  }

  // ---------------------------------------------------------------------------
  // onComposeInput
  // ---------------------------------------------------------------------------

  var DEBOUNCE_MS = 1500;

  /**
   * Called when the user types in a compose body.
   *
   * @param {Element} container  The compose container element.
   */
  function onComposeInput(container) {
    if (!settings.practiceActive) {
      return;
    }

    var state = composeState.get(container);
    if (!state) {
      state = mountCompose(container);
    }

    if (!state) {
      return;
    }

    // Set presence to listening (user is typing)
    if (state.presence) {
      state.presence.state = 'listening';
    }

    // Clear existing debounce timer
    if (state.debounceTimer) {
      clearTimeout(state.debounceTimer);
    }

    // Start a new debounce timer
    state.debounceTimer = setTimeout(function () {
      state.debounceTimer = null;
      requestAnalysis(container);
    }, DEBOUNCE_MS);
  }

  // ---------------------------------------------------------------------------
  // Start
  // ---------------------------------------------------------------------------

  window.RightSpeech.detector.observeCompose({
    onComposeDetected: onComposeDetected,
    onComposeInput: onComposeInput
  });
})();
