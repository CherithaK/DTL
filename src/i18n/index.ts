import { Language } from '../types';
import { en, TranslationDict } from './en';
import { hi } from './hi';
import { es } from './es';

export type { TranslationDict };

const dictionaries: Record<Language, TranslationDict> = { en, hi, es };

export const SUPPORTED_LANGUAGES: { code: Language; label: string; nativeLabel: string }[] = [
  { code: 'en', label: 'English', nativeLabel: 'English' },
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी' },
  { code: 'es', label: 'Spanish', nativeLabel: 'Español' },
];

export function getTranslations(lang: Language): TranslationDict {
  return dictionaries[lang] || en;
}
