// Right Speech - Gmail Content Script
// Adds inline Right Speech review to Gmail compose windows.

(() => {
  'use strict';

  const SELECTORS = {
    composeBody: [
      'div[role="textbox"][g_editable="true"]',
      'div.Am.Al.editable[contenteditable="true"]',
      'div[role="textbox"][aria-label*="Message Body"]',
      'div[contenteditable="true"][aria-label*="Body"]',
    ],
    sendButton: [
      'div.T-I.J-J5-Ji.aoO.v7.T-I-atl.L3',
      'div[role="button"][data-tooltip*="Send"]',
      'div[role="button"][data-tooltip*="Enviar"]',
      'div[role="button"][data-tooltip*="Envoyer"]',
    ],
    composeContainer: [
      'div[role="dialog"]',
      'div.AD',
      'form',
    ],
    subjectField: [
      'input[name="subjectbox"]',
      'input[aria-label="Subject"]',
      'input[aria-label="Asunto"]',
    ],
    toField: [
      'input[name="to"]',
      'input[aria-label*="To"]',
      'input[aria-label*="Destinatarios"]',
    ],
  };

  const STRIP_BODY_SELECTORS = [
    '.gmail_quote',
    '[data-smartmail="gmail_quote"]',
    '.gmail_signature',
    '[data-smartmail="gmail_signature"]',
  ];

  const DEFAULT_SETTINGS = {
    provider: 'ollama',
    ollamaEndpoint: 'http://localhost:11434',
    endpoint: '',
    model: 'llama3.2',
    autoIntercept: true,
    liveAnalysis: true,
  };

  const ANALYSIS_DEBOUNCE_MS = 1400;
  const MIN_BODY_LENGTH = 12;
  const composeStates = new WeakMap();
  let settingsCache = { ...DEFAULT_SETTINGS };

  function queryFallback(root, selectorList) {
    for (const selector of selectorList) {
      const element = root.querySelector(selector);
      if (element) {
        return element;
      }
    }
    return null;
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  function hydrateSettings(settings) {
    settingsCache = { ...DEFAULT_SETTINGS, ...(settings || {}) };
    refreshComposeWindows(true);
  }

  chrome.storage.sync.get('rightSpeechSettings')
    .then(({ rightSpeechSettings }) => hydrateSettings(rightSpeechSettings))
    .catch(() => {});

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === 'sync' && changes.rightSpeechSettings) {
      hydrateSettings(changes.rightSpeechSettings.newValue);
    }
  });

  function getComposeState(container) {
    let state = composeStates.get(container);

    if (!state) {
      state = {
        analysisTimer: 0,
        requestSeq: 0,
        inFlightRequest: null,
        inFlightKey: '',
        lastKey: '',
        lastAnalysis: null,
        lastError: '',
      };
      composeStates.set(container, state);
    }

    return state;
  }

  function makeAnalysisKey(email) {
    const endpoint = settingsCache.provider === 'ollama'
      ? settingsCache.ollamaEndpoint || ''
      : settingsCache.endpoint || '';

    return JSON.stringify([
      settingsCache.provider || 'ollama',
      endpoint,
      settingsCache.model || '',
      email.to || '',
      email.subject || '',
      email.body || '',
    ]);
  }

  function findComposeContainer(composeBody) {
    for (const selector of SELECTORS.composeContainer) {
      const container = composeBody.closest(selector);
      if (container) {
        return container;
      }
    }
    return composeBody.parentElement;
  }

  function handleNewComposeWindow(composeBody) {
    const container = findComposeContainer(composeBody);
    if (!container) {
      return;
    }

    if (!container.dataset.rightSpeechInit) {
      container.dataset.rightSpeechInit = 'true';
      setupComposeWindow(container);
    }

    queueUiRefresh(container);
  }

  function scanForComposeWindows() {
    for (const selector of SELECTORS.composeBody) {
      document.querySelectorAll(selector).forEach((body) => {
        handleNewComposeWindow(body);
      });
    }
  }

  function refreshComposeWindows(immediate = false) {
    document.querySelectorAll('[data-right-speech-init="true"]').forEach((container) => {
      ensureComposeUi(container);
      if (immediate) {
        scheduleDraftAnalysis(container, { immediate: true });
      } else {
        updateDefaultStatus(container);
      }
    });
  }

  function queueUiRefresh(container) {
    window.setTimeout(() => {
      if (!document.contains(container)) {
        return;
      }

      ensureComposeUi(container);
      updateDefaultStatus(container);
    }, 300);
  }

  function setupComposeWindow(container) {
    ensureComposeUi(container);
    updateDefaultStatus(container);

    container.addEventListener('click', handleComposeClick, true);
    container.addEventListener('keydown', handleComposeKeydown, true);
    container.addEventListener('input', handleComposeInput, true);
    container.addEventListener('change', handleComposeInput, true);
  }

  function handleComposeClick(event) {
    if (event._rightSpeechBypass || !settingsCache.autoIntercept) {
      return;
    }

    const container = event.currentTarget;
    const sendButton = queryFallback(container, SELECTORS.sendButton);
    if (!sendButton) {
      return;
    }

    if (!sendButton.contains(event.target) && event.target !== sendButton) {
      return;
    }

    event.preventDefault();
    event.stopImmediatePropagation();
    event.stopPropagation();

    void reviewBeforeSend(container);
  }

  function handleComposeKeydown(event) {
    if (event._rightSpeechBypass || !settingsCache.autoIntercept) {
      return;
    }

    if (event.key !== 'Enter' || (!event.ctrlKey && !event.metaKey)) {
      return;
    }

    if (!isRelevantComposeTarget(event.currentTarget, event.target)) {
      return;
    }

    event.preventDefault();
    event.stopImmediatePropagation();
    event.stopPropagation();

    void reviewBeforeSend(event.currentTarget);
  }

  function handleComposeInput(event) {
    if (!isRelevantComposeTarget(event.currentTarget, event.target)) {
      return;
    }

    scheduleDraftAnalysis(event.currentTarget);
  }

  function isRelevantComposeTarget(container, target) {
    return targetMatches(container, target, SELECTORS.composeBody)
      || targetMatches(container, target, SELECTORS.subjectField)
      || targetMatches(container, target, SELECTORS.toField);
  }

  function targetMatches(container, target, selectorList) {
    if (!(target instanceof Element)) {
      return false;
    }

    for (const selector of selectorList) {
      const match = target.closest(selector);
      if (match && container.contains(match)) {
        return true;
      }
    }

    return false;
  }

  function ensureComposeUi(container) {
    const sendButton = queryFallback(container, SELECTORS.sendButton);
    if (!sendButton) {
      return null;
    }

    if (getComputedStyle(container).position === 'static') {
      container.style.position = 'relative';
    }

    let group = container.querySelector('.rs-toolbar-group');
    if (!group) {
      group = document.createElement('div');
      group.className = 'rs-toolbar-group';

      const actionButton = document.createElement('button');
      actionButton.type = 'button';
      actionButton.className = 'right-speech-btn';
      actionButton.innerHTML = '<span class="right-speech-btn-icon">\u2638</span><span class="right-speech-btn-text">Right Speech</span>';
      actionButton.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        void openAnalysisPanel(container);
      });
      group.appendChild(actionButton);

      const statusButton = document.createElement('button');
      statusButton.type = 'button';
      statusButton.className = 'rs-status-chip';
      statusButton.innerHTML = '<span class="rs-status-dot" aria-hidden="true"></span><span class="rs-status-label">Live checks on</span>';
      statusButton.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        void openLatestReview(container);
      });
      group.appendChild(statusButton);
    }

    if (sendButton.nextElementSibling !== group) {
      sendButton.insertAdjacentElement('afterend', group);
    }

    return group;
  }

  function updateStatusChip(container, { state, text, title }) {
    const group = ensureComposeUi(container);
    const chip = group?.querySelector('.rs-status-chip');
    const label = chip?.querySelector('.rs-status-label');

    if (!chip || !label) {
      return;
    }

    chip.dataset.state = state;
    chip.title = title || text;
    label.textContent = text;
  }

  function updateDefaultStatus(container) {
    const state = getComposeState(container);
    const email = extractEmailContent(container);
    const key = makeAnalysisKey(email);

    if (state.lastKey === key && state.lastAnalysis) {
      updateStatusFromAnalysis(container, state.lastAnalysis);
      return;
    }

    if (!email.body || email.body.length < MIN_BODY_LENGTH) {
      updateStatusChip(container, {
        state: 'idle',
        text: settingsCache.liveAnalysis ? 'Keep writing to analyze' : 'Manual review ready',
      });
      return;
    }

    updateStatusChip(container, {
      state: settingsCache.liveAnalysis ? 'draft' : 'manual',
      text: settingsCache.liveAnalysis ? 'Draft changed' : 'Manual review ready',
    });
  }

  function scheduleDraftAnalysis(container, { immediate = false } = {}) {
    const state = getComposeState(container);
    const email = extractEmailContent(container);
    const key = makeAnalysisKey(email);

    clearTimeout(state.analysisTimer);

    if (!settingsCache.liveAnalysis) {
      updateDefaultStatus(container);
      return;
    }

    if (!email.body || email.body.length < MIN_BODY_LENGTH) {
      updateStatusChip(container, {
        state: 'idle',
        text: 'Keep writing to analyze',
      });
      return;
    }

    if (state.lastKey === key && state.lastAnalysis) {
      updateStatusFromAnalysis(container, state.lastAnalysis);
      return;
    }

    if (state.lastKey === key && state.lastError) {
      updateStatusChip(container, {
        state: 'error',
        text: 'Review failed. Click to retry',
      });
      return;
    }

    updateStatusChip(container, {
      state: 'draft',
      text: 'Draft changed',
    });

    state.analysisTimer = window.setTimeout(() => {
      void analyzeDraft(container, { reason: 'typing' });
    }, immediate ? 0 : ANALYSIS_DEBOUNCE_MS);
  }

  function extractBodyText(bodyElement) {
    const clone = bodyElement.cloneNode(true);

    for (const selector of STRIP_BODY_SELECTORS) {
      clone.querySelectorAll(selector).forEach((node) => node.remove());
    }

    return clone.innerText
      .replace(/\u200b/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function extractEmailContent(container) {
    const body = queryFallback(container, SELECTORS.composeBody);
    const subject = queryFallback(container, SELECTORS.subjectField);
    const to = queryFallback(container, SELECTORS.toField);

    return {
      body: body ? extractBodyText(body) : '',
      subject: subject ? subject.value.trim() : '',
      to: to ? to.value.trim() : '',
    };
  }

  async function analyzeDraft(container, { reason = 'manual' } = {}) {
    const state = getComposeState(container);
    const email = extractEmailContent(container);
    const key = makeAnalysisKey(email);

    clearTimeout(state.analysisTimer);

    if (!email.body || email.body.length < MIN_BODY_LENGTH) {
      return { skipped: true };
    }

    if (state.lastKey === key && state.lastAnalysis) {
      return { analysis: state.lastAnalysis, fromCache: true };
    }

    if (state.inFlightRequest && state.inFlightKey === key) {
      return state.inFlightRequest;
    }

    updateStatusChip(container, {
      state: 'loading',
      text: reason === 'typing' ? 'Checking tone...' : 'Analyzing draft...',
    });

    const requestSeq = state.requestSeq + 1;
    state.requestSeq = requestSeq;
    state.inFlightKey = key;

    const request = chrome.runtime.sendMessage({
      type: 'ANALYZE_RIGHT_SPEECH',
      payload: email,
    }).then((result) => {
      if (state.requestSeq !== requestSeq) {
        return { stale: true };
      }

      state.inFlightRequest = null;
      state.inFlightKey = '';
      state.lastKey = key;

      if (result?.error) {
        state.lastAnalysis = null;
        state.lastError = result.error;
        updateStatusChip(container, {
          state: 'error',
          text: 'Review unavailable',
          title: result.error,
        });
        return { error: result.error };
      }

      state.lastAnalysis = result.analysis;
      state.lastError = '';
      updateStatusFromAnalysis(container, result.analysis);
      return { analysis: result.analysis };
    }).catch((error) => {
      if (state.requestSeq !== requestSeq) {
        return { stale: true };
      }

      const message = error?.message || 'Analysis failed';
      state.inFlightRequest = null;
      state.inFlightKey = '';
      state.lastKey = key;
      state.lastAnalysis = null;
      state.lastError = message;
      updateStatusChip(container, {
        state: 'error',
        text: 'Review unavailable',
        title: message,
      });
      return { error: message };
    });

    state.inFlightRequest = request;
    return request;
  }

  function updateStatusFromAnalysis(container, analysis) {
    const score = Number(analysis?.overall_score);

    if (!Number.isFinite(score)) {
      updateStatusChip(container, {
        state: 'ready',
        text: 'Review ready',
      });
      return;
    }

    if (score >= 8) {
      updateStatusChip(container, {
        state: 'good',
        text: `Clear to send ${score}/10`,
      });
      return;
    }

    if (score >= 5) {
      updateStatusChip(container, {
        state: 'mid',
        text: `Needs softening ${score}/10`,
      });
      return;
    }

    updateStatusChip(container, {
      state: 'low',
      text: `High friction ${score}/10`,
    });
  }

  function canSendWithoutPrompt(analysis) {
    const score = Number(analysis?.overall_score);
    return Number.isFinite(score) && score >= 8;
  }

  async function reviewBeforeSend(container) {
    const email = extractEmailContent(container);
    if (!email.body || email.body.length < 5) {
      proceedWithSend(container);
      return;
    }

    const state = getComposeState(container);
    const key = makeAnalysisKey(email);

    if (state.lastKey === key && state.lastAnalysis) {
      if (canSendWithoutPrompt(state.lastAnalysis)) {
        proceedWithSend(container);
      } else {
        renderAnalysisPanel(container, state.lastAnalysis, true);
      }
      return;
    }

    showPanel(container, { loading: true });

    const result = await analyzeDraft(container, { reason: 'send' });
    if (!result || result.stale) {
      return;
    }

    if (result.error) {
      showPanel(container, {
        error: result.error,
        isSendIntercept: true,
        onSend: () => {
          hidePanel(container);
          proceedWithSend(container);
        },
        onRevise: () => {
          hidePanel(container);
          const body = queryFallback(container, SELECTORS.composeBody);
          body?.focus();
        },
      });
      return;
    }

    if (result.analysis && canSendWithoutPrompt(result.analysis)) {
      hidePanel(container);
      proceedWithSend(container);
      return;
    }

    if (result.analysis) {
      renderAnalysisPanel(container, result.analysis, true);
    }
  }

  async function openAnalysisPanel(container) {
    const email = extractEmailContent(container);
    if (!email.body || email.body.length < MIN_BODY_LENGTH) {
      showPanel(container, {
        error: 'Write a little more of the email before running Right Speech.',
      });
      return;
    }

    const state = getComposeState(container);
    const key = makeAnalysisKey(email);

    if (state.lastKey === key && state.lastAnalysis) {
      renderAnalysisPanel(container, state.lastAnalysis, false);
      return;
    }

    showPanel(container, { loading: true });

    const result = await analyzeDraft(container, { reason: 'manual' });
    if (!result || result.stale) {
      return;
    }

    if (result.error) {
      showPanel(container, { error: result.error });
      return;
    }

    if (result.analysis) {
      renderAnalysisPanel(container, result.analysis, false);
    }
  }

  async function openLatestReview(container) {
    const email = extractEmailContent(container);
    if (!email.body || email.body.length < MIN_BODY_LENGTH) {
      showPanel(container, {
        error: 'Write a little more of the email before running Right Speech.',
      });
      return;
    }

    const state = getComposeState(container);
    const key = makeAnalysisKey(email);

    if (state.lastKey === key && state.lastAnalysis) {
      renderAnalysisPanel(container, state.lastAnalysis, false);
      return;
    }

    await openAnalysisPanel(container);
  }

  function proceedWithSend(container) {
    const sendButton = queryFallback(container, SELECTORS.sendButton);
    if (!sendButton) {
      return;
    }

    for (const type of ['mousedown', 'mouseup', 'click']) {
      const event = new MouseEvent(type, { bubbles: true, cancelable: true });
      event._rightSpeechBypass = true;
      sendButton.dispatchEvent(event);
    }
  }

  function applyRevision(container, text) {
    const body = queryFallback(container, SELECTORS.composeBody);
    if (!body) {
      return;
    }

    body.focus();

    const selection = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(body);

    if (selection) {
      selection.removeAllRanges();
      selection.addRange(range);
    }

    document.execCommand('insertText', false, text);
    body.dispatchEvent(new InputEvent('input', {
      bubbles: true,
      inputType: 'insertText',
      data: text,
    }));

    scheduleDraftAnalysis(container, { immediate: true });
  }

  function hidePanel(container) {
    const panel = container.querySelector('.rs-panel');
    if (panel) {
      panel.remove();
    }
  }

  function renderAnalysisPanel(container, analysis, isSendIntercept) {
    showPanel(container, {
      analysis,
      isSendIntercept,
      onSend: () => {
        hidePanel(container);
        proceedWithSend(container);
      },
      onRevise: () => {
        hidePanel(container);
        const body = queryFallback(container, SELECTORS.composeBody);
        body?.focus();
      },
      onApplyRevision: (revisedText) => {
        applyRevision(container, revisedText);
        hidePanel(container);
      },
    });
  }

  function showPanel(container, options) {
    hidePanel(container);

    const panel = document.createElement('div');
    panel.className = 'rs-panel';

    if (options.loading) {
      panel.innerHTML = `
        <div class="rs-panel-header">
          <span class="rs-panel-title">\u2638 Analyzing...</span>
          <button class="rs-panel-close" aria-label="Close">&times;</button>
        </div>
        <div class="rs-panel-body rs-loading">
          <div class="rs-spinner"></div>
          <p>Reflecting on your words with mindfulness...</p>
        </div>
      `;
    } else if (options.error) {
      panel.innerHTML = `
        <div class="rs-panel-header">
          <span class="rs-panel-title">\u2638 Right Speech</span>
          <button class="rs-panel-close" aria-label="Close">&times;</button>
        </div>
        <div class="rs-panel-body rs-error">
          <p>${escapeHtml(options.error)}</p>
          <p class="rs-hint">Check the extension popup and make sure Ollama is running.</p>
          ${options.isSendIntercept ? `
            <div class="rs-actions">
              <button class="rs-btn rs-btn-revise">Keep editing</button>
              <button class="rs-btn rs-btn-send">Send anyway</button>
            </div>
          ` : ''}
        </div>
      `;
    } else {
      panel.innerHTML = buildAnalysisHTML(options.analysis, options.isSendIntercept);
    }

    panel.querySelector('.rs-panel-close')?.addEventListener('click', () => hidePanel(container));

    if (options.onSend) {
      panel.querySelector('.rs-btn-send')?.addEventListener('click', options.onSend);
    }

    if (options.onRevise) {
      panel.querySelector('.rs-btn-revise')?.addEventListener('click', options.onRevise);
    }

    if (options.onApplyRevision && options.analysis?.revised_draft) {
      panel.querySelector('.rs-btn-apply')?.addEventListener('click', () => {
        options.onApplyRevision(options.analysis.revised_draft);
      });
    }

    container.appendChild(panel);
  }

  function scoreClass(score) {
    if (!Number.isFinite(score)) {
      return '';
    }
    if (score >= 8) {
      return 'rs-score-good';
    }
    if (score >= 5) {
      return 'rs-score-mid';
    }
    return 'rs-score-low';
  }

  function formatScore(score) {
    return Number.isFinite(score) ? `${score}/10` : '--';
  }

  function buildAnalysisHTML(analysis, isSendIntercept) {
    const aspects = [
      { key: 'sacca', label: 'Sacca', subtitle: 'Truth', emoji: '\uD83E\uDEB7' },
      { key: 'attha', label: 'Attha', subtitle: 'Benefit', emoji: '\uD83C\uDFAF' },
      { key: 'piya', label: 'Piya', subtitle: 'Kind Words', emoji: '\uD83D\uDD4A' },
      { key: 'metta', label: 'Metta', subtitle: 'Kind Mind', emoji: '\uD83D\uDC9A' },
      { key: 'kala', label: 'Kala', subtitle: 'Right Time', emoji: '\u23F3' },
    ];

    let aspectsHtml = '';
    if (analysis.aspects) {
      aspectsHtml = aspects.map(({ key, label, subtitle, emoji }) => {
        const aspect = analysis.aspects[key];
        if (!aspect) {
          return '';
        }

        const aspectScore = Number(aspect.score);
        const suggestionsHtml = (aspect.suggestions || [])
          .filter(Boolean)
          .map((suggestion) => `<li>${escapeHtml(suggestion)}</li>`)
          .join('');

        return `
          <div class="rs-aspect">
            <div class="rs-aspect-header">
              <span class="rs-aspect-name">${emoji} ${label} <small>(${subtitle})</small></span>
              <span class="rs-aspect-score ${scoreClass(aspectScore)}">${formatScore(aspectScore)}</span>
            </div>
            <p class="rs-aspect-assessment">${escapeHtml(aspect.assessment || '')}</p>
            ${suggestionsHtml ? `<ul class="rs-suggestions">${suggestionsHtml}</ul>` : ''}
          </div>
        `;
      }).join('');
    } else if (analysis.raw) {
      aspectsHtml = `<div class="rs-aspect"><p>${escapeHtml(analysis.summary || analysis.raw)}</p></div>`;
    }

    const overallScore = Number(analysis.overall_score);
    const revisedHtml = analysis.revised_draft ? `
      <details class="rs-revised">
        <summary>View suggested revision</summary>
        <div class="rs-revised-body">${escapeHtml(analysis.revised_draft)}</div>
        <button class="rs-btn rs-btn-apply">Apply revision</button>
      </details>
    ` : '';

    const actionsHtml = isSendIntercept ? `
      <div class="rs-actions">
        <button class="rs-btn rs-btn-revise">Keep editing</button>
        <button class="rs-btn rs-btn-send">Send anyway</button>
      </div>
    ` : `
      <div class="rs-actions">
        <button class="rs-btn rs-btn-revise">Close</button>
      </div>
    `;

    return `
      <div class="rs-panel-header">
        <span class="rs-panel-title">\u2638 Right Speech</span>
        <span class="rs-overall ${scoreClass(overallScore)}">${formatScore(overallScore)}</span>
        <button class="rs-panel-close" aria-label="Close">&times;</button>
      </div>
      <div class="rs-panel-body">
        <p class="rs-summary">${escapeHtml(analysis.summary || 'Mindful review ready.')}</p>
        <div class="rs-aspects">${aspectsHtml}</div>
        ${revisedHtml}
        ${actionsHtml}
      </div>
    `;
  }

  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (node.nodeType !== Node.ELEMENT_NODE) {
          continue;
        }

        for (const selector of SELECTORS.composeBody) {
          if (node.matches?.(selector)) {
            handleNewComposeWindow(node);
          } else {
            node.querySelectorAll?.(selector)?.forEach((body) => {
              handleNewComposeWindow(body);
            });
          }
        }
      }
    }
  });

  observer.observe(document.body, { childList: true, subtree: true });
  scanForComposeWindows();
})();
