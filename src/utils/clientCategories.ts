import type { ClientRenewal, ClientServiceCategory } from '../types/crm';

export interface ClientCategoryOption {
  id: ClientServiceCategory;
  label: string;
  shortLabel: string;
  badgeClass: string;
  pillActiveClass: string;
  pillIdleClass: string;
}

export const CLIENT_SERVICE_CATEGORIES: Record<ClientServiceCategory, ClientCategoryOption> = {
  seo: {
    id: 'seo',
    label: 'عملاء سيو',
    shortLabel: 'سيو (SEO)',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    pillActiveClass: 'bg-emerald-600 text-white border-emerald-700 shadow-xs',
    pillIdleClass: 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
  },
  social_media: {
    id: 'social_media',
    label: 'عملاء سوشال ميديا',
    shortLabel: 'سوشال ميديا',
    badgeClass: 'bg-pink-100 text-pink-800 border-pink-300',
    pillActiveClass: 'bg-pink-600 text-white border-pink-700 shadow-xs',
    pillIdleClass: 'bg-pink-50 text-pink-800 border-pink-200 hover:bg-pink-100'
  },
  website: {
    id: 'website',
    label: 'عملاء مواقع',
    shortLabel: 'مواقع إلكترونية',
    badgeClass: 'bg-sky-100 text-sky-800 border-sky-300',
    pillActiveClass: 'bg-sky-600 text-white border-sky-700 shadow-xs',
    pillIdleClass: 'bg-sky-50 text-sky-800 border-sky-200 hover:bg-sky-100'
  }
};

export const CLIENT_CATEGORY_LIST: ClientCategoryOption[] = [
  CLIENT_SERVICE_CATEGORIES.seo,
  CLIENT_SERVICE_CATEGORIES.social_media,
  CLIENT_SERVICE_CATEGORIES.website
];

const VALID_CATEGORY_SET = new Set<ClientServiceCategory>(['seo', 'social_media', 'website']);

export const normalizeClientCategories = (cats?: unknown): ClientServiceCategory[] => {
  if (!Array.isArray(cats)) return [];
  const unique = new Set<ClientServiceCategory>();
  for (const item of cats) {
    if (typeof item === 'string' && VALID_CATEGORY_SET.has(item as ClientServiceCategory)) {
      unique.add(item as ClientServiceCategory);
    }
  }
  return Array.from(unique);
};

export const inferClientCategoriesFromClient = (
  client: Partial<Pick<ClientRenewal, 'serviceName' | 'packageType' | 'projectDescription' | 'notes'>>
): ClientServiceCategory[] => {
  const text = `${client.serviceName || ''} ${client.packageType || ''} ${client.projectDescription || ''} ${client.notes || ''}`
    .toLowerCase()
    .replace(/[إأآا]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي');

  const detected = new Set<ClientServiceCategory>();

  if (
    /(^|[\s+،,/()])(سيو|seo|geo|جي يو|باك لينك|backlink|مقال|مقالات|محركات البحث)($|[\s+،,/()])/i.test(text) ||
    text.includes('سيو') ||
    text.includes('seo') ||
    text.includes('geo') ||
    text.includes('باك لينك') ||
    text.includes('مقالات')
  ) {
    detected.add('seo');
  }

  if (
    text.includes('سوشال') ||
    text.includes('سوشيال') ||
    text.includes('social') ||
    text.includes('ريلز') ||
    text.includes('بوستات') ||
    text.includes('انستجرام') ||
    text.includes('انستقرام') ||
    text.includes('تيك توك') ||
    text.includes('فيسبوك') ||
    text.includes('سوشل')
  ) {
    detected.add('social_media');
  }

  if (
    text.includes('موقع') ||
    text.includes('مواقع') ||
    text.includes('ويب سايت') ||
    text.includes('ويبسايت') ||
    text.includes('استضافه') ||
    text.includes('استضافة') ||
    text.includes('سيرفر') ||
    text.includes('سيرفرات') ||
    text.includes('دومين') ||
    text.includes('هوست') ||
    text.includes('ووردبريس') ||
    text.includes('wordpress') ||
    text.includes('متجر') ||
    /\bweb(site)?\b/i.test(text)
  ) {
    detected.add('website');
  }

  return Array.from(detected);
};

export const getClientCategories = (
  client: Partial<Pick<ClientRenewal, 'clientCategories' | 'serviceName' | 'packageType' | 'projectDescription' | 'notes'>>
): ClientServiceCategory[] => {
  const explicit = normalizeClientCategories(client.clientCategories);
  if (explicit.length > 0) return explicit;
  return inferClientCategoriesFromClient(client);
};

export type ClientCategoryFilterValue = 'all' | ClientServiceCategory;

export const clientMatchesCategoryFilter = (
  client: Partial<ClientRenewal>,
  filter: ClientCategoryFilterValue
): boolean => {
  if (!filter || filter === 'all') return true;
  return getClientCategories(client).includes(filter);
};

export const formatClientCategoriesLabel = (client: Partial<ClientRenewal>): string => {
  const cats = getClientCategories(client);
  if (cats.length === 0) return 'غير مصنف';
  return cats.map(c => CLIENT_SERVICE_CATEGORIES[c].label).join('، ');
};
