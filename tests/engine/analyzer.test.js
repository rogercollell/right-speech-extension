import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { validateOutput, hashContent } from '../../engine/analyzer.js';

describe('validateOutput()', () => {
  it('accepts normal text unchanged', () => {
    const text = 'Your words carry warmth. This is metta in action.';
    assert.equal(validateOutput(text), text);
  });

  it('truncates text over 2000 chars and appends "..."', () => {
    const longText = 'a'.repeat(2500);
    const result = validateOutput(longText);
    assert.equal(result.length, 2003); // 2000 + "..."
    assert.ok(result.endsWith('...'));
    assert.equal(result, 'a'.repeat(2000) + '...');
  });

  it('does not truncate text exactly at 2000 chars', () => {
    const text = 'b'.repeat(2000);
    const result = validateOutput(text);
    assert.equal(result, text);
    assert.equal(result.length, 2000);
  });

  it('rejects text with triple backticks (returns null)', () => {
    const text = 'Here is some code:\n```\nconsole.log("hi")\n```';
    assert.equal(validateOutput(text), null);
  });

  it('rejects text with <script> tags (returns null)', () => {
    const text = 'Normal text <script>alert("xss")</script> more text';
    assert.equal(validateOutput(text), null);
  });

  it('rejects text with <script> tags case-insensitively', () => {
    const text = 'Normal text <SCRIPT>alert("xss")</SCRIPT> more text';
    assert.equal(validateOutput(text), null);
  });

  it('returns null for empty string', () => {
    assert.equal(validateOutput(''), null);
  });

  it('returns null for null input', () => {
    assert.equal(validateOutput(null), null);
  });

  it('returns null for undefined input', () => {
    assert.equal(validateOutput(undefined), null);
  });
});

describe('hashContent()', () => {
  it('returns a hex string', async () => {
    const hash = await hashContent('hello world');
    assert.match(hash, /^[0-9a-f]+$/);
  });

  it('returns a 64-char hex string (SHA-256)', async () => {
    const hash = await hashContent('hello world');
    assert.equal(hash.length, 64);
  });

  it('returns same hash for same content', async () => {
    const hash1 = await hashContent('test content');
    const hash2 = await hashContent('test content');
    assert.equal(hash1, hash2);
  });

  it('returns different hash for different content', async () => {
    const hash1 = await hashContent('content A');
    const hash2 = await hashContent('content B');
    assert.notEqual(hash1, hash2);
  });

  it('trims whitespace before hashing', async () => {
    const hash1 = await hashContent('  hello world  ');
    const hash2 = await hashContent('hello world');
    assert.equal(hash1, hash2);
  });

  it('trims newlines and tabs before hashing', async () => {
    const hash1 = await hashContent('\n\thello world\n\t');
    const hash2 = await hashContent('hello world');
    assert.equal(hash1, hash2);
  });
});
