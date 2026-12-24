import test from 'node:test';
import assert from 'node:assert/strict';
import {
  apiUrl,
  normalizeApiBaseUrl,
  resolveApiBaseUrl,
  isExternalApiConfigured,
  resolveApiAssetUrl,
  isJsonResponse,
  isSseSupported,
  setSseSupported,
  subscribeSseSupported,
  detectEngineFromPayload
} from './apiConfig';

test('normalizeApiBaseUrl trims whitespace and trailing slashes', () => {
  assert.equal(normalizeApiBaseUrl('  https://api.tazkoraio.com///  '), 'https://api.tazkoraio.com');
  assert.equal(normalizeApiBaseUrl(''), '');
  assert.equal(normalizeApiBaseUrl(null), '');
});

test('apiUrl keeps relative path when base URL is empty and prefixes when configured', () => {
  assert.equal(apiUrl('/api/tasks', ''), '/api/tasks');
  assert.equal(apiUrl('/api/tasks?_t=123', 'https://api.tazkoraio.com/'), 'https://api.tazkoraio.com/api/tasks?_t=123');
  assert.equal(apiUrl('api/health', 'https://api.tazkoraio.com'), 'https://api.tazkoraio.com/api/health');
});

test('resolveApiBaseUrl prefers VITE_API_BASE_URL and auto-routes tazkoraio.com to api.tazkoraio.com', () => {
  assert.equal(resolveApiBaseUrl('https://custom.example.com/', 'tazkoraio.com'), 'https://custom.example.com');
  assert.equal(resolveApiBaseUrl('', 'tazkoraio.com'), 'https://api.tazkoraio.com');
  assert.equal(resolveApiBaseUrl(undefined, 'www.tazkoraio.com'), 'https://api.tazkoraio.com');
  assert.equal(resolveApiBaseUrl('', 'localhost'), '');
  assert.equal(resolveApiBaseUrl('', '127.0.0.1'), '');
  assert.equal(resolveApiBaseUrl('', 'ais-dev-example.europe-west2.run.app'), '');
  assert.equal(isExternalApiConfigured('', 'tazkoraio.com'), true);
  assert.equal(isExternalApiConfigured('', 'www.tazkoraio.com'), true);
  assert.equal(isExternalApiConfigured('https://api.tazkoraio.com', 'localhost'), true);
  assert.equal(isExternalApiConfigured('', 'localhost'), false);
});

test('resolveApiAssetUrl prefixes only /api/ asset paths and preserves data/http URLs', () => {
  assert.equal(
    resolveApiAssetUrl('/api/chat/uploads/test.png', 'https://api.tazkoraio.com'),
    'https://api.tazkoraio.com/api/chat/uploads/test.png'
  );
  assert.equal(
    resolveApiAssetUrl('https://cdn.example.com/a.png', 'https://api.tazkoraio.com'),
    'https://cdn.example.com/a.png'
  );
  assert.equal(
    resolveApiAssetUrl('data:image/png;base64,abc', 'https://api.tazkoraio.com'),
    'data:image/png;base64,abc'
  );
  assert.equal(resolveApiAssetUrl('/api/chat/uploads/test.png', ''), '/api/chat/uploads/test.png');
});

test('isJsonResponse accepts JSON content types and rejects HTML/missing responses', () => {
  assert.equal(isJsonResponse({ headers: new Headers({ 'content-type': 'application/json; charset=utf-8' }) }), true);
  assert.equal(isJsonResponse({ headers: new Headers({ 'content-type': 'application/vnd.api+json' }) }), true);
  assert.equal(isJsonResponse({ headers: new Headers({ 'content-type': 'text/html; charset=utf-8' }) }), false);
  assert.equal(isJsonResponse({ headers: new Headers() }), false);
  assert.equal(isJsonResponse(null), false);
});

test('detectEngineFromPayload disables SSE for Hostinger PHP and notifies subscribers once per change', () => {
  setSseSupported(true);
  const events: boolean[] = [];
  const unsub = subscribeSseSupported(val => events.push(val));

  try {
    detectEngineFromPayload({ engine: 'hostinger-php-mysql' });
    assert.equal(isSseSupported(), false);
    // Repeated identical payload should not re-notify
    detectEngineFromPayload({ sseSupported: false });
    assert.deepEqual(events, [false]);

    detectEngineFromPayload({ engine: 'node-express-sse', sseSupported: true });
    assert.equal(isSseSupported(), true);
    assert.deepEqual(events, [false, true]);
  } finally {
    unsub();
    setSseSupported(true);
  }
});

