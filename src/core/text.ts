const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  hellip: '…',
  mdash: '—',
  ndash: '–',
  ldquo: '“',
  rdquo: '”',
  lsquo: '‘',
  rsquo: '’',
  middot: '·',
};

export function decodeEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number.parseInt(dec, 10)))
    .replace(/&([a-z]+);/gi, (match, name: string) => NAMED_ENTITIES[name.toLowerCase()] ?? match);
}

export function stripHtml(value: string): string {
  return decodeEntities(
    value
      .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<sup[^>]*>[\s\S]*?<\/sup>/gi, '')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/\s+/g, ' ')
    .trim();
}

/** Collapse whitespace while keeping the original wording and punctuation. */
export function normalizeSelection(value: string): string {
  return value
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t\f\v\u00a0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Headword normalisation for dictionary / lexicon keys. */
export function normalizeKey(value: string): string {
  return value
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Trim text at a sentence boundary, never cutting a word in the middle. */
export function summarizeText(value: string, maxLength = 160): string {
  const clean = stripHtml(value).replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLength) return clean;
  const slice = clean.slice(0, maxLength);
  const sentenceEnd = Math.max(
    slice.lastIndexOf('。'),
    slice.lastIndexOf('！'),
    slice.lastIndexOf('？'),
    slice.lastIndexOf('. '),
    slice.lastIndexOf('; '),
    slice.lastIndexOf('；'),
  );
  if (sentenceEnd >= maxLength * 0.55) {
    const cut = slice.slice(0, sentenceEnd + 1).trim();
    return cut.endsWith('.') || /[。！？；]/.test(cut) ? cut : `${cut}。`;
  }
  const wordBoundary = slice.lastIndexOf(' ');
  const cut = wordBoundary >= maxLength * 0.65 ? slice.slice(0, wordBoundary) : slice;
  return `${cut.trim()}…`;
}

export function isTermLike(value: string): boolean {
  const text = normalizeSelection(value);
  if (!text || text.length > 48) return false;
  if (/\n/.test(text)) return false;
  if (/[。！？!?；;]/.test(text)) return false;
  const latinWords = text.match(/[A-Za-z][A-Za-z'’-]*/g);
  const cjkCount = (text.match(/[\u4e00-\u9fff]/g) ?? []).length;
  if (latinWords && latinWords.length > 5) return false;
  if (!latinWords && cjkCount > 12) return false;
  return true;
}

/** Simple lemmatisation candidates for English lexicon lookups. */
export function englishLemmas(word: string): string[] {
  const w = word.toLowerCase();
  const candidates = new Set<string>([w]);
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) {
    candidates.add(w.slice(0, -1));
    if (w.endsWith('ies')) candidates.add(`${w.slice(0, -3)}y`);
    if (w.endsWith('es')) candidates.add(w.slice(0, -2));
  }
  if (w.length > 4 && w.endsWith('ed')) {
    candidates.add(w.slice(0, -2));
    candidates.add(w.slice(0, -1));
    if (w.endsWith('ied')) candidates.add(`${w.slice(0, -3)}y`);
  }
  if (w.length > 5 && w.endsWith('ing')) {
    candidates.add(w.slice(0, -3));
    candidates.add(`${w.slice(0, -3)}e`);
    if (w.length > 6 && w.at(-4) === w.at(-5)) candidates.add(w.slice(0, -4));
  }
  return [...candidates];
}

/** Deterministic 32-bit FNV-1a. Used only for cache keys, never for security. */
export function hashText(value: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

export function uid(prefix = 'z'): string {
  const random = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${random}`;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** Split text into UTF-8 byte-bounded chunks, preferring sentence/newline boundaries. */
export function splitForTranslation(text: string, maxBytes = 430): string[] {
  const encoder = new TextEncoder();
  const byteLength = (value: string) => encoder.encode(value).length;
  const clean = text.trim();
  if (!clean) return [];
  if (byteLength(clean) <= maxBytes) return [clean];

  const chunks: string[] = [];
  let remaining = clean;
  while (remaining) {
    if (byteLength(remaining) <= maxBytes) {
      chunks.push(remaining.trim());
      break;
    }
    const slice = remaining.slice(0, Math.max(1, Math.min(remaining.length, maxBytes)));
    let cut = -1;
    const boundary = /[。！？!?；;.\n]/g;
    let match: RegExpExecArray | null;
    let lastGood = -1;
    while ((match = boundary.exec(slice))) {
      const end = match.index + 1;
      if (byteLength(slice.slice(0, end)) <= maxBytes) lastGood = end;
    }
    if (lastGood >= slice.length * 0.35) cut = lastGood;
    if (cut < 0) {
      const space = slice.lastIndexOf(' ');
      cut = space > slice.length * 0.4 ? space + 1 : slice.length;
      while (cut > 1 && byteLength(slice.slice(0, cut)) > maxBytes) cut -= 1;
    }
    chunks.push(remaining.slice(0, cut).trim());
    remaining = remaining.slice(cut).trim();
  }
  return chunks.filter(Boolean);
}

export function stripReasoningWrappers(value: string): string {
  return value.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
}
