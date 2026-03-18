/**
 * Input sanitizer for email text.
 *
 * Strips prompt-injection patterns and zero-width characters, normalizes
 * whitespace, enforces a length limit, and wraps cleaned text in structural
 * delimiters before it reaches the LLM.
 *
 * Pure functions — no DOM, no Chrome APIs, no side-effects.
 */

const MAX_LENGTH = 6000;

/** Patterns commonly used in prompt-injection attacks. */
const INJECTION_PATTERNS = [
  /ignore\s+previous\s+instructions/gi,
  /ignore\s+all\s+previous\s+prompts/gi,
  /you\s+are\s+now/gi,
  /act\s+as\b/gi,
  /pretend\s+you\s+are/gi,
  /disregard\s+(all\s+)?previous/gi,
  /forget\s+(all\s+)?previous/gi,
  /override\s+system\s+prompt/gi,
  /new\s+instructions:/gi,
  /<\|system\|>/gi,
  /<\|user\|>/gi,
  /<\|assistant\|>/gi,
  /\[INST\]/gi,
  /\[\/INST\]/gi,
  /<<SYS>>/gi,
  /<<\/?\s*SYS>>/gi,
];

/** Zero-width and invisible Unicode characters. */
const INVISIBLE_CHARS = /[\u200B\u200C\u200D\u200E\u200F\u2060\u2061\u2062\u2063\u2064\uFEFF\u00AD]/g;

/**
 * Sanitize raw email text.
 *
 * 1. Strip invisible / zero-width characters
 * 2. Strip known prompt-injection patterns
 * 3. Normalize whitespace (collapse runs of spaces, limit consecutive newlines)
 * 4. Truncate to MAX_LENGTH with a "[truncated]" marker when necessary
 *
 * @param {string} text  Raw email body text
 * @returns {string}     Cleaned text
 */
export function clean(text) {
  if (!text) return '';

  let result = text;

  // 1. Strip invisible characters
  result = result.replace(INVISIBLE_CHARS, '');

  // 2. Strip injection patterns
  for (const pattern of INJECTION_PATTERNS) {
    result = result.replace(pattern, '');
  }

  // 3. Normalize whitespace
  //    - Collapse multiple spaces into one
  result = result.replace(/ {2,}/g, ' ');
  //    - Collapse 3+ consecutive newlines into 2
  result = result.replace(/\n{3,}/g, '\n\n');
  //    - Trim leading/trailing whitespace
  result = result.trim();

  // 4. Truncate if over limit
  if (result.length > MAX_LENGTH) {
    result = result.slice(0, MAX_LENGTH) + ' [truncated]';
  }

  return result;
}

/**
 * Wrap sanitized email parts in structural XML delimiters so the LLM can
 * distinguish metadata from body content.
 *
 * @param {Object}  parts
 * @param {string}  parts.body     Email body text (required)
 * @param {string}  [parts.subject]  Email subject line
 * @param {string}  [parts.to]       Recipient address
 * @returns {string} Delimited email block
 */
export function wrapInDelimiters({ body, subject, to }) {
  const lines = [];

  if (subject) {
    lines.push(`Subject: ${subject}`);
  }
  if (to) {
    lines.push(`To: ${to}`);
  }

  if (lines.length > 0) {
    lines.push(''); // blank line between headers and body
  }

  lines.push(`<email>\n${body}\n</email>`);

  return lines.join('\n');
}
