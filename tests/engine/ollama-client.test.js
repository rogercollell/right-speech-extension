import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isLocalhostEndpoint, buildChatPayload } from '../../engine/ollama-client.js';

describe('isLocalhostEndpoint()', () => {
  it('accepts http://localhost:11434', () => {
    assert.equal(isLocalhostEndpoint('http://localhost:11434'), true);
  });

  it('accepts http://127.0.0.1:11434', () => {
    assert.equal(isLocalhostEndpoint('http://127.0.0.1:11434'), true);
  });

  it('accepts localhost without port', () => {
    assert.equal(isLocalhostEndpoint('http://localhost'), true);
  });

  it('rejects remote URLs', () => {
    assert.equal(isLocalhostEndpoint('http://example.com:11434'), false);
  });

  it('rejects empty string', () => {
    assert.equal(isLocalhostEndpoint(''), false);
  });

  it('rejects invalid URL', () => {
    assert.equal(isLocalhostEndpoint('not-a-url'), false);
  });
});

describe('buildChatPayload()', () => {
  it('builds correct message structure with system + user roles', () => {
    const payload = buildChatPayload({
      model: 'llama3',
      systemPrompt: 'You are a helpful assistant.',
      userMessage: 'Hello, world!',
    });

    assert.equal(payload.messages.length, 2);
    assert.equal(payload.messages[0].role, 'system');
    assert.equal(payload.messages[0].content, 'You are a helpful assistant.');
    assert.equal(payload.messages[1].role, 'user');
    assert.equal(payload.messages[1].content, 'Hello, world!');
    assert.equal(payload.model, 'llama3');
  });

  it('sets stream: true', () => {
    const payload = buildChatPayload({
      model: 'llama3',
      systemPrompt: 'System prompt.',
      userMessage: 'User message.',
    });

    assert.equal(payload.stream, true);
  });

  it('sets temperature: 0.3', () => {
    const payload = buildChatPayload({
      model: 'llama3',
      systemPrompt: 'System prompt.',
      userMessage: 'User message.',
    });

    assert.equal(payload.options.temperature, 0.3);
  });

  it('sets num_predict: 1500', () => {
    const payload = buildChatPayload({
      model: 'llama3',
      systemPrompt: 'System prompt.',
      userMessage: 'User message.',
    });

    assert.equal(payload.options.num_predict, 1500);
  });
});
