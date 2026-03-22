/**
 * Right Speech — Settings popup logic.
 *
 * Loads settings from the service worker, populates the form,
 * auto-saves changes to chrome.storage.local, and handles
 * model listing and connection testing via service worker messages.
 */

// ── DOM references ────────────────────────────────────────────────

const ui = {
  endpoint: document.getElementById('endpoint'),
  model: document.getElementById('model'),
  btnTest: document.getElementById('btn-test'),
  status: document.getElementById('status'),
  setupGuide: document.getElementById('setup-guide'),
  practiceActive: document.getElementById('practice-active'),
  autoReveal: document.getElementById('auto-reveal'),
  autoRevealLabel: document.getElementById('auto-reveal-label'),
};

// ── Helpers ───────────────────────────────────────────────────────

/**
 * Remove all child nodes from an element (safe alternative to innerHTML = '').
 */
function clearChildren(el) {
  while (el.firstChild) {
    el.removeChild(el.firstChild);
  }
}

/**
 * Create an <option> element with the given value, text, and optional flags.
 */
function createOption(value, text, { disabled = false, selected = false } = {}) {
  const opt = document.createElement('option');
  opt.value = value;
  opt.textContent = text;
  opt.disabled = disabled;
  opt.selected = selected;
  return opt;
}

// ── Status display ────────────────────────────────────────────────

function setStatus(message, type = '') {
  ui.status.textContent = message;
  ui.status.className = type ? `status ${type}` : 'status';
}

function clearStatus() {
  ui.status.textContent = '';
  ui.status.className = 'status';
}

function getEndpointValue() {
  return ui.endpoint.value.trim() || 'http://localhost:11434';
}

// ── Settings persistence ──────────────────────────────────────────

/**
 * Save a partial settings object to chrome.storage.local.
 * Called on every user change for immediate persistence.
 */
function saveSettings(partial) {
  chrome.storage.local.set(partial);
}

// ── Model dropdown ────────────────────────────────────────────────

/**
 * Populate the model dropdown from Ollama's installed models.
 * Shows the setup guide if no models are found or on error.
 *
 * @param {string} [currentModel] - The currently saved model to auto-select.
 */
async function loadModels(currentModel) {
  // Set loading state
  clearChildren(ui.model);
  ui.model.appendChild(
    createOption('', 'Loading models\u2026', { disabled: true, selected: true })
  );

  try {
    const response = await chrome.runtime.sendMessage({
      type: 'LIST_MODELS',
      endpoint: getEndpointValue(),
    });

    if (response.error || !response.models || response.models.length === 0) {
      // No models found or error — show setup guide
      clearChildren(ui.model);
      ui.model.appendChild(
        createOption('', 'No models found', { disabled: true, selected: true })
      );
      ui.setupGuide.hidden = false;
      return;
    }

    // Populate dropdown with discovered models
    clearChildren(ui.model);
    const models = response.models;
    let foundCurrent = false;

    for (const name of models) {
      const isSelected = name === currentModel;
      if (isSelected) foundCurrent = true;
      ui.model.appendChild(createOption(name, name, { selected: isSelected }));
    }

    // If the saved model is not in the list, select the first available
    if (!foundCurrent && models.length > 0) {
      ui.model.value = models[0];
      saveSettings({ model: models[0] });
    }

    // Hide setup guide on success
    ui.setupGuide.hidden = true;
  } catch {
    // Connection error — show setup guide
    clearChildren(ui.model);
    ui.model.appendChild(
      createOption('', 'Connection failed', { disabled: true, selected: true })
    );
    ui.setupGuide.hidden = false;
  }
}

// ── Auto-reveal toggle state ──────────────────────────────────────

function updateAutoRevealState() {
  const active = ui.practiceActive.checked;
  ui.autoReveal.disabled = !active;

  if (active) {
    ui.autoRevealLabel.classList.remove('disabled');
  } else {
    ui.autoRevealLabel.classList.add('disabled');
  }
}

// ── Load settings and initialize ──────────────────────────────────

async function init() {
  try {
    const settings = await chrome.runtime.sendMessage({ type: 'GET_SETTINGS' });

    // Populate form fields
    ui.endpoint.value = settings.endpoint || 'http://localhost:11434';
    ui.practiceActive.checked = settings.practiceActive !== false;
    ui.autoReveal.checked = settings.autoReveal === true;

    updateAutoRevealState();

    // Load models with the currently saved model for auto-selection
    await loadModels(settings.model);

    // Check for first-install flag and show setup guide
    const stored = await chrome.storage.local.get('firstInstall');
    if (stored.firstInstall) {
      ui.setupGuide.hidden = false;
      // Clear the flag so the guide is not forced on subsequent opens
      chrome.storage.local.remove('firstInstall');
    }
  } catch {
    // Service worker not ready — show setup guide as fallback
    ui.setupGuide.hidden = false;
  }
}

// ── Event listeners ───────────────────────────────────────────────

// Endpoint changes: save and reload models
ui.endpoint.addEventListener('change', () => {
  const endpoint = getEndpointValue();
  if (endpoint) {
    saveSettings({ endpoint });
    clearStatus();
    loadModels(ui.model.value);
  }
});

// Model selection changes: save immediately
ui.model.addEventListener('change', () => {
  if (ui.model.value) {
    saveSettings({ model: ui.model.value });
  }
});

// Practice active toggle: save and update auto-reveal state
ui.practiceActive.addEventListener('change', () => {
  saveSettings({ practiceActive: ui.practiceActive.checked });
  updateAutoRevealState();
});

// Auto-reveal toggle: save
ui.autoReveal.addEventListener('change', () => {
  saveSettings({ autoReveal: ui.autoReveal.checked });
});

// Test Connection button
ui.btnTest.addEventListener('click', async () => {
  setStatus('Testing connection\u2026', '');
  ui.btnTest.disabled = true;

  try {
    const endpoint = getEndpointValue();
    saveSettings({ endpoint });

    const response = await chrome.runtime.sendMessage({
      type: 'TEST_CONNECTION',
      endpoint,
    });

    if (response.ok) {
      const count = response.models ? response.models.length : 0;
      setStatus(
        `Connected \u2014 ${count} model${count !== 1 ? 's' : ''} available`,
        'ok'
      );

      // Refresh model list on successful connection
      await loadModels(ui.model.value);
    } else {
      // Show descriptive error per spec
      setStatus(response.error || 'Connection failed', 'error');
      ui.setupGuide.hidden = false;
    }
  } catch (err) {
    setStatus(err.message || 'Could not reach the service worker', 'error');
    ui.setupGuide.hidden = false;
  } finally {
    ui.btnTest.disabled = false;
  }
});

// ── Start ─────────────────────────────────────────────────────────

init();
