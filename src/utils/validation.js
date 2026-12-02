/**
 * Validation and Character Counting Utilities for Social Media Content
 *
 * NOTE: Data-Driven Analytical Posts.
 * Strict target length: 400–600 characters. Maximum limit: 600 chars.
 */

const X_CHAR_LIMIT = 600;
const X_URL_WEIGHTED_LENGTH = 23;
const URL_REGEX = /https?:\/\/[^\s<>"{}|\\^`[\]]+/gi;

/**
 * Validates the user's topic
 * @param {string} topic 
 * @returns {{ valid: boolean, error?: string }}
 */
export function validateTopic(topic) {
  if (!topic || typeof topic !== 'string') {
    return { valid: false, error: 'Topic cannot be empty.' };
  }
  const trimmed = topic.trim();
  if (trimmed.length < 5) {
    return { valid: false, error: 'Topic is too short. Please provide at least 5 characters.' };
  }
  return { valid: true };
}

/**
 * Calculate standard string length and Twitter weighted length.
 * Twitter weighted length counts:
 * - Standard Latin & Arabic/Urdu scripts: 1 unit per code point.
 * - CJK and emojis: 2 units.
 * - URLs (http/https): Fixed 23 chars on X (regardless of actual URL length).
 *
 * @param {string} text
 * @param {{ maxChars?: number }} [options]
 * @returns {{ charCount: number, weightedCount: number, isOverLimit: boolean, remaining: number, maxChars: number }}
 */
export function calculateXCharacterCount(text = '', options = {}) {
  const maxChars = Number.isFinite(Number(options?.maxChars)) && Number(options.maxChars) > 0
    ? Number(options.maxChars)
    : X_CHAR_LIMIT;

  if (!text) {
    return { charCount: 0, weightedCount: 0, isOverLimit: false, remaining: maxChars, maxChars };
  }

  // Normalization
  const normalized = String(text).normalize('NFC');
  const charCount = Array.from(normalized).length;

  // Replace URLs with fixed 23-char placeholder token so X t.co URL weighting is exact
  let urlCount = 0;
  const textWithoutUrls = normalized.replace(URL_REGEX, (rawUrl) => {
    // Preserve trailing sentence punctuation outside the URL if attached
    const trailingMatch = rawUrl.match(/[.,;:!?)]+$/);
    urlCount += 1;
    return trailingMatch ? trailingMatch[0] : '';
  });

  let weightedCount = urlCount * X_URL_WEIGHTED_LENGTH;
  const codePoints = Array.from(textWithoutUrls);

  for (const char of codePoints) {
    const code = char.codePointAt(0);
    // CJK, wide forms, and supplementary emojis count as 2 in X (Twitter)
    if (
      (code >= 0x4E00 && code <= 0x9FFF) || // CJK Unified Ideographs
      (code >= 0x3400 && code <= 0x4DBF) || // CJK Extension A
      (code >= 0x20000 && code <= 0x2A6DF) || // CJK Extension B
      (code >= 0xF900 && code <= 0xFAFF) || // CJK Compatibility Ideographs
      (code >= 0x2F800 && code <= 0x2FA1F) ||
      (code >= 0xFF01 && code <= 0xFF60) || // Fullwidth Forms
      (code >= 0xFFE0 && code <= 0xFFE6) ||
      (code >= 0x1F000 && code <= 0x1FAFF) // Supplementary Emojis & Pictographs
    ) {
      weightedCount += 2;
    } else {
      weightedCount += 1;
    }
  }

  const isOverLimit = weightedCount > maxChars;
  const remaining = maxChars - weightedCount;

  return {
    charCount,
    weightedCount,
    isOverLimit,
    remaining,
    maxChars
  };
}

/**
 * Validates post idea object structure
 * @param {object} idea 
 * @returns {boolean}
 */
export function validatePostIdea(idea) {
  if (!idea) return false;
  return Boolean(
    idea.english && idea.english.text &&
    idea.romanUrdu && idea.romanUrdu.text &&
    idea.plainUrdu && idea.plainUrdu.text
  );
}
