/**
 * Right Speech v2 — Service worker (background script).
 *
 * Manages extension settings via chrome.storage.local and handles
 * one-shot messages from the popup and content scripts. Streaming
 * relay (onConnect) is added by Task 9b.
 */

import { listModels } from './engine/ollama-client.js';
import {
  analyze,
  hashContentBrowser,
  validateOutput,
} from './engine/analyzer.js';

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
      .then((settings) => listModels(message.endpoint || settings.endpoint))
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
      .then((settings) => listModels(message.endpoint || settings.endpoint))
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

// ── Streaming analysis relay ─────────────────────────────────────────

/**
 * In-memory content hash cache. Lost on service worker termination
 * (acceptable — causes one redundant re-analysis on next activation).
 */
let lastHash = null;
let lastReflection = null;

/**
 * Long-lived port handler for streaming analysis results to content scripts.
 *
 * Protocol:
 *   Inbound:  { type: 'ANALYZE', body, subject?, to? }
 *   Outbound: { type: 'STREAM_CHUNK', text }
 *             { type: 'STREAM_END' }
 *             { type: 'STREAM_ERROR', error }
 */
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'right-speech-stream') {
    port.disconnect();
    return;
  }

  port.onMessage.addListener(async (message) => {
    if (message.type !== 'ANALYZE') {
      // Unknown message types are dropped silently.
      return;
    }

    try {
      // 1. Check practiceActive setting
      const settings = await getSettings();
      if (!settings.practiceActive) {
        port.postMessage({ type: 'STREAM_END' });
        return;
      }

      const { body, subject, to } = message;

      // 2. Hash body text and check cache
      const hash = await hashContentBrowser(body);

      if (hash === lastHash && lastReflection !== null) {
        // Cache hit — replay cached reflection as a single chunk
        port.postMessage({ type: 'STREAM_CHUNK', text: lastReflection });
        port.postMessage({ type: 'STREAM_END' });
        return;
      }

      // 3. Cache miss — stream from analyze() async generator
      let accumulated = '';

      for await (const chunk of analyze({
        body,
        subject,
        to,
        endpoint: settings.endpoint,
        model: settings.model,
      })) {
        accumulated += chunk;
        port.postMessage({ type: 'STREAM_CHUNK', text: chunk });
      }

      // 4. Validate accumulated output and cache if valid
      const validated = validateOutput(accumulated);
      if (validated !== null) {
        lastHash = hash;
        lastReflection = validated;
      }

      port.postMessage({ type: 'STREAM_END' });
    } catch (err) {
      // 5. Send error to the content script
      port.postMessage({
        type: 'STREAM_ERROR',
        error: err.message || 'Analysis failed',
      });
    }
  });
});
