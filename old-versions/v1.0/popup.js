const ui = {
  provider: document.getElementById('provider'),
  endpoint: document.getElementById('endpoint'),
  endpointLabel: document.getElementById('endpoint-label'),
  endpointHelp: document.getElementById('endpoint-help'),
  model: document.getElementById('model'),
  apiKey: document.getElementById('api-key'),
  liveAnalysis: document.getElementById('live-analysis'),
  autoIntercept: document.getElementById('auto-intercept'),
  btnSave: document.getElementById('btn-save'),
  btnTest: document.getElementById('btn-test'),
  status: document.getElementById('status'),
  endpointGroup: document.getElementById('endpoint-group'),
  apiKeyGroup: document.getElementById('api-key-group'),
};

const PROVIDER_DEFAULTS = {
  ollama: {
    endpoint: 'http://localhost:11434',
    model: 'llama3.2',
    needsKey: false,
    showEndpoint: true,
    endpointLabel: 'Ollama URL',
    endpointHelp: 'Usually http://localhost:11434.',
  },
  anthropic: {
    endpoint: 'https://api.anthropic.com',
    model: 'claude-sonnet-4-20250514',
    needsKey: true,
    showEndpoint: false,
    endpointLabel: 'API Endpoint',
    endpointHelp: '',
  },
  'openai-compatible': {
    endpoint: '',
    model: '',
    needsKey: true,
    showEndpoint: true,
    endpointLabel: 'API Base URL',
    endpointHelp: 'Use the base URL that ends with /v1.',
  },
};

function setStatus(message, type = '') {
  ui.status.textContent = message;
  ui.status.className = type ? `status ${type}` : 'status';
}

function updateVisibility() {
  const config = PROVIDER_DEFAULTS[ui.provider.value];
  ui.apiKeyGroup.style.display = config.needsKey ? 'block' : 'none';
  ui.endpointGroup.style.display = config.showEndpoint ? 'block' : 'none';
  ui.endpointLabel.textContent = config.endpointLabel;
  ui.endpointHelp.textContent = config.endpointHelp;
}

ui.provider.addEventListener('change', () => {
  const config = PROVIDER_DEFAULTS[ui.provider.value];
  ui.model.placeholder = config.model || 'model name';
  ui.endpoint.placeholder = config.endpoint || 'https://api.example.com/v1';

  if (!ui.model.value) {
    ui.model.value = config.model || '';
  }

  if (config.showEndpoint && !ui.endpoint.value) {
    ui.endpoint.value = config.endpoint || '';
  }

  updateVisibility();
});

async function loadSettings() {
  const result = await chrome.storage.sync.get('rightSpeechSettings');
  const settings = result.rightSpeechSettings || {};
  const provider = settings.provider || 'ollama';
  const providerConfig = PROVIDER_DEFAULTS[provider];

  ui.provider.value = provider;
  ui.endpoint.value = provider === 'ollama'
    ? (settings.ollamaEndpoint || PROVIDER_DEFAULTS.ollama.endpoint)
    : (settings.endpoint || providerConfig.endpoint || '');
  ui.model.value = settings.model || providerConfig.model || '';
  ui.apiKey.value = settings.apiKey || '';
  ui.liveAnalysis.checked = settings.liveAnalysis !== false;
  ui.autoIntercept.checked = settings.autoIntercept !== false;

  updateVisibility();
}

ui.btnSave.addEventListener('click', async () => {
  const provider = ui.provider.value;
  const defaults = PROVIDER_DEFAULTS[provider];
  const endpoint = ui.endpoint.value.trim();
  const settings = {
    provider,
    ollamaEndpoint: provider === 'ollama'
      ? (endpoint || PROVIDER_DEFAULTS.ollama.endpoint)
      : PROVIDER_DEFAULTS.ollama.endpoint,
    endpoint: provider === 'openai-compatible'
      ? endpoint
      : defaults.endpoint,
    model: ui.model.value.trim() || defaults.model,
    apiKey: ui.apiKey.value.trim(),
    liveAnalysis: ui.liveAnalysis.checked,
    autoIntercept: ui.autoIntercept.checked,
  };

  await chrome.storage.sync.set({ rightSpeechSettings: settings });
  setStatus('Settings saved.', 'success');

  setTimeout(() => {
    if (ui.status.textContent === 'Settings saved.') {
      setStatus('');
    }
  }, 2000);
});

ui.btnTest.addEventListener('click', async () => {
  setStatus('Testing connection...');
  ui.btnTest.disabled = true;

  try {
    const response = await chrome.runtime.sendMessage({ type: 'TEST_CONNECTION' });
    if (response.ok) {
      setStatus(`Connected: ${response.model}`, 'success');
    } else {
      setStatus(response.error || 'Connection failed', 'error');
    }
  } catch (error) {
    setStatus(error.message, 'error');
  } finally {
    ui.btnTest.disabled = false;
  }
});

loadSettings();
