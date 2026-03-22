// Right Speech - Presence Indicator Web Component
// Classic content script — no import/export. Uses window.RightSpeech namespace.

(function () {
  'use strict';

  window.RightSpeech = window.RightSpeech || {};

  var STATES = ['resting', 'listening', 'reflecting', 'spoken'];

  function buildStyles() {
    var tokenCSS = window.RightSpeech.buildTokenCSS
      ? window.RightSpeech.buildTokenCSS()
      : '';

    return [
      ':host {',
      '  ' + tokenCSS.split('\n').join('\n  '),
      '  display: inline-block;',
      '  cursor: pointer;',
      '  -webkit-user-select: none;',
      '  user-select: none;',
      '}',
      '',
      '.dot {',
      '  width: var(--rs-presence-size-small, 10px);',
      '  height: var(--rs-presence-size-small, 10px);',
      '  border-radius: 50%;',
      '  background-color: var(--rs-color-primary, #6b5744);',
      '  opacity: 0.3;',
      '  transition: all var(--rs-transition-slow, 400ms) ease;',
      '  will-change: transform, opacity;',
      '}',
      '',
      '/* Resting: small dot, low opacity */',
      ':host([state="resting"]) .dot {',
      '  width: var(--rs-presence-size-small, 10px);',
      '  height: var(--rs-presence-size-small, 10px);',
      '  opacity: 0.3;',
      '  animation: none;',
      '}',
      '',
      '/* Listening: breathing animation at 4s cycle */',
      ':host([state="listening"]) .dot {',
      '  animation: breathe var(--rs-breathe-cycle, 4s) ease-in-out infinite;',
      '}',
      '',
      '/* Reflecting: faster breathing at 2.5s cycle */',
      ':host([state="reflecting"]) .dot {',
      '  animation: breathe 2.5s ease-in-out infinite;',
      '}',
      '',
      '/* Spoken: larger dot, golden color, higher opacity */',
      ':host([state="spoken"]) .dot {',
      '  width: var(--rs-presence-size-large, 12px);',
      '  height: var(--rs-presence-size-large, 12px);',
      '  background-color: var(--rs-color-accent, #c5a55a);',
      '  opacity: 0.85;',
      '  animation: none;',
      '}',
      '',
      '@keyframes breathe {',
      '  0%, 100% {',
      '    transform: scale(1);',
      '    opacity: 0.4;',
      '  }',
      '  50% {',
      '    transform: scale(1.25);',
      '    opacity: 0.7;',
      '  }',
      '}',
      '',
      ':host(:focus) {',
      '  outline: 2px solid var(--rs-color-accent, #c5a55a);',
      '  outline-offset: 4px;',
      '  border-radius: 50%;',
      '}'
    ].join('\n');
  }

  class RightSpeechPresence extends HTMLElement {
    static get observedAttributes() {
      return ['state'];
    }

    constructor() {
      super();

      var shadow = this.attachShadow({ mode: 'open' });

      // Build style element (static CSS, safe to use textContent)
      var styleEl = document.createElement('style');
      styleEl.textContent = buildStyles();
      shadow.appendChild(styleEl);

      // Build dot element
      var dot = document.createElement('div');
      dot.className = 'dot';
      shadow.appendChild(dot);

      // ARIA attributes
      this.setAttribute('role', 'button');
      this.setAttribute('aria-label', 'Right Speech reflection');
      this.setAttribute('tabindex', '0');

      // Set default state if not already set
      if (!this.hasAttribute('state')) {
        this.setAttribute('state', 'resting');
      }

      // Event listeners
      this._onClick = this._handleClick.bind(this);
      this._onKeyDown = this._handleKeyDown.bind(this);
    }

    connectedCallback() {
      this.addEventListener('click', this._onClick);
      this.addEventListener('keydown', this._onKeyDown);
    }

    disconnectedCallback() {
      this.removeEventListener('click', this._onClick);
      this.removeEventListener('keydown', this._onKeyDown);
    }

    attributeChangedCallback(name, oldValue, newValue) {
      if (name === 'state' && oldValue !== newValue) {
        // Validate state value
        if (STATES.indexOf(newValue) === -1) {
          this.setAttribute('state', 'resting');
        }
      }
    }

    _handleClick() {
      this.dispatchEvent(
        new CustomEvent('presence-click', {
          bubbles: true,
          composed: true,
          detail: { state: this.getAttribute('state') }
        })
      );
    }

    _handleKeyDown(e) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        this._handleClick();
      }
    }

    // Public API: get/set state
    get state() {
      return this.getAttribute('state') || 'resting';
    }

    set state(value) {
      if (STATES.indexOf(value) !== -1) {
        this.setAttribute('state', value);
      }
    }
  }

  var registry = window.customElements || globalThis.customElements;
  if (registry && !registry.get('right-speech-presence')) {
    registry.define('right-speech-presence', RightSpeechPresence);
  }

  window.RightSpeech.PresenceIndicator = RightSpeechPresence;
})();
