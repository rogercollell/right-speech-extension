/**
 * Ollama API client.
 * Used by the background service worker to communicate with the local Ollama instance.
 */

const OLLAMA_BASE = 'http://localhost:11434';
const DEFAULT_MODEL = 'llama3';

/**
 * Check if Ollama is reachable.
 * @returns {Promise<{ available: boolean, models?: string[], error?: string }>}
 */
async function ollamaStatus() {
  try {
    const resp = await fetch(`${OLLAMA_BASE}/api/tags`, {
      method: 'GET',
      signal: AbortSignal.timeout(3000),
    });
    if (!resp.ok) {
      return { available: false, error: `HTTP ${resp.status}` };
    }
    const data = await resp.json();
    const models = (data.models || []).map((m) => m.name);
    return { available: true, models };
  } catch (err) {
    return { available: false, error: err.message };
  }
}

/**
 * Generate a completion from Ollama.
 * Handles the streaming NDJSON response format.
 *
 * @param {string} systemPrompt - The system prompt
 * @param {string} userPrompt - The user prompt
 * @param {string} [model] - Model name (default: llama3)
 * @returns {Promise<string>} The assembled response text
 */
async function ollamaGenerate(systemPrompt, userPrompt, model = DEFAULT_MODEL) {
  const resp = await fetch(`${OLLAMA_BASE}/api/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      system: systemPrompt,
      prompt: userPrompt,
      stream: false, // Get full response at once — simpler for v1
      options: {
        temperature: 0.3, // Low temperature for consistent, careful output
        num_predict: 2048,
      },
    }),
  });

  if (!resp.ok) {
    const body = await resp.text();
    throw new Error(`Ollama error (${resp.status}): ${body}`);
  }

  const data = await resp.json();
  return data.response || '';
}

// Export for service worker (module context)
if (typeof globalThis !== 'undefined') {
  globalThis.ollamaStatus = ollamaStatus;
  globalThis.ollamaGenerate = ollamaGenerate;
  globalThis.OLLAMA_BASE = OLLAMA_BASE;
  globalThis.DEFAULT_MODEL = DEFAULT_MODEL;
}
