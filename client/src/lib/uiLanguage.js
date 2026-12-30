import { useSyncExternalStore } from 'react';
import { translations } from './uiTranslations.js';
import { extraTranslations } from './uiTranslationsExtra.js';
import { countries } from './countries.js';

export const languageOptions = [
  { value: 'en', label: 'English' },
  { value: 'hi', label: 'हिन्दी' },
  { value: 'gu', label: 'ગુજરાતી' }
];

const storageKey = 'crm-language';
const supported = new Set(languageOptions.map(option => option.value));
let language = 'en';
try {
  const saved = localStorage.getItem(storageKey);
  if (supported.has(saved)) language = saved;
} catch { /* Use English if storage is unavailable. */ }
if (typeof document !== 'undefined') document.documentElement.lang = language;
const listeners = new Set();
const subscribe = listener => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const getLanguage = () => language;
export const useLanguage = () => useSyncExternalStore(subscribe, getLanguage, () => 'en');
const countryCodes = new Map(countries.map(country => [country.name.toLowerCase(), country.code]));
const countryNames = new Map();
export function translateCountry(name) {
  if (language === 'en' || typeof name !== 'string') return name;
  const code = countryCodes.get(name.toLowerCase());
  if (!code) return name;
  try {
    if (!countryNames.has(language)) countryNames.set(language, new Intl.DisplayNames([language], { type: 'region' }));
    return countryNames.get(language).of(code) || name;
  } catch { return name; }
}

function updateLanguage(next) {
  if (!supported.has(next) || next === language) return;
  language = next;
  document.documentElement.lang = next;
  listeners.forEach(listener => listener());
}

export function setLanguage(next) {
  if (!supported.has(next)) return;
  updateLanguage(next);
  try { localStorage.setItem(storageKey, next); } catch { /* Keep the current tab working. */ }
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', event => {
    if (event.key === storageKey || event.key === null) updateLanguage(supported.has(event.newValue) ? event.newValue : 'en');
  });
}

const normalize = value => value.trim().replace(/\s+/g, ' ').toLowerCase();
const dictionary = new Map();
for (const row of (translations + '\n' + extraTranslations).split('\n')) {
  const [english, hindi, gujarati] = row.split('|');
  if (english && hindi && gujarati) dictionary.set(normalize(english), { hi: hindi, gu: gujarati });
}
const phrasePattern = new RegExp(
  '\\b(' + [...dictionary.keys()].filter(key => !['of', 'and', 'or', 'to', 'from', 'all', 'no'].includes(key)).sort((a, b) => b.length - a.length)
    .map(key => key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')\\b',
  'gi'
);

// Dynamic values are translated only when they match a known UI label.
// Static interface copy can also use the word and phrase dictionary.
export function translateUi(value, staticText = false) {
  if (language === 'en' || typeof value !== 'string') return value;
  const match = value.match(/^(\s*)([\s\S]*?)(\s*)$/);
  const [, leading, content, trailing] = match;
  const exact = dictionary.get(normalize(content));
  if (exact) return leading + exact[language] + trailing;
  if (!staticText || !/[A-Za-z]/.test(content)) return value;
  const command = content.match(/^(Select|Enter|Add|Edit|Delete|Remove|Search) (.+?)([.…]*)$/i);
  if (command) {
    const [, verb, subject, punctuation] = command;
    const noun = dictionary.get(normalize(subject));
    const endings = {
      select: { hi: 'चुनें', gu: 'પસંદ કરો' },
      enter: { hi: 'दर्ज करें', gu: 'દાખલ કરો' },
      add: { hi: 'जोड़ें', gu: 'ઉમેરો' },
      edit: { hi: 'संपादित करें', gu: 'માં ફેરફાર કરો' },
      delete: { hi: 'हटाएँ', gu: 'દૂર કરો' },
      remove: { hi: 'हटाएँ', gu: 'દૂર કરો' },
      search: { hi: 'खोजें', gu: 'શોધો' }
    };
    if (noun) return leading + noun[language] + ' ' + endings[verb.toLowerCase()][language] + punctuation + trailing;
  }
  const translated = content.replace(phrasePattern, phrase => dictionary.get(normalize(phrase))?.[language] || phrase);
  // Keep unfamiliar sentences intact when only a few of their words are known.
  const words = content.match(/[A-Za-z]{2,}/g) || [];
  const remaining = translated.match(/[A-Za-z]{2,}/g) || [];
  if (remaining.length && remaining.length > words.length * 0.2) return value;
  return leading + translated + trailing;
}
