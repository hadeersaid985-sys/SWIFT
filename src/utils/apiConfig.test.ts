import test from 'node:test';
import assert from 'node:assert/strict';
import { apiUrl, normalizeApiBaseUrl, resolveApiAssetUrl } from './apiConfig';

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
