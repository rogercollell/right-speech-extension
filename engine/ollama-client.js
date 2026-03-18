/**
 * Ollama streaming client.
 *
 * Handles HTTP communication with Ollama's REST API for local LLM inference.
 * Enforces localhost-only connections for security. Streams chat completions
 * via NDJSON and provides model listing.
 *
 * Pure validation functions (isLocalhostEndpoint, buildChatPayload) are
 * unit-tested. Streaming functions (streamChat, listModels) rely on fetch
 * and are tested via integration only.
 */

const ALLOWED_HOSTNAMES = ['localhost', '127.0.0.1'];

/**
 * Validate that an endpoint URL points to localhost.
 *
 * @param {string} endpoint  The URL to validate
 * @returns {boolean} true if the hostname is localhost or 127.0.0.1
 */
export function isLocalhostEndpoint(endpoint) {
  if (!endpoint) return false;

  try {
    const url = new URL(endpoint);
    return ALLOWED_HOSTNAMES.includes(url.hostname);
  } catch {
    return false;
  }
}

/**
 * Build the JSON payload for Ollama's /api/chat endpoint.
 *
 * @param {Object}  params
 * @param {string}  params.model         Ollama model name (e.g. 'llama3')
 * @param {string}  params.systemPrompt  System prompt text
 * @param {string}  params.userMessage   User message text
 * @returns {Object} Ollama chat API payload
 */
export function buildChatPayload({ model, systemPrompt, userMessage }) {
  return {
    model,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userMessage },
    ],
    stream: true,
    options: {
      temperature: 0.3,
      num_predict: 1500,
    },
  };
}

/**
 * Stream a chat completion from Ollama.
 *
 * POSTs the payload to the /api/chat endpoint and yields content strings
 * from the NDJSON streaming response. Each yielded value is the text chunk
 * from message.content in one NDJSON line.
 *
 * @param {string}       endpoint  Ollama base URL (e.g. 'http://localhost:11434')
 * @param {Object}       payload   Chat payload from buildChatPayload()
 * @param {AbortSignal}  [signal]  Optional abort signal for cancellation
 * @yields {string} Text chunks from the streaming response
 * @throws {Error} CORS_BLOCKED on 403, MODEL_NOT_FOUND on 404
 */
export async function* streamChat(endpoint, payload, signal) {
  if (!isLocalhostEndpoint(endpoint)) {
    throw new Error('Ollama endpoint must be localhost or 127.0.0.1');
  }

  const url = `${endpoint.replace(/\/+$/, '')}/api/chat`;

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });

  if (response.status === 403) {
    throw new Error(
      'CORS_BLOCKED: Ollama rejected the request. ' +
      'Set OLLAMA_ORIGINS=chrome-extension://* in your Ollama environment.'
    );
  }

  if (response.status === 404) {
    throw new Error(
      `MODEL_NOT_FOUND: Model "${payload.model}" is not available. ` +
      'Run `ollama pull <model>` to download it.'
    );
  }

  if (!response.ok) {
    throw new Error(`Ollama request failed with status ${response.status}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      // Process complete NDJSON lines
      const lines = buffer.split('\n');
      // Keep the last (possibly incomplete) line in the buffer
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;

        const chunk = JSON.parse(trimmed);

        if (chunk.message?.content) {
          yield chunk.message.content;
        }

        if (chunk.done) {
          return;
        }
      }
    }

    // Process any remaining data in the buffer
    if (buffer.trim()) {
      const chunk = JSON.parse(buffer.trim());
      if (chunk.message?.content) {
        yield chunk.message.content;
      }
    }
  } finally {
    reader.releaseLock();
  }
}

/**
 * List available models from Ollama.
 *
 * GETs /api/tags with a 5-second timeout and returns an array of model names.
 *
 * @param {string} endpoint  Ollama base URL (e.g. 'http://localhost:11434')
 * @returns {Promise<string[]>} Array of model name strings
 */
export async function listModels(endpoint) {
  if (!isLocalhostEndpoint(endpoint)) {
    throw new Error('Ollama endpoint must be localhost or 127.0.0.1');
  }

  const url = `${endpoint.replace(/\/+$/, '')}/api/tags`;

  const response = await fetch(url, {
    method: 'GET',
    signal: AbortSignal.timeout(5000),
  });

  if (!response.ok) {
    throw new Error(`Failed to list models: status ${response.status}`);
  }

  const data = await response.json();
  return (data.models || []).map((m) => m.name);
}
