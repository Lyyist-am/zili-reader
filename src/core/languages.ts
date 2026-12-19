export interface Language {
  code: string;
  label: string;
  zhName: string;
  english: string;
  speech: string;
}

export const LANGUAGES: Language[] = [
  { code: 'zh-CN', label: '简体中文', zhName: '简体中文', english: 'Chinese (Simplified)', speech: 'zh-CN' },
  { code: 'zh-TW', label: '繁體中文', zhName: '繁体中文', english: 'Chinese (Traditional)', speech: 'zh-TW' },
  { code: 'en', label: 'English', zhName: '英语', english: 'English', speech: 'en-US' },
  { code: 'ja', label: '日本語', zhName: '日语', english: 'Japanese', speech: 'ja-JP' },
  { code: 'ko', label: '한국어', zhName: '韩语', english: 'Korean', speech: 'ko-KR' },
  { code: 'fr', label: 'Français', zhName: '法语', english: 'French', speech: 'fr-FR' },
  { code: 'de', label: 'Deutsch', zhName: '德语', english: 'German', speech: 'de-DE' },
  { code: 'es', label: 'Español', zhName: '西班牙语', english: 'Spanish', speech: 'es-ES' },
  { code: 'pt', label: 'Português', zhName: '葡萄牙语', english: 'Portuguese', speech: 'pt-BR' },
  { code: 'ru', label: 'Русский', zhName: '俄语', english: 'Russian', speech: 'ru-RU' },
  { code: 'ar', label: 'العربية', zhName: '阿拉伯语', english: 'Arabic', speech: 'ar-SA' },
  { code: 'it', label: 'Italiano', zhName: '意大利语', english: 'Italian', speech: 'it-IT' },
  { code: 'vi', label: 'Tiếng Việt', zhName: '越南语', english: 'Vietnamese', speech: 'vi-VN' },
  { code: 'th', label: 'ไทย', zhName: '泰语', english: 'Thai', speech: 'th-TH' },
  { code: 'id', label: 'Bahasa Indonesia', zhName: '印尼语', english: 'Indonesian', speech: 'id-ID' },
  { code: 'tr', label: 'Türkçe', zhName: '土耳其语', english: 'Turkish', speech: 'tr-TR' },
  { code: 'nl', label: 'Nederlands', zhName: '荷兰语', english: 'Dutch', speech: 'nl-NL' },
  { code: 'pl', label: 'Polski', zhName: '波兰语', english: 'Polish', speech: 'pl-PL' },
  { code: 'hi', label: 'हिन्दी', zhName: '印地语', english: 'Hindi', speech: 'hi-IN' },
];

export const DEFAULT_TARGET_LANG = 'zh-CN';

export function getLanguage(code: string): Language | undefined {
  return LANGUAGES.find((language) => language.code === code);
}

export function languageZhName(code: string): string {
  return getLanguage(code)?.zhName ?? code;
}

export function languageLabel(code: string): string {
  return getLanguage(code)?.label ?? code;
}

export function isSupportedLanguage(code: string): boolean {
  return LANGUAGES.some((language) => language.code === code);
}

/**
 * Lightweight, dependency-free language heuristic for the languages offered in Zili.
 * It intentionally favours predictable behaviour over statistical perfection.
 */
export function detectLanguage(text: string): string {
  const value = text.trim();
  if (!value) return 'en';

  if (/[\u3040-\u30ff]/.test(value)) return 'ja';
  if (/[\uac00-\ud7af]/.test(value)) return 'ko';
  if (/[\u4e00-\u9fff]/.test(value)) return 'zh-CN';
  if (/[\u0400-\u04ff]/.test(value)) return 'ru';
  if (/[\u0600-\u06ff]/.test(value)) return 'ar';
  if (/[\u0e00-\u0e7f]/.test(value)) return 'th';
  if (/[\u0900-\u097f]/.test(value)) return 'hi';

  const lower = value.toLowerCase();
  if (/[ăâđêôơư]/.test(lower) || /[ạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/.test(lower)) return 'vi';
  if (/[ğışİ]/.test(value) || /[çöü]/i.test(value)) {
    if (/\b(ve|bir|bu|için|ile|değil|olarak|gibi|çok|ama)\b/i.test(value)) return 'tr';
  }
  if (/[ßäöü]/i.test(value) && /\b(der|die|das|und|ist|nicht|ein|eine|mit|für|ich|auf)\b/i.test(value)) return 'de';

  const scores: Record<string, number> = {
    en: 0, fr: 0, de: 0, es: 0, pt: 0, it: 0, nl: 0, pl: 0, id: 0, tr: 0,
  };
  const markers: Record<string, string[]> = {
    en: ['the', 'and', 'is', 'are', 'of', 'to', 'in', 'that', 'it', 'for', 'with', 'this', 'was', 'on', 'you', 'not'],
    fr: ['le', 'la', 'les', 'des', 'est', 'une', 'dans', 'pour', 'avec', 'que', 'qui', 'pas', 'sur', 'ce', 'sont', 'vous'],
    de: ['der', 'die', 'das', 'und', 'ist', 'nicht', 'ein', 'eine', 'mit', 'für', 'ich', 'auf', 'sich', 'von', 'zu', 'den'],
    es: ['el', 'la', 'los', 'las', 'es', 'una', 'que', 'por', 'para', 'con', 'del', 'como', 'pero', 'más', 'este', 'son'],
    pt: ['o', 'a', 'os', 'as', 'não', 'uma', 'que', 'para', 'com', 'do', 'da', 'em', 'é', 'um', 'por', 'mais'],
    it: ['il', 'lo', 'la', 'gli', 'le', 'è', 'che', 'per', 'con', 'una', 'non', 'sono', 'del', 'della', 'come', 'anche'],
    nl: ['de', 'het', 'een', 'en', 'van', 'is', 'niet', 'voor', 'met', 'dat', 'op', 'zijn', 'maar', 'ook', 'aan', 'door'],
    pl: ['i', 'w', 'nie', 'na', 'się', 'jest', 'że', 'z', 'do', 'to', 'jak', 'ale', 'przez', 'dla', 'od', 'są'],
    id: ['yang', 'dan', 'di', 'ke', 'dari', 'itu', 'ini', 'untuk', 'dengan', 'tidak', 'dalam', 'akan', 'pada', 'adalah', 'sebagai', 'oleh'],
    tr: ['ve', 'bir', 'bu', 'için', 'ile', 'değil', 'olarak', 'gibi', 'çok', 'ama', 'daha', 'olan', 'var', 'ne', 'kadar', 'de'],
  };
  const words = lower.match(/[\p{L}']+/gu) ?? [];
  for (const word of words) {
    for (const [language, list] of Object.entries(markers)) {
      if (list.includes(word)) scores[language] += 1;
    }
  }
  // Accents are useful tie-breakers for closely related Latin languages.
  if (/[ñ¿¡]/.test(lower)) scores.es += 2;
  if (/[ãõ]/.test(lower)) scores.pt += 2;
  if (/[çèêëîïôùûœ]/.test(lower)) scores.fr += 1;
  if (/[ąćęłńóśźż]/.test(lower)) scores.pl += 3;
  if (/[āēīōū]/.test(lower)) scores.id += 1;

  let best = 'en';
  let bestScore = 0;
  for (const [language, score] of Object.entries(scores)) {
    if (score > bestScore) {
      best = language;
      bestScore = score;
    }
  }
  return best;
}
