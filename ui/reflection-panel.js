// Right Speech - Reflection Panel Web Component
// Classic content script — no import/export. Uses window.RightSpeech namespace.

(function () {
  'use strict';

  window.RightSpeech = window.RightSpeech || {};

  // ~30 chars/sec = ~33ms per char
  var RENDER_INTERVAL_MS = 33;
  var FADE_DURATION_MS = 400;

  function buildStyles() {
    var tokenCSS = window.RightSpeech.buildTokenCSS
      ? window.RightSpeech.buildTokenCSS()
      : '';

    return [
      ':host {',
      '  ' + tokenCSS.split('\n').join('\n  '),
      '  position: absolute;',
      '  top: 8px;',
      '  right: 8px;',
      '  z-index: 10000;',
      '  display: none;',
      '  opacity: 0;',
      '  transition: opacity ' + FADE_DURATION_MS + 'ms ease;',
      '  pointer-events: none;',
      '}',
      '',
      ':host([open]) {',
      '  display: block;',
      '  pointer-events: auto;',
      '}',
      '',
      '.card {',
      '  background: var(--rs-color-bg, #faf8f5);',
      '  box-shadow: var(--rs-panel-shadow, 0 4px 24px rgba(61,50,41,0.12));',
      '  border-radius: var(--rs-radius, 12px);',
      '  max-width: var(--rs-max-width, 380px);',
      '  padding: var(--rs-padding, 24px);',
      '  position: relative;',
      '  font-family: var(--rs-font-serif, Georgia, "Times New Roman", serif);',
      '  color: var(--rs-color-text, #3d3229);',
      '}',
      '',
      '.close-btn {',
      '  position: absolute;',
      '  top: 12px;',
      '  right: 12px;',
      '  background: none;',
      '  border: none;',
      '  font-size: 18px;',
      '  color: var(--rs-color-text-light, #7a6b5d);',
      '  cursor: pointer;',
      '  padding: 4px 8px;',
      '  line-height: 1;',
      '  border-radius: 4px;',
      '  transition: background 200ms ease, color 200ms ease;',
      '}',
      '',
      '.close-btn:hover {',
      '  background: var(--rs-color-border, #e8e0d6);',
      '  color: var(--rs-color-text, #3d3229);',
      '}',
      '',
      '.onboarding {',
      '  font-style: italic;',
      '  font-size: 13px;',
      '  color: var(--rs-color-text-light, #7a6b5d);',
      '  margin-bottom: 12px;',
      '  line-height: 1.6;',
      '  display: none;',
      '}',
      '',
      '.onboarding.visible {',
      '  display: block;',
      '}',
      '',
      '.reflection {',
      '  font-size: var(--rs-font-size-reflection, 15px);',
      '  line-height: var(--rs-line-height, 1.7);',
      '  white-space: pre-wrap;',
      '  word-wrap: break-word;',
      '  min-height: 1.7em;',
      '  position: relative;',
      '}',
      '',
      '/* Blinking cursor while streaming */',
      '.reflection.streaming::after {',
      '  content: "";',
      '  display: inline-block;',
      '  width: 2px;',
      '  height: 1em;',
      '  background-color: var(--rs-color-primary, #6b5744);',
      '  margin-left: 1px;',
      '  vertical-align: text-bottom;',
      '  animation: blink 800ms step-end infinite;',
      '}',
      '',
      '@keyframes blink {',
      '  0%, 100% { opacity: 1; }',
      '  50% { opacity: 0; }',
      '}',
      '',
      '@keyframes fadeIn {',
      '  from { opacity: 0; }',
      '  to { opacity: 1; }',
      '}'
    ].join('\n');
  }

  class RightSpeechReflection extends HTMLElement {
    static get observedAttributes() {
      return ['open'];
    }

    constructor() {
      super();

      var shadow = this.attachShadow({ mode: 'open' });

      // Build style element (static CSS, safe to use textContent)
      var styleEl = document.createElement('style');
      styleEl.textContent = buildStyles();
      shadow.appendChild(styleEl);

      // Card container
      var card = document.createElement('div');
      card.className = 'card';

      // Close button
      var closeBtn = document.createElement('button');
      closeBtn.className = 'close-btn';
      closeBtn.textContent = '\u00d7';
      closeBtn.setAttribute('aria-label', 'Close reflection');
      card.appendChild(closeBtn);

      // Onboarding area
      var onboarding = document.createElement('div');
      onboarding.className = 'onboarding';
      card.appendChild(onboarding);

      // Reflection text area
      var reflection = document.createElement('div');
      reflection.className = 'reflection';
      card.appendChild(reflection);

      shadow.appendChild(card);

      // Store references
      this._card = card;
      this._closeBtn = closeBtn;
      this._onboardingEl = onboarding;
      this._reflectionEl = reflection;

      // Streaming state
      this._buffer = '';         // Text waiting to be rendered
      this._rendered = '';       // Text already rendered on screen
      this._renderTimer = null;  // Interval ID for paced rendering
      this._streamEnded = false; // Whether appendText is done

      // Bind event handlers
      this._onCloseClick = this.hide.bind(this);
      this._onKeyDown = this._handleKeyDown.bind(this);
      this._onClickOutside = this._handleClickOutside.bind(this);
    }

    connectedCallback() {
      this._closeBtn.addEventListener('click', this._onCloseClick);
      document.addEventListener('keydown', this._onKeyDown);
      document.addEventListener('mousedown', this._onClickOutside);
    }

    disconnectedCallback() {
      this._closeBtn.removeEventListener('click', this._onCloseClick);
      document.removeEventListener('keydown', this._onKeyDown);
      document.removeEventListener('mousedown', this._onClickOutside);
      this._stopRenderLoop();
    }

    attributeChangedCallback(name, oldValue, newValue) {
      if (name === 'open') {
        if (newValue !== null) {
          // Opening — trigger fade-in
          this._fadeIn();
        }
      }
    }

    // --- Public API ---

    /**
     * Show the panel (sets open attribute, triggers fade-in).
     */
    show() {
      this.setAttribute('open', '');
    }

    /**
     * Hide the panel (removes open attribute, dispatches panel-closed).
     */
    hide() {
      this._stopRenderLoop();
      this.style.opacity = '0';
      var self = this;
      setTimeout(function () {
        self.removeAttribute('open');
        self.style.opacity = '';
        self.dispatchEvent(
          new CustomEvent('panel-closed', {
            bubbles: true,
            composed: true
          })
        );
      }, FADE_DURATION_MS);
    }

    /**
     * Append text to the streaming buffer. Starts the render loop if needed.
     */
    appendText(text) {
      this._buffer += text;
      this._streamEnded = false;
      this._reflectionEl.classList.add('streaming');
      this._startRenderLoop();
    }

    /**
     * Signal that no more text will be appended. The render loop will
     * finish draining the buffer and then remove the streaming cursor.
     */
    streamEnd() {
      this._streamEnded = true;
      // If buffer is already fully rendered, clean up immediately
      if (this._buffer.length === 0 && this._renderTimer === null) {
        this._reflectionEl.classList.remove('streaming');
      }
    }

    /**
     * Show an onboarding message above the reflection content.
     */
    showOnboarding(text) {
      this._onboardingEl.textContent = text;
      this._onboardingEl.classList.add('visible');
    }

    /**
     * Clear all content and reset state.
     */
    clear() {
      this._stopRenderLoop();
      this._buffer = '';
      this._rendered = '';
      this._streamEnded = false;
      this._reflectionEl.textContent = '';
      this._reflectionEl.classList.remove('streaming');
      this._onboardingEl.textContent = '';
      this._onboardingEl.classList.remove('visible');
    }

    // --- Private methods ---

    _fadeIn() {
      var self = this;
      // Force a reflow so the display:block takes effect before opacity transition
      void this.offsetHeight;
      requestAnimationFrame(function () {
        self.style.opacity = '1';
      });
    }

    _startRenderLoop() {
      if (this._renderTimer !== null) {
        return; // Already running
      }
      var self = this;
      this._renderTimer = setInterval(function () {
        if (self._buffer.length > 0) {
          // Render next character from buffer
          var ch = self._buffer[0];
          self._buffer = self._buffer.slice(1);
          self._rendered += ch;
          self._reflectionEl.textContent = self._rendered;
        } else if (self._streamEnded) {
          // Buffer drained and stream ended — stop
          self._stopRenderLoop();
          self._reflectionEl.classList.remove('streaming');
        }
        // If buffer is empty but stream hasn't ended, keep the loop running
        // so it can pick up new text from appendText()
      }, RENDER_INTERVAL_MS);
    }

    _stopRenderLoop() {
      if (this._renderTimer !== null) {
        clearInterval(this._renderTimer);
        this._renderTimer = null;
      }
    }

    _handleKeyDown(e) {
      if (e.key === 'Escape' && this.hasAttribute('open')) {
        this.hide();
      }
    }

    _handleClickOutside(e) {
      if (!this.hasAttribute('open')) {
        return;
      }
      // Check if the click target is inside this element's shadow DOM or the element itself
      var path = e.composedPath ? e.composedPath() : [];
      if (path.indexOf(this) === -1) {
        this.hide();
      }
    }
  }

  var registry = window.customElements || globalThis.customElements;
  if (registry && !registry.get('right-speech-reflection')) {
    registry.define('right-speech-reflection', RightSpeechReflection);
  }

  window.RightSpeech.ReflectionPanel = RightSpeechReflection;
})();
