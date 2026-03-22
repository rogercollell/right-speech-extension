/**
 * Background service worker for the Right Speech extension.
 *
 * Acts as a proxy between content scripts and the local Ollama instance.
 * Content scripts cannot reliably reach localhost due to CSP restrictions,
 * so all LLM communication goes through here.
 */

importScripts('lib/ollama.js', 'prompts/right-speech.js');

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'analyze') {
    handleAnalyze(message.text)
      .then(sendResponse)
      .catch((err) => sendResponse({ error: err.message }));
    return true; // Keep the message channel open for async response
  }

  if (message.type === 'status') {
    ollamaStatus()
      .then(sendResponse)
      .catch((err) => sendResponse({ available: false, error: err.message }));
    return true;
  }
});

/**
 * Analyze a message draft using Ollama and the Right Speech prompt.
 * @param {string} text - The user's draft message
 * @returns {Promise<{ flags: Array, rewrite: string, summary: string } | { error: string }>}
 */
async function handleAnalyze(text) {
  if (!text || !text.trim()) {
    return { error: 'No text to analyze.' };
  }

  // Check Ollama availability first
  const status = await ollamaStatus();
  if (!status.available) {
    return {
      error: 'Cannot reach Ollama. Make sure it is running (ollama serve) on localhost:11434.',
    };
  }

  // Check if the model is available
  const model = globalThis.DEFAULT_MODEL;
  if (status.models && !status.models.some((m) => m.startsWith(model))) {
    return {
      error: `Model "${model}" is not installed. Run: ollama pull ${model}`,
    };
  }

  const systemPrompt = RightSpeechPrompt.system;
  const userPrompt = RightSpeechPrompt.buildUserPrompt(text);

  const raw = await ollamaGenerate(systemPrompt, userPrompt, model);
  const parsed = RightSpeechPrompt.parseResponse(raw);

  if (!parsed) {
    return {
      error: 'Could not parse the response from the language model. Please try again.',
      raw,
    };
  }

  return parsed;
}
