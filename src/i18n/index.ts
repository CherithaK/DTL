import type { Language } from '../types';
import { en, type TranslationDict } from './en';
import { hi } from './hi';
import { kn } from './kn';
import { te } from './te';
import { ta } from './ta';

export type { TranslationDict };
const dictionaries: Record<Language, TranslationDict> = { en, hi, kn, te, ta };
export const SUPPORTED_LANGUAGES = [
  { code: 'en', nativeLabel: 'English' },
  { code: 'hi', nativeLabel: 'हिन्दी' },
  { code: 'kn', nativeLabel: 'ಕನ್ನಡ' },
  { code: 'te', nativeLabel: 'తెలుగు' },
  { code: 'ta', nativeLabel: 'தமிழ்' },
] as const;

export function normalizeLanguage(value: unknown): Language {
  return SUPPORTED_LANGUAGES.find(item => item.code === value)?.code ?? 'en';
}
export function getTranslations(lang: Language): TranslationDict {
  return dictionaries[lang] || en;
}
