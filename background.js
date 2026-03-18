/**
 * Right Speech v2 — Service worker (background script).
 *
 * Manages extension settings via chrome.storage.local and handles
 * one-shot messages from the popup and content scripts. Streaming
 * relay (onConnect) is added by Task 9b.
 */

import { listModels } from './engine/ollama-client.js';

// ── Settings ────────────────────────────────────────────────────────

const DEFAULT_SETTINGS = {
  endpoint: 'http://localhost:11434',
  model: 'llama3.2',
  practiceActive: true,
  autoReveal: false,
  onboardingShown: false,
};

/**
 * Read settings from chrome.storage.local, merged with defaults.
 * Stored values override defaults so newly-added keys are always present.
 *
 * @returns {Promise<Object>} Resolved settings object
 */
async function getSettings() {
  const stored = await chrome.storage.local.get(DEFAULT_SETTINGS);
  return { ...DEFAULT_SETTINGS, ...stored };
}

// ── One-shot message handlers ───────────────────────────────────────

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const { type } = message;

  if (type === 'GET_SETTINGS') {
    getSettings().then((settings) => sendResponse(settings));
    return true;
  }

  if (type === 'TEST_CONNECTION') {
    getSettings()
      .then((settings) => listModels(settings.endpoint))
      .then((models) => sendResponse({ ok: true, models }))
      .catch((err) =>
        sendResponse({
          ok: false,
          error: err.message || 'Connection to Ollama failed',
        })
      );
    return true;
  }

  if (type === 'LIST_MODELS') {
    getSettings()
      .then((settings) => listModels(settings.endpoint))
      .then((models) => sendResponse({ models }))
      .catch((err) =>
        sendResponse({
          error: err.message || 'Failed to list models',
        })
      );
    return true;
  }

  // Unknown message types are dropped silently — security requirement.
  return false;
});

// ── First-install handler ───────────────────────────────────────────

chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    chrome.storage.local.set({ firstInstall: true });
  }
});
