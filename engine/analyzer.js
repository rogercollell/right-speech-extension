/**
 * Analyzer orchestrator for Right Speech reflection.
 *
 * Coordinates the full pipeline: sanitize input, build prompt, stream from
 * Ollama, validate output, and yield text chunks. Also provides content
 * hashing for caching support.
 *
 * - validateOutput(): output sanity checks (truncation, injection rejection)
 * - hashContent(): SHA-256 via node:crypto (for Node.js / tests)
 * - hashContentBrowser(): SHA-256 via crypto.subtle (for service worker)
 * - analyze(): async generator orchestrating the full pipeline
 */

import { clean } from './sanitizer.js';
import { buildSystemPrompt, buildUserMessage } from './prompt.js';
import { buildChatPayload, streamChat } from './ollama-client.js';

const MAX_OUTPUT_LENGTH = 2000;

/**
 * Validate and sanitize LLM output text.
 *
 * - Returns null for empty, null, or undefined input
 * - Returns null if the text contains triple backticks (code fencing)
 * - Returns null if the text contains <script> tags
 * - Truncates at 2000 chars with "..." appended
 *
 * @param {string} text  Raw LLM output text
 * @returns {string|null}  Validated text, or null if rejected
 */
export function validateOutput(text) {
  if (!text || typeof text !== 'string' || text.length === 0) {
    return null;
  }

  // Reject triple backticks (code fencing — not expected in reflections)
  if (text.includes('```')) {
    return null;
  }

  // Reject <script> tags (case-insensitive)
  if (/<script/i.test(text)) {
    return null;
  }

  // Truncate if over limit
  if (text.length > MAX_OUTPUT_LENGTH) {
    return text.slice(0, MAX_OUTPUT_LENGTH) + '...';
  }

  return text;
}

/**
 * Compute SHA-256 hash of text content using node:crypto.
 *
 * This function is for Node.js test contexts only. In the service worker,
 * use hashContentBrowser() instead. Separated to avoid importing node:crypto
 * in the browser environment where it does not exist.
 *
 * Trims whitespace before hashing so that semantically identical
 * content produces the same hash regardless of surrounding whitespace.
 *
 * @param {string} text  Content to hash
 * @returns {string}  Lowercase hex digest (64 chars)
 */
export async function hashContent(text) {
  const { createHash } = await import('node:crypto');
  const trimmed = (text || '').trim();
  return createHash('sha256').update(trimmed, 'utf8').digest('hex');
}

/**
 * Compute SHA-256 hash of text content using crypto.subtle.
 *
 * Browser-compatible version for the service worker context.
 * Same behavior as hashContent() but async.
 *
 * @param {string} text  Content to hash
 * @returns {Promise<string>}  Lowercase hex digest (64 chars)
 */
export async function hashContentBrowser(text) {
  const trimmed = (text || '').trim();
  const data = new TextEncoder().encode(trimmed);
  const buffer = await crypto.subtle.digest('SHA-256', data);
  const bytes = new Uint8Array(buffer);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Orchestrate a full Right Speech analysis.
 *
 * Pipeline: sanitize -> skip if too short -> build prompt -> stream from
 * Ollama -> validate progressively -> yield text chunks.
 *
 * Note: analyze() does NOT handle caching — that is background.js's
 * responsibility. The caller can use hashContent/hashContentBrowser
 * to build cache keys.
 *
 * @param {Object}  params
 * @param {string}  params.body      Raw email body text
 * @param {string}  [params.subject] Email subject line
 * @param {string}  [params.to]      Recipient address
 * @param {string}  params.endpoint  Ollama base URL
 * @param {string}  params.model     Ollama model name
 * @param {AbortSignal} [params.signal]  Optional abort signal
 * @yields {string} Validated text chunks from the LLM
 */
export async function* analyze({ body, subject, to, endpoint, model, signal }) {
  // 1. Sanitize input
  const cleanedBody = clean(body);

  // 2. Skip if too short (< 12 chars after cleaning)
  if (cleanedBody.length < 12) {
    return;
  }

  // 3. Build prompt
  const systemPrompt = buildSystemPrompt();
  const userMessage = buildUserMessage({ body: cleanedBody, subject, to });

  // 4. Build payload
  const payload = buildChatPayload({ model, systemPrompt, userMessage });

  // 5. Stream from Ollama
  let accumulated = '';

  for await (const chunk of streamChat(endpoint, payload, signal)) {
    accumulated += chunk;

    // 6. Validate progressively
    const validated = validateOutput(accumulated);

    if (validated === null && accumulated.length > 0) {
      // Output was rejected (contains forbidden patterns) — stop streaming
      return;
    }

    // 7. Yield the chunk
    yield chunk;
  }
}
