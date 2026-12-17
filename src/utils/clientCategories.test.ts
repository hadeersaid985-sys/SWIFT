import test from 'node:test';
import assert from 'node:assert/strict';
import type { ClientRenewal } from '../types/crm';
import {
  getClientCategories,
  clientMatchesCategoryFilter,
  formatClientCategoriesLabel
} from './clientCategories';

test('getClientCategories uses explicit categories when set', () => {
  const client = {
    serviceName: 'باقة شاملة',
    clientCategories: ['social_media', 'website']
  } as Partial<ClientRenewal>;

  assert.deepEqual(getClientCategories(client), ['social_media', 'website']);
  assert.equal(clientMatchesCategoryFilter(client, 'social_media'), true);
  assert.equal(clientMatchesCategoryFilter(client, 'website'), true);
  assert.equal(clientMatchesCategoryFilter(client, 'seo'), false);
});

test('getClientCategories accurately infers categories for existing legacy clients', () => {
  const seoOnly = { serviceName: 'باقة سيو وذكاء اصطناعي GEO' } as Partial<ClientRenewal>;
  const websiteOnly = { serviceName: 'استضافة وسيرفرات سويفت (2 سيستم + 2 دومين)' } as Partial<ClientRenewal>;
  const combo = { serviceName: 'باقة سوشيال ميديا وباقة سيو وموقع' } as Partial<ClientRenewal>;

  assert.deepEqual(getClientCategories(seoOnly), ['seo']);
  assert.deepEqual(getClientCategories(websiteOnly), ['website']);
  assert.deepEqual(getClientCategories(combo), ['seo', 'social_media', 'website']);
  assert.equal(formatClientCategoriesLabel(combo), 'عملاء سيو، عملاء سوشال ميديا، عملاء مواقع');
});
