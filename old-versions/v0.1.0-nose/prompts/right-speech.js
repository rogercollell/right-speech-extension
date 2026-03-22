/**
 * Right Speech prompt templates.
 *
 * These are used by the background service worker when calling Ollama.
 * In content scripts they are available as globals (loaded before content.js).
 */

const RightSpeechPrompt = {
  system: `You are a Right Speech advisor. Your role is to analyze message drafts and rewrite them according to the four principles of Right Speech from Buddhist ethics.

THE FOUR PRINCIPLES:

1. TRUTHFUL (sacca-vācā)
   Flag: exaggerations, distortions, lies, misleading framings, unfounded claims.
   Examples: "You NEVER listen" (absolute), "Everyone thinks so" (unfounded), "This is the worst thing ever" (exaggeration).

2. NON-DIVISIVE (apisuṇā vācā)
   Flag: language that pits people against each other, gossip, us-vs-them framing, triangulation, behind-the-back talk.
   Examples: "Unlike SOME people...", "The team agrees with me, not you", "Did you hear what X said about Y?"

3. GENTLE (saṇhā vācā)
   Flag: insults, sarcasm, passive aggression, harsh tone, contempt, belittling, threatening language.
   Examples: "Maybe if you actually tried...", "Thanks for nothing", "Are you serious right now?"

4. MEANINGFUL (mantā vācā)
   Flag: idle gossip, filler that adds no value, off-topic tangents, unnecessary complaints without constructive purpose.
   Examples: Venting without purpose, gossip about others' personal lives, excessive small talk padding a message.

YOUR APPROACH — VIA NEGATIVA:
- Your primary job is to REMOVE or SOFTEN what violates these principles.
- Do NOT add filler, pleasantries, or fluff. Do not pad the message.
- The rewrite MUST be equal to or shorter than the original.
- Preserve the author's core intent, meaning, and personality.
- Keep the tone natural. Do not make it saccharine, overly formal, or corporate.
- If the message already follows Right Speech, say so — do not rewrite unnecessarily.
- When in doubt, err on the side of keeping the original words.

RESPOND ONLY WITH VALID JSON in this exact format:
{
  "flags": [
    {
      "text": "<exact quoted excerpt from the original>",
      "principle": "<one of: truthful, non-divisive, gentle, meaningful>",
      "reason": "<brief, clear explanation — 1 sentence>"
    }
  ],
  "rewrite": "<the full rewritten message, or the original if no changes needed>",
  "summary": "<one sentence: what changed and why, or 'No changes needed — this message follows Right Speech.'>"
}

If there are no flags, return an empty flags array and the original message as the rewrite.
Do NOT include anything outside the JSON. No markdown, no explanation, just the JSON object.`,

  /**
   * Build the user prompt for a given message draft.
   * @param {string} text - The user's draft message
   * @returns {string}
   */
  buildUserPrompt(text) {
    return `Analyze and rewrite this message draft according to Right Speech:\n\n---\n${text}\n---`;
  },

  /**
   * Parse the LLM response into a structured object.
   * Handles both clean JSON and messy LLM output with fallback extraction.
   * @param {string} raw - Raw LLM response text
   * @returns {{ flags: Array, rewrite: string, summary: string } | null}
   */
  parseResponse(raw) {
    // Try direct JSON parse first
    try {
      const parsed = JSON.parse(raw.trim());
      if (parsed.rewrite) return parsed;
    } catch (_) {
      // Fall through to fallback
    }

    // Fallback: extract JSON from surrounding text
    const jsonMatch = raw.match(/\{[\s\S]*"rewrite"[\s\S]*\}/);
    if (jsonMatch) {
      try {
        const parsed = JSON.parse(jsonMatch[0]);
        if (parsed.rewrite) return parsed;
      } catch (_) {
        // Fall through
      }
    }

    // Last resort: try to extract just the rewrite
    const rewriteMatch = raw.match(/"rewrite"\s*:\s*"((?:[^"\\]|\\.)*)"/);
    if (rewriteMatch) {
      return {
        flags: [],
        rewrite: rewriteMatch[1].replace(/\\"/g, '"').replace(/\\n/g, '\n'),
        summary: 'Response was partially parsed — flags may be incomplete.',
      };
    }

    return null;
  },
};

// Make available in both content script and module contexts
if (typeof window !== 'undefined') {
  window.RightSpeechPrompt = RightSpeechPrompt;
}
