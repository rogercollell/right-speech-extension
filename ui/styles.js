// Right Speech - Shared Design Tokens
// Classic content script — no import/export. Uses window.RightSpeech namespace.

window.RightSpeech = window.RightSpeech || {};

window.RightSpeech.tokens = {
  // Colors
  colorPrimary: '#6b5744',
  colorAccent: '#c5a55a',
  colorBg: '#faf8f5',
  colorText: '#3d3229',
  colorTextLight: '#7a6b5d',
  colorBorder: '#e8e0d6',

  // Typography
  fontSerif: "Georgia, 'Times New Roman', serif",
  fontSystem: 'system-ui, -apple-system, sans-serif',
  fontSizeReflection: '15px',
  lineHeight: '1.7',

  // Spacing & Layout
  radius: '12px',
  padding: '24px',
  panelShadow: '0 4px 24px rgba(61,50,41,0.12)',
  maxWidth: '380px',

  // Timing & Animation
  breatheCycle: '4s',
  transitionSlow: '400ms',
  transitionFast: '300ms',
  presenceSizeSmall: '10px',
  presenceSizeLarge: '12px'
};

window.RightSpeech.buildTokenCSS = function () {
  var t = window.RightSpeech.tokens;
  return [
    '--rs-color-primary: ' + t.colorPrimary,
    '--rs-color-accent: ' + t.colorAccent,
    '--rs-color-bg: ' + t.colorBg,
    '--rs-color-text: ' + t.colorText,
    '--rs-color-text-light: ' + t.colorTextLight,
    '--rs-color-border: ' + t.colorBorder,
    '--rs-font-serif: ' + t.fontSerif,
    '--rs-font-system: ' + t.fontSystem,
    '--rs-font-size-reflection: ' + t.fontSizeReflection,
    '--rs-line-height: ' + t.lineHeight,
    '--rs-radius: ' + t.radius,
    '--rs-padding: ' + t.padding,
    '--rs-panel-shadow: ' + t.panelShadow,
    '--rs-max-width: ' + t.maxWidth,
    '--rs-breathe-cycle: ' + t.breatheCycle,
    '--rs-transition-slow: ' + t.transitionSlow,
    '--rs-transition-fast: ' + t.transitionFast,
    '--rs-presence-size-small: ' + t.presenceSizeSmall,
    '--rs-presence-size-large: ' + t.presenceSizeLarge
  ].map(function (line) { return line + ';'; }).join('\n');
};
