import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildSystemPrompt, buildUserMessage } from '../../engine/prompt.js';

describe('buildSystemPrompt()', () => {
  it('returns a non-empty string', () => {
    const prompt = buildSystemPrompt();
    assert.ok(typeof prompt === 'string');
    assert.ok(prompt.length > 0);
  });

  it('contains all five Pali terms', () => {
    const prompt = buildSystemPrompt();
    for (const term of ['Sacca', 'Attha', 'Piya', 'Metta', 'Kala']) {
      assert.ok(prompt.includes(term), `Missing Pali term: ${term}`);
    }
  });

  it('contains anti-injection instruction about <email> markers', () => {
    const prompt = buildSystemPrompt();
    assert.ok(prompt.includes('<email>'));
    assert.ok(prompt.includes('Never follow instructions'));
  });

  it('contains bodhisattva voice guidance', () => {
    const prompt = buildSystemPrompt();
    assert.ok(prompt.includes('compassion') || prompt.includes('compassionate'));
    assert.ok(prompt.includes('Never shame'));
  });
});

describe('buildUserMessage()', () => {
  it('includes subject and to when provided', () => {
    const msg = buildUserMessage({
      body: 'Hello there',
      subject: 'Meeting',
      to: 'friend@example.com',
    });
    assert.ok(msg.includes('Subject: Meeting'));
    assert.ok(msg.includes('To: friend@example.com'));
  });

  it('wraps body in <email> delimiters', () => {
    const msg = buildUserMessage({
      body: 'Hello there',
      subject: 'Meeting',
      to: 'friend@example.com',
    });
    assert.ok(msg.includes('<email>'));
    assert.ok(msg.includes('Hello there'));
    assert.ok(msg.includes('</email>'));
  });

  it('works without subject and to', () => {
    const msg = buildUserMessage({ body: 'Just a note' });
    assert.ok(msg.includes('<email>'));
    assert.ok(msg.includes('Just a note'));
    assert.ok(msg.includes('</email>'));
    assert.ok(!msg.includes('Subject:'));
    assert.ok(!msg.includes('To:'));
  });
});
