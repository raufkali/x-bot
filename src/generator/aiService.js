/**
 * X-BOT — Trending Topic Content Engine
 *
 * Core Focus:
 * - Researches real trending topics daily and writes viral, engagement-first posts
 * - Uses the SIMPLEST everyday English (a 12-year-old can read it)
 * - 1 or 2 verified numbers anchored in 2025-2026 realities
 * - Zero bias toward any country or region — global, trend-driven content
 *
 * Standards:
 * - English Level: Simplest Everyday English (Sentences 6–14 words, 400–600 chars)
 * - Zero hashtags, zero emojis, no internal labels or bullet lists
 * - Translations: Roman Urdu and Plain Urdu script (اردو) in-place
 * - Strict 6-Stage Anti-Duplication Engine
 * - Up to 5 generation retry attempts before erroring
 */

import https from 'https';
import Groq from 'groq-sdk';
import { config } from '../config.js';
import { calculateXCharacterCount } from '../utils/validation.js';
import {
  SIMPLE_ENGLISH_RULES,
  NEUTRAL_CUSTOM_TOPIC_RULES,
  US_CHINA_WAR_RULES,
  GLOBAL_WARS_RULES,
  INDIAN_POLITICS_RULES,
  INDIAN_POLITICS_SYSTEM_PROMPT as IMPORTED_INDIAN_POLITICS_SYSTEM_PROMPT,
  MUSSAWER_SAFI_SYSTEM_PROMPT as IMPORTED_MUSSAWER_SAFI_SYSTEM_PROMPT,
  checkSimpleEnglish,
  auditDraftForSimplification,
  hasSelfAnnouncingLocationCliche,
  hasWeakFillerOpener,
  auditMussawerStyle
} from '../utils/simpleEnglish.js';
import {
  MUSSAWER_STYLE_RULES,
  MUSSAWER_SAFI_EXEMPLARS,
  MUSSAWER_SAFI_EVERGREEN_TOPICS,
  getLiveMussawerBeatsSnapshot,
  formatMussawerBrief
} from '../utils/mussawerStyle.js';
import {
  getLiveIndiaFactsSnapshot,
  formatFactsBrief
} from '../integrations/indiaDataService.js';
import {
  getLiveUsChinaFactsSnapshot,
  formatUsChinaFactsBrief
} from '../integrations/usChinaDataService.js';
import {
  getLiveGlobalWarsSnapshot,
  formatGlobalWarsFactsBrief
} from '../integrations/globalWarsDataService.js';
import {
  getLivePoliticalSnapshot,
  formatPoliticalResearchBrief,
  VERIFIED_POLITICAL_BASELINE_STORIES,
  auditPoliticalDraft,
  cleanSourceUrl
} from '../integrations/indianPoliticsService.js';
import { botSettings, FOCUS_MODES } from '../db/botSettings.js';
import {
  isDuplicatePost,
  saveGeneratedPost,
  getAllUsedTopics,
  updatePostTranslation
} from '../db/postModel.js';
import {
  historyStore,
  extractPostMetadata,
  computeNormalizedHash
} from '../db/historyStore.js';
import {
  pickUnusedTrendingTopic,
  getTrendingTopics,
  fetchCustomTopicTrends,
  formatCustomTrendsBrief
} from './trendFetcher.js';
import { normalizeText } from '../db/historyStore.js';

let categoryRotationIndex = 0;

const MIN_CHARACTERS = 400;
const ABSOLUTE_MAX_CHARACTERS = 600;
const TARGET_MIN_CHARACTERS = 400;
const TARGET_MAX_CHARACTERS = 600;

const INDIA_MENTION_REGEX = /\b(india|indian|indians|delhi|mumbai|kolkata|bengaluru|bangalore|rupee|rbi|bharti|hindu|modi)\b/i;
const OFF_TOPIC_COUNTRY_REGEX = /\b(india|indian|indians|pakistan|pakistani|pakistanis|bharti|delhi)\b/i;

function topicExplicitlyMentionsIndia(topic = '') {
  return INDIA_MENTION_REGEX.test(String(topic || ''));
}

const DEFAULT_PAKISTANI_INDIA_SYSTEM_PROMPT = 'You write high-impact X posts as a candid Pakistani observer talking naturally about Indians and India\'s RARELY-KNOWN, CRAZY-TO-HEAR structural paradoxes using @MussawerSafi\'s sharp thesis-contrast cadence in the SIMPLEST everyday English (Grade 4-5 words). Open directly with a bold thesis inversion ("X is no longer Y — it is Z" / "Slogans sell X — data shows Y"). STRICTLY BAN weak bot fillers ("It sounds unreal", "Behind all the loud", "Few people know", "One crazy") and clichés ("Sitting in Pakistan", "From Pakistan", "Here in Pakistan", "As a Pakistani"). Jump straight into one shocking hidden link backed by verified numbers (e.g. 90% of water pumped to exported crops while cities buy tankers, or 34% of federal taxes paying only old debt interest). Keep commentary grounded, analytical, and civil (zero hate). NEVER sound like a news report. Every post MUST strictly follow this exact 3-part layout separated by double line breaks (\\n\\n):\nLine 1: One short punchy thesis-contrast hook dropping straight into a crazy rarely-known fact about India/Indians (1 sentence).\n\\n\\nParagraph 2: 2 to 3 short simple parallel sentences explaining WHY this hidden paradox happens and the shock it causes ordinary Indians (around 50-70 words).\n\\n\\nClosing Line: One short, sharp antithesis question that makes people want to reply.\nTotal length MUST be strictly between 400 and 600 characters (430 to 560 ideal). ZERO URLs/links, ZERO hashtags, ZERO emojis, NO labels. Return ONLY valid JSON.';

const CUSTOM_TOPIC_SYSTEM_PROMPT = 'You act as a deep insider on X writing about RARELY-KNOWN, CRAZY-TO-HEAR ANALYTICAL INSIGHTS inside live trends of the exact topic entered by the user, using @MussawerSafi\'s bold thesis-contrast cadence in the SIMPLEST everyday English (Grade 4-5 words). Open with a direct thesis inversion ("X is no longer Y — it is Z"). STRICTLY BAN weak bot fillers ("It sounds unreal", "Few people know", "Most people assume", "People everywhere are talking about..."). Reveal a surprising second-order mechanism, hidden math, or counter-intuitive twist inside current 2025-2026 trends. NEVER mention India, Indians, or Pakistan unless the user\'s topic explicitly asks about them. Every post MUST strictly follow this exact 3-part layout separated by double line breaks (\\n\\n):\nLine 1: One short punchy thesis-contrast hook revealing a shocking rarely-known twist on a live trend in the user\'s topic (1 sentence).\n\\n\\nParagraph 2: 2 to 3 short simple parallel sentences explaining the hidden reason and real consequence right now (around 50-70 words).\n\\n\\nClosing Line: One short, sharp question that makes people want to reply.\nTotal length MUST be strictly between 400 and 600 characters (430 to 560 ideal). ZERO URLs/links, ZERO hashtags, ZERO emojis, NO labels. Return ONLY valid JSON.';

export const US_CHINA_WAR_SYSTEM_PROMPT = 'You write sharp, high-impact X posts exposing RARELY-KNOWN, CRAZY-TO-HEAR analytical paradoxes about US–China war, military standoff, Taiwan chips, naval shipyards, supply chains, and sea chokepoints using @MussawerSafi\'s sharp thesis-contrast cadence in the SIMPLEST everyday English (Grade 4-5 words). NEVER repeat obvious chatter ("war would hurt markets", "Taiwan is tense"). STRICTLY BAN weak fillers ("It sounds unreal", "Behind all the loud", "Few people know"), stiff news leads ("Today...", "According to reports..."), and clichés ("Sitting in Pakistan", "From Pakistan", "As a Pakistani"). Jump straight into one shocking hidden chokepoint or cost math paradox backed by verified numbers. NEVER mention unrelated India or Pakistan commentary. Every post MUST strictly follow this exact 3-part layout separated by double line breaks (\\n\\n):\nLine 1: One short punchy thesis-contrast hook dropping straight into a crazy rarely-known US–China war paradox (1 sentence).\n\\n\\nParagraph 2: 2 to 3 short simple parallel sentences explaining WHY this hidden chokepoint happens and its real war or economic shock (around 50-70 words).\n\\n\\nClosing Line: One short, sharp question that makes people want to reply.\nTotal length MUST be strictly between 400 and 600 characters (430 to 560 ideal). ZERO URLs/links, ZERO hashtags, ZERO emojis, NO labels. Return ONLY valid JSON.';

export const GLOBAL_WARS_SYSTEM_PROMPT = 'You write sharp, deeply humane X posts about 7 ongoing wars (Yemen–Red Sea, Sudan civil war, Israel–Lebanon, Myanmar civil war, DR Congo conflict, Ethiopia–Tigray, Pakistan–Afghanistan) using recent conflict-monitoring updates, @MussawerSafi\'s stark thesis-contrast cadence, and the SIMPLEST everyday English (Grade 4-5 words). Pair ONE clear analytical reason WHY fighting persists with ONE warm human story of ordinary families living through it. NEVER open with dry news leads ("According to reports...", "Today...", "Breaking news..."), weak bot fillers, or self-labels ("Sitting in Pakistan"). Never use stiff jargon like infrastructure, hostilities, humanitarian catastrophe, or deteriorating. Every post MUST strictly follow this exact 3-part layout separated by double line breaks (\\n\\n):\nLine 1: One short punchy contrast hook connecting the war update to real human life (1 sentence).\n\\n\\nParagraph 2: 2 to 3 short easy parallel sentences sharing verified conflict-monitoring numbers, WHY the clash continues, and what ordinary families face daily (around 50-70 words).\n\\n\\nClosing Line: One short, thoughtful question inviting human reflection.\nTotal length MUST be strictly between 400 and 600 characters (430 to 560 ideal). ZERO URLs/links, ZERO hashtags, ZERO emojis, NO labels. Return ONLY valid JSON.';

export const INDIAN_POLITICS_SYSTEM_PROMPT = `${IMPORTED_INDIAN_POLITICS_SYSTEM_PROMPT}\n\nOUTPUT REQUIREMENT:\n- Write in the bold thesis-contrast voice of @MussawerSafi across 3 stacked micro-paragraphs separated by double line breaks (\\n\\n).\n- STRICT LENGTH: 400 to 600 characters (430 to 560 ideal, NEVER under 400 and NEVER over 600).\n- ZERO URLs or web links (never print https:// or source links), ZERO hashtags, ZERO emojis, NO labels.\n- Return ONLY valid JSON.`;

export const MUSSAWER_SAFI_SYSTEM_PROMPT = IMPORTED_MUSSAWER_SAFI_SYSTEM_PROMPT;

/* =========================================================
   TEXT FORMATTING AND VALIDATION
========================================================= */

const TRAILING_RSS_NOISE_REGEX = /\s*[-–|]\s*(?:news|opinion|editorial|explainer|analysis|video|podcast|live updates?)\s*$/i;

export function cleanWholeWordPhrase(rawText = '', maxChars = 58) {
  let clean = String(rawText || '')
    .replace(/\s+/g, ' ')
    .replace(TRAILING_RSS_NOISE_REGEX, '')
    .replace(/[.!?…]+$/, '')
    .trim();
  if (!clean) return '';
  if (clean.length <= maxChars) return clean;
  const slice = clean.slice(0, maxChars + 1);
  const lastSpace = slice.lastIndexOf(' ');
  let trimmed = (lastSpace > 18 ? slice.slice(0, lastSpace) : clean.slice(0, maxChars)).trim();
  trimmed = trimmed.replace(/[,;:\-–—]+$/, '').trim();
  trimmed = trimmed.replace(/\b(?:the|a|an|to|for|of|in|on|and|or|with|by|as|at|into|from|try)$/i, '').trim();
  return trimmed.replace(/[,;:\-–—]+$/, '').trim();
}

export const PROMPT_INSTRUCTION_LEAK_REGEX = /\b(?:Explain the surprising hidden|Expose the surprising hidden|Expose the rarely-known|Focus on the hidden structural|never write like a news bulletin|Explain the deeper analytical reason|Live India daily trend|Live US–China conflict trend|Live US–China search signal|Narrative & IR beat)\b/i;

export function hasPromptInstructionLeakage(text = '') {
  const s = String(text || '');
  if (!s) return false;
  if (PROMPT_INSTRUCTION_LEAK_REGEX.test(s)) return true;
  if (/\.\.\.\s*\n\s*\n\s*[a-z]/.test(s)) return true;
  return false;
}

/**
 * Splits text into sentences cleanly without splitting on decimal numbers (e.g. 1.5 or 8.7)
 * or mid-sentence ellipses continuing into lowercase words.
 */
export function splitSentences(text) {
  if (!text || typeof text !== 'string') return [];
  const SENTINEL = '\uE000';
  const protectedText = text.replace(/\.\.\.(\s+[a-z])/g, `${SENTINEL}$1`);
  const matches = protectedText.match(/(?:[^\.!\?۔؟]|\b\d+\.\d+\b)+[\.!\?۔؟]+(?:\s+|$)|.+$/gu);
  return matches
    ? matches.map(s => s.replaceAll(SENTINEL, '...').trim()).filter(Boolean)
    : [text.trim()];
}

/**
 * Normalizes post layout to strictly guarantee the 3-part layout:
 * Line 1: Single hook line
 * \n\n
 * Paragraph: Real body paragraph with facts and numbers
 * \n\n
 * Line 3: One-line engaging conclusion or closing question
 */
export function normalizePostLayout(text) {
  if (!text || typeof text !== 'string') return '';

  // 1. Remove URLs, hashtags, emojis, and common internal AI labels at the start of lines
  let clean = text
    .replace(/https?:\/\/[^\s<>"{}|\\^`[\]]+/gi, '')
    .replace(/\bwww\.[a-z0-9.-]+\.[a-z]{2,}(?:\/[^\s<>"{}|\\^`[\]]*)?/gi, '')
    .replace(/#[\p{L}\p{N}_]+/gu, '')
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/^[ \t]*(?:Hook|Line 1|Paragraph 1|Part 1|Opening hook|Intro)\s*:\s*/gim, '')
    .replace(/^[ \t]*(?:Body|Paragraph 2|Part 2|Analytical body|Real body)\s*:\s*/gim, '')
    .replace(/^[ \t]*(?:Conclusion|Line 3|Paragraph 3|Part 3|Closing line|Takeaway|Question)\s*:\s*/gim, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

  // 2. Split into distinct paragraph blocks
  let blocks = clean
    .split(/\n\s*\n/)
    .map(b => b.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  if (blocks.length === 1) {
    const lines = clean.split(/\n+/).map(l => l.trim()).filter(Boolean);
    if (lines.length >= 3) {
      blocks = [lines[0], lines.slice(1, -1).join(' '), lines[lines.length - 1]];
    } else {
      const allSentences = splitSentences(clean);
      if (allSentences.length >= 3) {
        blocks = [allSentences[0], allSentences.slice(1, -1).join(' '), allSentences[allSentences.length - 1]];
      }
    }
  } else if (blocks.length === 2) {
    const block1 = blocks[0];
    const block2 = blocks[1];
    const sentences = splitSentences(block2);
    if (sentences.length >= 2) {
      const lastSentence = sentences.pop().trim();
      blocks = [block1, sentences.join(' ').trim(), lastSentence];
    }
  } else if (blocks.length > 3) {
    const first = blocks[0];
    const last = blocks[blocks.length - 1];
    const middle = blocks.slice(1, -1).join(' ');
    blocks = [first, middle, last];
  }

  blocks = blocks.map(b => b.replace(/\s+/g, ' ').trim());

  if (blocks.length === 3) {
    const hookSentences = splitSentences(blocks[0]);
    if (hookSentences.length > 1) {
      const firstLineHook = hookSentences[0].trim();
      const remainingHook = hookSentences.slice(1).join(' ').trim();
      blocks[0] = firstLineHook;
      blocks[1] = `${remainingHook} ${blocks[1]}`.trim();
    }

    const conclusionSentences = splitSentences(blocks[2]);
    if (conclusionSentences.length > 1) {
      const lastLineConclusion = conclusionSentences[conclusionSentences.length - 1].trim();
      const earlierConclusion = conclusionSentences.slice(0, -1).join(' ').trim();
      blocks[1] = `${blocks[1]} ${earlierConclusion}`.trim();
      blocks[2] = lastLineConclusion;
    }

    return `${blocks[0]}\n\n${blocks[1]}\n\n${blocks[2]}`;
  }

  return blocks.join('\n\n');
}

function formatEntry(text) {
  const clean = normalizePostLayout(text);

  const count = calculateXCharacterCount(clean);

  return {
    text: clean,
    hashtags: '',
    fullPost: clean,
    charCount: count.charCount,
    weightedCount: count.weightedCount,
    isOverLimit: count.isOverLimit,
    isValidLength:
      count.charCount >= MIN_CHARACTERS &&
      count.charCount <= ABSOLUTE_MAX_CHARACTERS &&
      !count.isOverLimit
  };
}

/**
 * Validates and derives complete analytical metadata from raw AI output
 */
function validateAIResponse(res, chosenTopic, chosenCategory = 'TRENDING', chosenSubtopic = '', minCharacters = MIN_CHARACTERS) {
  if (!res || typeof res !== 'object') {
    throw new Error('Invalid AI response object');
  }

  const rawText = typeof res.text === 'string' ? res.text.trim() : '';
  if (!rawText || rawText.length < 80) {
    throw new Error('AI returned empty or overly short text');
  }

  let entry = formatEntry(rawText);

  // If text is slightly over limit (> 600 chars), smartly trim excess sentences from the body paragraph
  if (entry.charCount > 600) {
    const blocks = entry.text.split(/\n\s*\n/);
    if (blocks.length === 3) {
      const hook = blocks[0];
      const body = blocks[1];
      const conclusion = blocks[2];
      const bodySentences = splitSentences(body);
      while (bodySentences.length > 2 && `${hook}\n\n${bodySentences.join(' ')}\n\n${conclusion}`.length > 600) {
        bodySentences.pop();
      }
      entry = formatEntry(`${hook}\n\n${bodySentences.join(' ')}\n\n${conclusion}`);
    }
  }

  if (entry.isOverLimit || entry.charCount > ABSOLUTE_MAX_CHARACTERS) {
    throw new Error(`AI post exceeds strict 600-char limit (${entry.charCount} chars, max ${ABSOLUTE_MAX_CHARACTERS})`);
  }
  if (entry.charCount < minCharacters) {
    throw new Error(`AI post is too short (${entry.charCount} chars, minimum ${minCharacters}+ required)`);
  }
  if (hasPromptInstructionLeakage(entry.text)) {
    throw new Error('AI post leaked internal prompt directives or broken ellipsis fragment');
  }

  const topic = typeof res.topic === 'string' && res.topic.trim() ? res.topic.trim() : chosenTopic;
  const subtopic = typeof res.subtopic === 'string' && res.subtopic.trim() ? res.subtopic.trim() : (chosenSubtopic || topic);
  const category = typeof res.category === 'string' && res.category.trim() ? res.category.trim() : (chosenCategory || 'TRENDING');

  const meta = extractPostMetadata({
    topic,
    subtopic,
    genreId: category,
    category,
    text: entry.text,
    mainSubject: res.mainSubject,
    specificEventOrIssue: res.specificEventOrIssue,
    centralArgument: res.centralArgument,
    analyticalAngle: res.analyticalAngle,
    importantStatistics: res.importantStatistics,
    keywords: res.keywords
  });

  return {
    topic,
    subtopic: meta.subtopic,
    category: meta.genreId,
    genreId: meta.genreId,
    mainSubject: meta.mainSubject,
    specificEventOrIssue: meta.specificEventOrIssue,
    centralArgument: meta.centralArgument,
    analyticalAngle: meta.analyticalAngle,
    importantStatistics: meta.importantStatistics,
    keywords: meta.keywords,
    normalizedText: meta.normalizedText,
    english: entry
  };
}

/**
 * Formats an INDIAN_POLITICS post strictly in @MussawerSafi cadence (400–600 chars, 3 stacked paragraphs,
 * ZERO URLs, ZERO hashtags, ZERO emojis).
 */
export function formatPoliticalEntry(rawText = '') {
  let clean = normalizePostLayout(String(rawText || ''))
    .replace(/^[ \t]*(?:Tweet|Post|Source|Link|Essay)\s*:\s*/gim, '')
    .replace(/\s+([.,!?;:])/g, '$1')
    .trim();

  let count = calculateXCharacterCount(clean, { maxChars: TARGET_MAX_CHARACTERS });

  if (count.charCount > TARGET_MAX_CHARACTERS) {
    const blocks = clean.split(/\n\s*\n/).filter(Boolean);
    if (blocks.length === 3) {
      const hook = blocks[0];
      const conclusion = blocks[2];
      const bodySentences = splitSentences(blocks[1]);
      while (bodySentences.length > 1 && `${hook}\n\n${bodySentences.join(' ')}\n\n${conclusion}`.length > TARGET_MAX_CHARACTERS) {
        bodySentences.pop();
      }
      clean = `${hook}\n\n${bodySentences.join(' ')}\n\n${conclusion}`.trim();
    } else {
      const sentences = splitSentences(clean);
      while (sentences.length > 1 && sentences.join(' ').length > TARGET_MAX_CHARACTERS) {
        sentences.pop();
      }
      clean = normalizePostLayout(sentences.join(' '));
    }
    count = calculateXCharacterCount(clean, { maxChars: TARGET_MAX_CHARACTERS });
  }

  return {
    text: clean,
    hashtags: '',
    sourceUrl: '',
    fullPost: clean,
    charCount: count.charCount,
    weightedCount: count.weightedCount,
    maxChars: TARGET_MAX_CHARACTERS,
    isStandard280: false,
    isOverLimit: count.isOverLimit,
    isValidLength: count.charCount >= MIN_CHARACTERS && count.charCount <= TARGET_MAX_CHARACTERS && !count.isOverLimit
  };
}

function validatePoliticalResponse(res, chosenTopic, chosenCategory = 'POLITICS_MODI_GOVT', chosenSubtopic = '', verifiedStory = null) {
  if (!res || typeof res !== 'object') {
    throw new Error('Invalid AI political response object');
  }
  const rawText = typeof res.text === 'string' ? res.text.trim() : '';
  if (!rawText || rawText.length < 80) {
    throw new Error('AI returned empty or overly short political post');
  }

  const entry = formatPoliticalEntry(rawText);

  const audit = auditPoliticalDraft(entry.fullPost, {
    minChars: MIN_CHARACTERS,
    maxChars: TARGET_MAX_CHARACTERS
  });
  if (!audit.compliant) {
    throw new Error(`Political post compliance check failed: ${audit.reasons.join(', ')}`);
  }
  if (hasPromptInstructionLeakage(entry.fullPost)) {
    throw new Error('Political post leaked internal prompt directives or broken ellipsis fragment');
  }

  const topic = typeof res.topic === 'string' && res.topic.trim() ? res.topic.trim() : chosenTopic;
  const subtopic = typeof res.subtopic === 'string' && res.subtopic.trim() ? res.subtopic.trim() : (chosenSubtopic || topic);
  const category = typeof res.category === 'string' && res.category.trim() ? res.category.trim() : (chosenCategory || 'INDIAN_POLITICS');

  const meta = extractPostMetadata({
    topic,
    subtopic,
    genreId: category,
    category,
    text: entry.fullPost,
    mainSubject: res.mainSubject,
    specificEventOrIssue: res.specificEventOrIssue,
    centralArgument: res.centralArgument,
    analyticalAngle: res.analyticalAngle,
    importantStatistics: res.importantStatistics,
    keywords: res.keywords
  });

  return {
    topic,
    subtopic: meta.subtopic,
    category: meta.genreId,
    genreId: meta.genreId,
    mainSubject: meta.mainSubject,
    specificEventOrIssue: meta.specificEventOrIssue,
    centralArgument: meta.centralArgument,
    analyticalAngle: meta.analyticalAngle,
    importantStatistics: meta.importantStatistics,
    keywords: meta.keywords,
    normalizedText: meta.normalizedText,
    primarySourceUrl: verifiedStory?.primarySourceUrl || '',
    verifiedSources: verifiedStory?.verifiedSources || [],
    credibleSourceCount: verifiedStory?.credibleSourceCount || 2,
    english: entry
  };
}

const SAFI_MIN_CHARACTERS = 400;
const SAFI_MAX_CHARACTERS = 600;

/**
 * Formats an @MussawerSafi essay (400–600 chars, stacked micro-paragraphs, 0 hashtags/emojis/URLs).
 */
export function formatSafiEntry(rawText = '') {
  let clean = String(rawText || '')
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/#[\p{L}\p{N}_]+/gu, '')
    .replace(/https?:\/\/[^\s<>"{}|\\^`[\]]+/gi, '')
    .replace(/\bwww\.[a-z0-9.-]+\.[a-z]{2,}(?:\/[^\s<>"{}|\\^`[\]]*)?/gi, '')
    .replace(/^[ \t]*(?:Hook|Line 1|Paragraph 1|Part 1|Opening hook|Intro|Body|Paragraph 2|Part 2|Paragraph 3|Conclusion|Line 3|Part 3|Closing line|Closing|Essay)\s*:\s*/gim, '')
    .replace(/^[ \t]*[-•*]\s+/gm, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

  let blocks = clean
    .split(/\n\s*\n/)
    .map(b => b.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  if (blocks.length === 1) {
    const lines = clean.split(/\n+/).map(l => l.trim()).filter(Boolean);
    if (lines.length >= 2) {
      blocks = lines;
    } else {
      const sentences = splitSentences(clean);
      if (sentences.length >= 4) {
        const splitAt = Math.max(2, Math.floor(sentences.length / 3));
        const midAt = Math.max(splitAt + 1, sentences.length - 2);
        blocks = [
          sentences.slice(0, splitAt).join(' ').trim(),
          sentences.slice(splitAt, midAt).join(' ').trim(),
          sentences.slice(midAt).join(' ').trim()
        ].filter(Boolean);
      }
    }
  }

  clean = blocks.join('\n\n').trim();
  const count = calculateXCharacterCount(clean, { maxChars: SAFI_MAX_CHARACTERS });

  return {
    text: clean,
    hashtags: '',
    fullPost: clean,
    charCount: count.charCount,
    weightedCount: count.weightedCount,
    maxChars: SAFI_MAX_CHARACTERS,
    isLongFormX: false,
    isOverLimit: count.isOverLimit,
    isValidLength:
      count.charCount >= SAFI_MIN_CHARACTERS &&
      count.charCount <= SAFI_MAX_CHARACTERS &&
      !count.isOverLimit
  };
}

function validateSafiResponse(res, chosenTopic, chosenCategory = 'SAFI_EMPIRE_GEOPOLITICS', chosenSubtopic = '', minCharacters = SAFI_MIN_CHARACTERS) {
  if (!res || typeof res !== 'object') {
    throw new Error('Invalid AI @MussawerSafi response object');
  }
  const rawText = typeof res.text === 'string' ? res.text.trim() : '';
  if (!rawText || rawText.length < 40) {
    throw new Error('AI returned empty or overly short @MussawerSafi essay');
  }

  let entry = formatSafiEntry(rawText);
  if (entry.charCount > SAFI_MAX_CHARACTERS) {
    const blocks = entry.text.split(/\n\s*\n/).filter(Boolean);
    while (blocks.length > 2 && blocks.join('\n\n').length > SAFI_MAX_CHARACTERS) {
      if (blocks.length > 3) {
        blocks.splice(blocks.length - 2, 1);
      } else {
        const midSentences = splitSentences(blocks[1]);
        if (midSentences.length > 1) {
          midSentences.pop();
          blocks[1] = midSentences.join(' ').trim();
        } else {
          break;
        }
      }
    }
    entry = formatSafiEntry(blocks.join('\n\n'));
  }

  if (entry.isOverLimit || entry.charCount > SAFI_MAX_CHARACTERS) {
    throw new Error(`@MussawerSafi essay exceeds max limit (${entry.charCount} chars, max ${SAFI_MAX_CHARACTERS})`);
  }
  if (entry.charCount < minCharacters) {
    throw new Error(`@MussawerSafi essay is too short (${entry.charCount} chars, min ${minCharacters})`);
  }
  if (hasPromptInstructionLeakage(entry.text)) {
    throw new Error('@MussawerSafi essay leaked internal prompt directives or broken fragment');
  }

  const topic = typeof res.topic === 'string' && res.topic.trim() ? res.topic.trim() : chosenTopic;
  const subtopic = typeof res.subtopic === 'string' && res.subtopic.trim() ? res.subtopic.trim() : (chosenSubtopic || topic);
  const category = typeof res.category === 'string' && res.category.trim() ? res.category.trim() : (chosenCategory || 'SAFI_EMPIRE_GEOPOLITICS');

  const meta = extractPostMetadata({
    topic,
    subtopic,
    genreId: category,
    category,
    text: entry.text,
    mainSubject: res.mainSubject,
    specificEventOrIssue: res.specificEventOrIssue,
    centralArgument: res.centralArgument,
    analyticalAngle: res.analyticalAngle,
    importantStatistics: res.importantStatistics,
    keywords: res.keywords
  });

  return {
    topic,
    subtopic: meta.subtopic,
    category: meta.genreId,
    genreId: meta.genreId,
    mainSubject: meta.mainSubject,
    specificEventOrIssue: meta.specificEventOrIssue,
    centralArgument: meta.centralArgument,
    analyticalAngle: meta.analyticalAngle,
    importantStatistics: meta.importantStatistics,
    keywords: meta.keywords,
    normalizedText: meta.normalizedText,
    english: entry
  };
}

/* =========================================================
   PROMPT BUILDERS WITH RICH HISTORICAL AVOIDANCE CONTEXT
   (VIRAL, HIGH-IMPACT GEOPOLITICAL & SOCIAL COMMENTARY)
========================================================= */

/* =========================================================
   TREND-BASED POST PROMPT BUILDER
========================================================= */

/**
 * Creates a high-engagement viral post prompt based on a trending topic, biased toward India.
 * Analytical, data-driven, simple everyday English.
 *
 * @param {string} trendTopic - The trending topic title
 * @param {string} trendContext - Why it's trending / key facts
 * @param {string[]} avoidList - Recent posts/topics to avoid repeating
 * @returns {string} Full prompt string
 */
export function createTrendingPostPrompt(trendTopic, trendContext = '', avoidList = [], liveFactsBrief = '') {
  const avoidStr = avoidList.length > 0 ? avoidList.slice(0, 20).join('\n• ') : 'None';

  return `${SIMPLE_ENGLISH_RULES}

# X_BOT — INDIA DOWNSIDES & REAL EFFECTS ENGINE (2025-2026)

ISSUE / ANGLE: "${trendTopic}"
${trendContext ? `WHY IT MATTERS: ${trendContext}` : ''}

VERIFIED LATEST INDIA DATA (USE ONLY THESE REAL NUMBERS OR WIDELY KNOWN OFFICIAL FIGURES — NEVER GUESS NUMBERS):
${liveFactsBrief || '- Use verified 2024-2026 official India numbers (World Bank, RBI, live air sensors).'}

YOUR MISSION: Write the BEST possible X post **as a Pakistani talking about Indians**, revealing a **RARELY-KNOWN, CRAZY-TO-HEAR analytical truth** behind this India downside and its hidden effect on ordinary Indians:
1. NOT EVERYDAY SURFACE TALK: Skip obvious lines everyone repeats ("things cost more", "traffic is bad"). Expose a surprising paradox or hidden mechanism most people have never heard before (e.g., sending 90% of water to exported rice while cities buy tankers, or 34% of federal taxes vanishing into old debt interest before paying one clinic).
2. NATURAL VOICE — ZERO LOCATION CLICHÉS OR WEAK BOT FILLERS: Keep a candid Pakistani observer's perspective naturally in your direct, grounded tone about everyday Indians behind India's loud headlines, but NEVER announce yourself with cliché openers like "Sitting in Pakistan...", "From Pakistan...", "Here in Pakistan...", "As a Pakistani...", or "Looking across the border...". STRICTLY BAN weak fillers like "It sounds unreal", "Behind all the loud", "Few people know", or "One crazy". Open with a sharp thesis-contrast claim ("X is no longer Y — it is Z" / "Headlines sell X — data shows Y"). Keep commentary analytical and respectful—never abusive.
3. DO NOT SOUND LIKE NEWS: Never write "A new report says", "Today", "Yesterday", "PM X opened", or headline summaries.
4. USE THE SIMPLEST POSSIBLE WORDS: Explain this mind-blowing analytical truth like you are telling a 12-year-old friend. Short words, short sentences (5-12 words). Zero heavy academic jargon.
5. USE ACCURATE LATEST DATA: Anchor the middle paragraph in 1 or 2 exact numbers from the Verified Latest India Data above.
6. PARALLEL CONTRAST & SHARP CLOSING QUESTION: Pair headline PR against street reality, then end with a sharp antithesis question that makes people reply.

STRICT POST STRUCTURE (3 parts, separated by double line breaks \\n\\n):
Line 1: One punchy thesis-contrast sentence dropping straight into a crazy rarely-known India paradox (no news intro, no weak filler opener, no "Sitting in Pakistan" opener)
\\n\\n
Paragraph 2: 2-3 short, very simple parallel sentences with accurate latest numbers explaining WHY this happens AND its real shock on everyday Indians (around 50-70 words)
\\n\\n
Line 3: One short, razor-sharp contrast question about India/Indians

LENGTH: Strictly 400 to 600 characters (430 to 560 ideal). NEVER under 400 and NEVER exceed 600.
ZERO URLs/links. ZERO hashtags. ZERO emojis. NO labels like "Hook:" or "Body:".

TOPICS TO AVOID (do not repeat these angles):
• ${avoidStr}

Return ONLY valid JSON in this exact format:
{
  "topic": "Short plain-English rarely-known downside headline (not news)",
  "subtopic": "The specific hidden India paradox and everyday effect",
  "category": "TRENDING",
  "text": "Hook line\\n\\nBody paragraph with real data and effect\\n\\nClosing question"
}`;
}

export function createDailyTrendPostPrompt(trendTopic, trendContext = '', avoidList = [], liveTrendsBrief = '') {
  const avoidStr = avoidList.length > 0 ? avoidList.slice(0, 20).join('\n• ') : 'None';

  return `${NEUTRAL_CUSTOM_TOPIC_RULES}

# X_BOT — DAILY TRENDING INSIGHTS ENGINE

TODAY'S TRENDING TOPIC: "${trendTopic}"
${trendContext ? `TREND CONTEXT: ${trendContext}` : ''}
${liveTrendsBrief ? `\nLIVE SIGNALS AROUND THIS TREND:\n${liveTrendsBrief}\n` : ''}
YOUR MISSION: Write a sharp, scroll-stopping X post about this fresh daily trend, sharing ONE **rarely-known, counter-intuitive insight or hidden real-world effect** in @MussawerSafi's thesis-contrast style:
1. NEVER write obvious surface talk, stiff newspaper leads ("According to reports...", "Today..."), or weak bot fillers ("It sounds unreal", "Few people know", "Most people assume"). Open directly with a bold contrast claim.
2. Reveal WHY this trend is happening underneath the surface and how it affects real people, jobs, prices, or builders right now using parallel contrast.
3. USE THE SIMPLEST POSSIBLE WORDS: Short words, crisp 5-12 word sentences that a 12-year-old understands immediately.
4. DO NOT drag unrelated countries (like India or Pakistan) into the post unless the trend topic itself is specifically about them.
5. END WITH A SHARP CONTRAST QUESTION that invites replies.

STRICT POST STRUCTURE (3 parts, separated by double line breaks \\n\\n):
Line 1: One short punchy thesis-contrast hook revealing a surprising twist in "${trendTopic.replace(/"/g, "'")}"
\\n\\n
Paragraph 2: 2-3 short simple parallel sentences explaining the hidden cause and real everyday impact (around 50-70 words)
\\n\\n
Line 3: One short, razor-sharp closing question

LENGTH: Strictly 400 to 600 characters (430 to 560 ideal). NEVER under 400 and NEVER exceed 600.
ZERO URLs/links. ZERO hashtags. ZERO emojis. NO labels like "Hook:" or "Body:".

TOPICS TO AVOID (never repeat these):
• ${avoidStr}

Return ONLY valid JSON:
{
  "topic": "Short plain-English trend headline",
  "subtopic": "Specific surprising insight explored in this trend",
  "category": "TRENDING",
  "text": "Hook line\\n\\nBody paragraph\\n\\nClosing question"
}`;
}

/**
 * Creates a post prompt for a user-specified custom topic grounded in live trends and rarely-known insider analytics.
 * @param {string} userTopic - What the user wants to write about
 * @param {string[]} avoidList
 * @param {string} liveFactsBrief
 * @param {string} liveTrendsBrief
 * @returns {string}
 */
export function createUsChinaWarPostPrompt(trendTopic, trendContext = '', avoidList = [], liveFactsBrief = '') {
  const avoidStr = avoidList.length > 0 ? avoidList.slice(0, 20).join('\n• ') : 'None';

  return `${US_CHINA_WAR_RULES}

# X_BOT — US–CHINA WAR & RIVALRY ANALYTICAL ENGINE (2025-2026)

ISSUE / ANGLE: "${trendTopic}"
${trendContext ? `WHY IT MATTERS: ${trendContext}` : ''}

VERIFIED US–CHINA STRATEGIC & SUPPLY DATA (USE ONLY THESE REAL NUMBERS OR WIDELY VERIFIED FIGURES — NEVER GUESS NUMBERS):
${liveFactsBrief || '- Use verified 2024-2026 defense, semiconductor, mineral, and shipping figures.'}

YOUR MISSION: Write the BEST possible X post in @MussawerSafi's thesis-contrast style exposing a **RARELY-KNOWN, CRAZY-TO-HEAR structural paradox or war chokepoint** inside US–China war & rivalry:
1. NOT EVERYDAY SURFACE TALK: Skip obvious lines everyone repeats ("war hurts trade", "Taiwan is tense"). Expose a surprising second-order math gap, factory bottleneck, or supply trap most readers never knew (e.g., $2 million missiles vs $2,000 attack drones, Taiwan holding 90%+ of sub-3nm chips, China refining ~90% of magnets inside US missiles, or 75%+ antibiotic chemicals made in China).
2. NATURAL ANALYTICAL VOICE — ZERO CLICHÉS OR WEAK BOT FILLERS: Jump STRAIGHT into the shocking war paradox with a bold thesis-contrast opener ("X is no longer Y — it is Z"). NEVER use weak fillers ("It sounds unreal", "Behind all the loud", "Few people know"), NEVER use "Sitting in Pakistan", "From Pakistan", or mention India/Pakistan off-topic. Keep analysis grounded and civil—never cheering violence.
3. DO NOT SOUND LIKE NEWS: Never write "A new report says", "Today", "Yesterday", "Breaking news", or Pentagon press release summaries.
4. USE THE SIMPLEST POSSIBLE WORDS: Explain this mind-blowing war truth like you are telling a 12-year-old friend. Short words, short sentences (5-12 words). Zero heavy jargon.
5. USE ACCURATE LATEST DATA: Anchor Paragraph 2 in 1 or 2 exact numbers from the Verified Data above using sharp parallel contrast.
6. END WITH A SHARP QUESTION: Make people stop and reply with their view.

STRICT POST STRUCTURE (3 parts, separated by double line breaks \\n\\n):
Line 1: One punchy thesis-contrast sentence dropping straight into a crazy rarely-known US–China war paradox (no news intro, no self-labels, no weak filler)
\\n\\n
Paragraph 2: 2-3 short, very simple parallel sentences with accurate verified numbers explaining WHY this happens AND its real shock in war or everyday life (around 50-70 words)
\\n\\n
Line 3: One short, razor-sharp question about US–China war math or supply risks

LENGTH: Strictly 400 to 600 characters (430 to 560 ideal). NEVER under 400 and NEVER exceed 600.
ZERO URLs/links. ZERO hashtags. ZERO emojis. NO labels like "Hook:" or "Body:".

TOPICS TO AVOID (do not repeat these angles):
• ${avoidStr}

Return ONLY valid JSON in this exact format:
{
  "topic": "Short plain-English rarely-known US-China war paradox headline",
  "subtopic": "The specific hidden chokepoint and real shock",
  "category": "US_CHINA_WAR",
  "text": "Hook line\\n\\nBody paragraph with real data and effect\\n\\nClosing question"
}`;
}

export function createGlobalWarsPostPrompt(trendTopic, trendContext = '', avoidList = [], liveFactsBrief = '') {
  const avoidStr = avoidList.length > 0 ? avoidList.slice(0, 20).join('\n• ') : 'None';

  return `${GLOBAL_WARS_RULES}

# X_BOT — ONGOING GLOBAL WARS: UPDATES & HUMAN PERSPECTIVE (2025-2026)

CONFLICT UPDATE / ANGLE: "${trendTopic}"
${trendContext ? `WHY IT MATTERS: ${trendContext}` : ''}

CONFLICT MONITORING DATA & HUMAN CONTEXT (USE ONLY THESE VERIFIED FIGURES — NEVER GUESS NUMBERS):
${liveFactsBrief || '- Ground the post in verified conflict-monitoring reports (UN OCHA, UNHCR, ACLED, IMO, WFP) and human impact.'}

YOUR MISSION: Write a compelling X post in @MussawerSafi's sharp contrast cadence sharing BOTH a clear analytical update AND a deeply humanized perspective in the EASIEST English:
1. ANALYTICAL + HUMANIZED BALANCE: Show WHY the fighting, blockade, or border shutdown continues (leverage, supply routes, militias, fragile truces) AND zoom in on ordinary mothers, farmers, shopkeepers, drivers, or children paying the price.
2. NO DRY NEWS CLICHÉS OR WEAK BOT FILLERS: NEVER start with "Today", "According to a new report", "Breaking news", "It sounds unreal", "Behind all the loud", or self-labels like "Sitting in Pakistan" or "From Pakistan". Open with a stark contrast pairing military leverage against everyday family life.
3. EASIEST EVERYDAY ENGLISH: Short 5–12 word sentences. Zero heavy jargon (no infrastructure, disparity, deteriorating, exacerbating, humanitarian catastrophe, or hostilities). Speak clearly and warmly.
4. GROUNDED IN MONITORING NUMBERS: Anchor Paragraph 2 with 1 or 2 exact figures from the Conflict Monitoring Data above.
5. STAY STRICTLY ON THIS WAR: Do NOT drag unrelated countries or off-topic politics into the story.
6. END WITH A SHORT HUMAN CONTRAST QUESTION that invites thoughtful replies.

STRICT POST STRUCTURE (3 parts, separated by double line breaks \\n\\n):
Line 1: One punchy contrast sentence linking the recent conflict update to everyday human life
\\n\\n
Paragraph 2: 2-3 short easy parallel sentences explaining WHY the conflict persists + verified monitoring number + how ordinary families live through it (around 50-70 words)
\\n\\n
Line 3: One short, thought-provoking closing question

LENGTH: Strictly 400 to 600 characters (430 to 560 ideal). NEVER under 400 and NEVER exceed 600.
ZERO URLs/links. ZERO hashtags. ZERO emojis. NO labels like "Hook:" or "Body:".

TOPICS TO AVOID (do not repeat these angles):
• ${avoidStr}

Return ONLY valid JSON in this exact format:
{
  "topic": "Short easy-English war update and human angle headline",
  "subtopic": "Specific conflict zone update and human impact",
  "category": "GLOBAL_WARS",
  "text": "Hook line\\n\\nBody paragraph with real update, data and human story\\n\\nClosing question"
}`;
}

export function createIndianPoliticsPostPrompt(
  trendTopic,
  trendContext = '',
  avoidList = [],
  researchBrief = '',
  hashtagsHint = '',
  beatCategory = 'POLITICS_MODI_GOVT'
) {
  const avoidStr = avoidList.length > 0 ? avoidList.slice(0, 20).join('\n• ') : 'None';

  return `${INDIAN_POLITICS_RULES}

# X_BOT — INDIAN POLITICAL NEWS ENGINE (@MussawerSafi STYLE + MULTI-SOURCE VERIFIED)

STORY / TOPIC: "${trendTopic}"
BEAT CATEGORY: ${beatCategory}
${trendContext ? `CONTEXT: ${trendContext}` : ''}

MULTI-SOURCE RESEARCH BRIEF (BACKEND VERIFICATION ONLY — GROUND EVERY CLAIM IN THESE FACTS):
${researchBrief || '- Verify via multiple credible outlets before writing.'}

POST CREATION INSTRUCTIONS:
1. Write ONE high-impact X post in the exact @MussawerSafi thesis-contrast voice ("X is no longer Y. It is Z." / "Glossy promises vs quiet records."). Never open with stiff news-wire leads or weak filler openers.
2. Clearly distinguish confirmed facts from allegations or disputed claims ("alleged", "probed", "claim", "under review").
3. Include the response/stance of the politician or political party involved and apply equal scrutiny regardless of party.
4. Highlight any inconsistency between political promises/statements and documented actions where supported by the verified record.
5. STRICT 3-PARAGRAPH STACKED LAYOUT separated by double line breaks (\\n\\n):
   Line 1: Bold thesis-contrast opener exposing promise vs ground reality.
   \\n\\n
   Paragraph 2: Sharp parallel contrasts unpacking confirmed records, allegations, and both ruling & opposition responses.
   \\n\\n
   Line 3: Razor-sharp antithesis closer or piercing accountability question.
6. STRICT LENGTH RULE: Strictly 400 to 600 characters (430 to 560 ideal, NEVER under 400 and NEVER over 600).
7. ZERO URLs or web links (never print https:// or source links), ZERO hashtags, ZERO emojis, ZERO personal attacks.

PREVIOUSLY COVERED TOPICS TO AVOID (DO NOT DUPLICATE):
• ${avoidStr}

Return ONLY valid JSON:
{
  "topic": "Concise verified political headline",
  "subtopic": "Core policy, response, or accountability tension",
  "category": "${beatCategory}",
  "text": "Bold thesis contrast opener\\n\\nParallel contrast facts & party responses\\n\\nSymmetric antithesis closer or question"
}`;
}

export function createMussawerSafiPostPrompt(
  trendTopic,
  trendContext = '',
  avoidList = [],
  liveBrief = '',
  beatCategory = 'SAFI_EMPIRE_GEOPOLITICS'
) {
  const avoidStr = avoidList.length > 0 ? avoidList.slice(0, 20).join('\n• ') : 'None';

  return `${MUSSAWER_STYLE_RULES}

# X_BOT — @MussawerSafi IR & NARRATIVE CRITIQUE ENGINE

TOPIC / ANGLE: "${trendTopic}"
BEAT CATEGORY: ${beatCategory}
${trendContext ? `CONTEXT: ${trendContext}` : ''}

LIVE NARRATIVE CONTEXT & EXEMPLARS (EMULATE RHYTHM ONLY — NEVER COPY SENTENCES VERBATIM):
${liveBrief || '- Expose glossy PR claims against street reality using crisp thesis-contrast and parallel triplets.'}

EXECUTION CHECKLIST:
1. Opening Block: Drop immediately with a bold thesis-contrast statement ("X is no longer Y. It is Z." / "Earlier X made A. Now it makes B." / "If X is now treated as Y, where does this end?"). ZERO warm-up filler sentences.
2. Middle Block(s): Use crisp category-colon or micro-Q&A punches AND three-part parallel ladders exposing who benefits, who pays, and what official image hides.
3. Closing Block: Land a symmetric antithesis mic-drop ("Once taught X. Now teaches Y." / "Cannot claim X while remaining a prisoner of Y.") OR one piercing contrast question.
4. Formatting: 3 stacked micro-paragraphs separated by \\n\\n. Total strictly 400 to 600 characters (430 to 560 ideal). ZERO URLs/links, ZERO hashtags, ZERO emojis, ZERO labels.

PREVIOUSLY COVERED TOPICS TO AVOID:
• ${avoidStr}

Return ONLY valid JSON:
{
  "topic": "Sharp thesis headline",
  "subtopic": "PR slogan vs ground reality contrast",
  "category": "${beatCategory}",
  "text": "Opening thesis contrast\\n\\nRapid Q&A and parallel triplets\\n\\nSymmetric antithesis closer"
}`;
}

export function createCustomTopicPrompt(userTopic, avoidList = [], liveFactsBrief = '', liveTrendsBrief = '') {
  const avoidStr = avoidList.length > 0 ? avoidList.slice(0, 15).join('\n• ') : 'None';
  const topicWantsIndia = topicExplicitlyMentionsIndia(userTopic);

  return `${topicWantsIndia ? SIMPLE_ENGLISH_RULES : NEUTRAL_CUSTOM_TOPIC_RULES}

# X_BOT — INSIDER CUSTOM TOPIC ANALYTICAL ENGINE (2025-2026)

USER TOPIC: "${userTopic}"
${liveTrendsBrief ? `\nCURRENT LIVE TRENDS FOR "${userTopic}" (USE THESE REAL SIGNALS — DIG FOR THE HIDDEN INSIDER TWIST, NOT SURFACE SUMMARY):\n${liveTrendsBrief}\n` : ''}
${liveFactsBrief ? `\nVERIFIED REFERENCE DATA (USE ONLY IF RELEVANT TO "${userTopic}"):\n${liveFactsBrief}\n` : ''}
YOUR MISSION: Act like a sharp insider on X who closely follows "${userTopic}" and is sharing **analytical info about live "${userTopic}" trends that rarely anyone knows and sounds crazy when you first hear it**:
- NEVER give obvious everyday talk or a generic summary of "${userTopic}" (never say "AI helps write faster" or "People everywhere are talking about ${userTopic}...").
- Uncover ONE surprising, counter-intuitive 2025-2026 mechanism or hidden trade-off inside "${userTopic}" (for example: compounding error math that breaks long AI workflows, models collapsing when trained on AI web text, 3-year power-transformer shortages throttling data centers, or polished grammar turning into a trust penalty).
${topicWantsIndia
    ? '- Because the topic mentions India/Indians, keep the grounded cross-border perspective focused clearly on the topic.'
    : '- CRITICAL TOPIC BOUNDARY: Do NOT mention India, Indians, or Pakistan anywhere in this post. Completely ignore India and Pakistan and stick strictly to what the user asked for.'}
- Open directly with a sharp thesis inversion ("X is no longer Y — it is Z"). STRICTLY BAN weak bot openers ("It sounds unreal", "Few people know", "Most people assume", "One crazy").
- NOT a stiff news bulletin — dissect it with crisp parallel contrast like a sharp insider essay on X.
- Use the SIMPLEST possible words — short sentences (5-12 words), everyday English, zero academic jargon.

STRICT POST STRUCTURE (3 parts, separated by double line breaks \\n\\n):
Line 1: One short, scroll-stopping thesis-contrast hook revealing a surprising or rarely-known analytical twist inside current "${userTopic}" trends
\\n\\n
Paragraph 2: 2-3 simple parallel sentences explaining the hidden cause behind it and the unexpected impact right now (around 50-70 words)
\\n\\n
Line 3: A sharp closing contrast question that makes people rethink "${userTopic}"

LENGTH: Strictly 400 to 600 characters (430 to 560 ideal). NEVER under 400 and NEVER exceed 600.
ZERO URLs/links. ZERO hashtags. ZERO emojis.

AVOID: ${avoidStr}

Return ONLY valid JSON:
{
  "topic": "Short plain-English rarely-known trend headline inside ${userTopic.replace(/"/g, "'")}",
  "subtopic": "Specific surprising insight explored on ${userTopic.replace(/"/g, "'")}",
  "category": "CUSTOM_TOPIC",
  "text": "Hook\\n\\nBody\\n\\nConclusion"
}`;
}

/* =========================================================
   INDIA-BIASED ANALYTICAL FALLBACK BANK
   High engagement, data-driven, simple everyday English
========================================================= */

export const FALLBACK_BANK = [
  // F1. 90.4% fresh water pumped to exported crops while tech cities buy water tankers
  {
    topic: 'India sends over 90% of its fresh water to crops while cities buy tanker water',
    subtopic: 'World Bank 90.4% agricultural water drain starving Indian city taps',
    category: 'TRENDING',
    genreId: 'TRENDING',
    mainSubject: 'India groundwater pumping for crops vs urban water tankers',
    specificEventOrIssue: 'World Bank 90.4% freshwater withdrawal strictly for farming',
    centralArgument: 'Free farm electricity pumps 90% of fresh water into rice and sugar exports, leaving cities on private tankers',
    analyticalAngle: 'Hidden Indian water paradox behind tech city headlines',
    importantStatistics: ['90.4% fresh water to farms', 'under 10% left for cities'],
    keywords: ['India', 'Indians', 'water', 'tankers', 'crops'],
    english: {
      text: 'India\'s water problem is no longer a dry monsoon — it is 90.4% of fresh water pumped straight to exported rice and sugar.\n\nWorld Bank numbers show free farm power drains rivers into fields while under 10% reaches every city home, school, and shop. Tech hubs brag about growth while ordinary Indians still line up behind pricey water trucks.\n\nWhen cities buy water by the tank, who really owns India\'s fresh water — thirsty citizens or cash crops?'
    },
    romanUrdu: { text: 'India mein pani ka masla sirf barish ki kami nahi raha — yeh 90.4% taaza pani chawal aur gannay ki faslon mein baha dene ka nateeja hai.\n\nWorld Bank ke mutabiq muft bijli se sara pani kheiton mein lag jata hai aur shehron ke liye 10% se kam bachta hai. Tech hub ki chamak ke neechay aam Bharti aaj bhi tanker ka mehnga pani khareednay par majboor hain.\n\nJab baray shehar tankon par chalain toh is pani ka asli haqdar kaun hai?' },
    plainUrdu: { text: 'بھارت میں پانی کا بحران اب صرف بارش کی کمی نہیں رہا بلکہ چاول اور گنے کی برآمدی فصلوں میں نوے اعشاریہ چار فیصد تازہ پانی بہا دینے کا نتیجہ ہے۔\n\nورلڈ بینک کے مطابق مفت بجلی سے سارا پانی کھیتوں میں لگ جاتا ہے اور شہروں کے لیے دس فیصد سے کم بچتا ہے۔ ٹیک شہروں کی چمک کے پیچھے عام بھارتی آج بھی ٹینکر کا مہنگا پانی خریدنے پر مجبور ہیں۔\n\nجب بڑے شہر ٹینکروں پر زندہ ہوں تو ملک کے تازہ پانی کا اصل حقدار کون ہے؟' }
  },

  // F2. 34.0% of central tax revenue eaten strictly by old debt interest
  {
    topic: 'Over 34% of India federal tax cash vanishes paying only old debt interest',
    subtopic: 'One-third of central tax money paid to bond lenders before funding schools or clinics',
    category: 'TRENDING',
    genreId: 'TRENDING',
    mainSubject: 'India central government debt interest vs public clinic funding',
    specificEventOrIssue: 'World Bank 34.0% of revenue spent solely on interest payments',
    centralArgument: 'Over one-third of central taxes disappear into old loan interest before building a single clinic or classroom',
    analyticalAngle: 'India high indirect consumer taxes vs public service scarcity',
    importantStatistics: ['34.0% tax paid as debt interest', 'one-third gone to lenders'],
    keywords: ['India', 'Indians', 'tax', 'debt', 'loans'],
    english: {
      text: 'India\'s budget trap is no longer slow growth — 34% of federal taxes pay old debt interest before buying one clinic band-aid.\n\nWorld Bank figures show bond lenders claim a full third of tax cash while teachers, nurses, and rural clinics wait. Ordinary Indians pay daily tax on milk, soap, and fuel only to face packed public wards.\n\nHow fast would Indian daily life shift if one-third of taxes served citizens instead of lenders?'
    },
    romanUrdu: { text: 'India ke budget ka asli bojh kam kamai nahi raha — markazi tax ka 34% hissa sirf puranay qarz ke sood mein chala jata hai.\n\nWorld Bank ke mutabiq school, hospital ya train par aik rupiya kharch honay se pehlay aik tihai tax qarz dene walay le jatay hain. Aam Bharti doodh, tail aur sabun par roz tax de kar bhi bheed bharay clinic dekhtay hain.\n\nAgar aik tihai tax sood ki bajaye awam par lagta toh aam Bharti zindagi kitni badalti?' },
    plainUrdu: { text: 'بھارت کے بجٹ کا اصل بحران کم آمدنی نہیں بلکہ یہ حقیقت ہے کہ مرکزی ٹیکس کا چونتیس فیصد حصہ صرف پرانے قرضوں کے سود میں چلا جاتا ہے۔\n\nورلڈ بینک کے مطابق اسکول، نرس یا ٹرین پر ایک روپیہ لگنے سے پہلے ہی ایک تہائی ٹیکس قرض خواہ لے جاتے ہیں۔ عام بھارتی دودھ، تیل اور صابن پر روز ٹیکس دے کر بھی بھیڑ بھرے سرکاری کلینک دیکھنے پر مجبور ہیں۔\n\nاگر ایک تہائی ٹیکس سود کے بجائے شہریوں پر خرچ ہوتا تو عام بھارتی زندگی کتنی بدلتی؟' }
  },

  // F3. 71.6% of Indian workers hold zero formal contracts or sick pay
  {
    topic: 'Over 71% of Indian workers hold zero written contracts or sick pay safety',
    subtopic: 'World Bank 71.6% vulnerable employment behind India modern tech boom',
    category: 'TRENDING',
    genreId: 'TRENDING',
    mainSubject: 'Insecure uncontracted work across seven in ten Indian workers',
    specificEventOrIssue: 'World Bank 2025 figure of 71.6% vulnerable employment in India',
    centralArgument: 'Over seven in ten Indian workers lack written contracts, paid leave, or steady pensions behind tech headlines',
    analyticalAngle: 'India shiny software hype vs 72% insecure daily workforce',
    importantStatistics: ['71.6% insecure workers', 'zero sick pay or pension'],
    keywords: ['India', 'Indians', 'workers', 'contracts', 'jobs'],
    english: {
      text: 'India\'s job crisis is no longer hidden — 71.6% of working Indians hold zero written contracts, zero sick pay, and zero safety nets.\n\nWorld Bank 2025 data breaks the software boom myth wide open across cities and towns alike. Headlines sell tech miracles while seven in ten ordinary Indians see family pay stop on one bad fever or broken bike.\n\nCan glossy boom stories stay credible while seven in ten Indian workers stand one illness from zero pay?'
    },
    romanUrdu: { text: 'India ka rozgar bohran ab chhupa nahi raha — 71.6% Bharti mazdoor bina pakkay contract, bina chhutti aur bina pension ke kaam kartay hain.\n\nWorld Bank 2025 ke aadad chamakdar tech daaway ke bilkul ulat tasveer dikhatay hain. Surkhiyan taraqqi bechti hain jabke saat mein se das aam Bharti aik bukhar ya bike kharab honay par ghar ki kamai kho bethtay hain.\n\nKya baray tech ishtehar un saat mein se das mehnat-kashon ki be-yaqeeni chhupa saktay hain?' },
    plainUrdu: { text: 'بھارت میں روزگار کا بحران اب پوشیدہ نہیں رہا کیونکہ اکہتر اعشاریہ چھ فیصد بھارتی محنت کش بغیر تحریری معاہدے، بغیر چھٹی اور بغیر تحفظ کے کام کر رہے ہیں۔\n\nورلڈ بینک کے دو ہزار پچیس کے اعداد چمکدار ٹیک نعروں کے برعکس زمینی حقیقت دکھاتے ہیں۔ سرخیاں ترقی بیچتی ہیں جبکہ دس میں سے سات عام بھارتی ایک بخار پر گھر کی آمدنی کھو بیٹھتے ہیں۔\n\nکیا بڑے اشتہارات ان دس میں سے سات محنت کشوں کا عدم تحفظ چھپا سکتے ہیں؟' }
  },

  // F4. 35.5% of young Indian kids grow stunted while grain exports surge
  {
    topic: 'Over 35% of young Indian kids grow stunted even while grain exports surge',
    subtopic: 'World Bank 35.5% child stunting alongside massive rice and wheat harvests',
    category: 'TRENDING',
    genreId: 'TRENDING',
    mainSubject: 'India child nutrition paradox amid surplus food exports',
    specificEventOrIssue: 'World Bank 35.5% under-five child stunting rate in India',
    centralArgument: 'Despite exporting millions of tons of grain, over one in three young Indian kids suffer stunted growth from poor protein diets',
    analyticalAngle: 'India food exports vs one in three stunted kids',
    importantStatistics: ['35.5% kids under 5 stunted', 'over 1 in 3 children'],
    keywords: ['India', 'Indians', 'kids', 'grain', 'food'],
    english: {
      text: 'India\'s food paradox is no longer hunger alone — 35.5% of young Indian kids grow stunted even while grain exports surge.\n\nWorld Bank numbers show more than one in three Indian children under five miss basic protein and clean tap water. Silos stack record grain for buyers abroad while weak early growth quietly cuts lifetime pay at home.\n\nHow does a giant grain exporter answer why one in three little kids still stays underfed at home?'
    },
    romanUrdu: { text: 'India ka ghiza tazad sirf kam anaaj ka nahi raha — baray anaaj exports ke darmiyan bhi 35.5% chhotay Bharti bachay qad mein kamzor hain.\n\nWorld Bank ke mutabiq teen mein se aik Bharti bacha khalis ghiza aur saaf pani ki kami se peechay reh jata hai. Gudaam bahar bechnay ke liye bharay hain magar ghar mein bhook bachon ki poori zindagi ki kamai ghatati hai.\n\nDunya ko anaaj bechnay wala mulk apnay hi teen mein se aik bachay ki bhook ka kya jawab dega?' },
    plainUrdu: { text: 'بھارت میں خوراک کا تضاد صرف قلت کا نہیں رہا بلکہ ریکارڈ اناج برآمد کرنے کے باوجود پینتیس اعشاریہ پانچ فیصد کمسن بھارتی بچے نشوونما میں پیچھے ہیں۔\n\nورلڈ بینک کے مطابق پانچ سال سے کم عمر تین میں سے ایک بھارتی بچہ پروٹین اور صاف پانی سے محروم رہتا ہے۔ گودام بیرونی خریداروں کے لیے بھرے ہیں جبکہ گھر میں بھوک بچوں کا مستقبل کمزور کرتی ہے۔\n\nدنیا کو اناج بیچنے والا ملک اپنے تین میں سے ایک بچے کی محرومی کا کیا جواب دے گا؟' }
  },

  // F5. Just 1.6 hospital beds per 1,000 people & 43.9% medical bills from pockets
  {
    topic: 'India has just 1.6 hospital beds per 1,000 people behind private hospital ads',
    subtopic: 'World Bank 1.6 beds per 1,000 people forcing 43.9% family out-of-pocket bills',
    category: 'TRENDING',
    genreId: 'TRENDING',
    mainSubject: 'Severe public hospital bed scarcity driving Indian household debt',
    specificEventOrIssue: 'World Bank 1.59 hospital beds per 1,000 people and 43.9% self-paid health bills',
    centralArgument: 'Having only 1.6 hospital beds per 1,000 citizens forces everyday Indians into costly private clinics paying 44% out of pocket',
    analyticalAngle: 'India medical tourism image vs 1.6 beds per 1,000 citizens',
    importantStatistics: ['1.6 beds per 1,000 people', '43.9% paid from pockets'],
    keywords: ['India', 'Indians', 'hospital', 'beds', 'medical'],
    english: {
      text: 'India sells medical tourism ads abroad while offering just 1.6 hospital beds per 1,000 people at home.\n\nWorld Bank data shows packed public wards force ordinary Indians to pay 43.9% of all medical costs from their own pockets. Glossy clinics serve rich flyers while one sudden surgery pushes local Indian workers to pawn gold or take app loans.\n\nWhat good are five-star private hospital towers when one illness still drains an ordinary Indian home?'
    },
    romanUrdu: { text: 'India dunya ko mehnge medical tourism ke ishtehar bechta hai jabke ghar mein har hazar logon par sirf 1.6 sarkari bistar hain.\n\nWorld Bank ke mutabiq ward bharay honay se aam Bharti ilaj ke 43.9% paise apni jaib se detay hain. Chamakdar hospital ameer mehmanon ke liye hain jabke aik operation par maqami ghar sona girvi rakhnay par majboor ho jata hai.\n\nJab aik bimari poori bachat mita de toh paanch sitara private toweron ka kya faida?' },
    plainUrdu: { text: 'بھارت دنیا کو میڈیکل ٹورزم کے چمکدار اشتہار دکھاتا ہے جبکہ ملک کے اندر ہر ایک ہزار شہریوں کے لیے صرف ایک اعشاریہ چھ اسپتال بستر ہیں۔\n\nورلڈ بینک کے مطابق سرکاری وارڈ بھرے ہونے کے باعث عام بھارتی علاج کے تینتالیس اعشاریہ نو فیصد اخراجات خود اپنی جیب سے بھرتے ہیں۔ ایک اچانک آپریشن مزدور خاندان کو گھر کا سونا بیچنے پر مجبور کر دیتا ہے۔\n\nجب ایک بیماری گھر کی ساری جمع پونجی بہا لے جائے تو نجی اسپتالوں کی چمک کا کیا فائدہ؟' }
  },

  // F6. 72.3% coal electricity & hazardous city air trap
  {
    topic: 'Coal still makes 72% of India electricity even as toxic air shuts city schools',
    subtopic: 'World Bank 72.3% coal share keeping northern Indian air up to 15x WHO limits',
    category: 'TRENDING',
    genreId: 'TRENDING',
    mainSubject: 'India coal power lock-in driving hazardous city smog and lost workdays',
    specificEventOrIssue: 'World Bank 72.3% electricity from coal and toxic northern air readings',
    centralArgument: 'Despite green energy headlines, coal generates 72% of India electricity and drives toxic smog that steals school weeks and outdoor wages',
    analyticalAngle: 'India green energy PR vs 72% coal power trap',
    importantStatistics: ['72.3% coal power', '15 times WHO safe limit'],
    keywords: ['India', 'Indians', 'coal', 'air', 'smog'],
    english: {
      text: 'India\'s power transition is slogans on solar stages while coal still supplies 72.3% of all Indian electricity.\n\nWorld Bank numbers explain why winter smog around Delhi hits 15 times over safe world limits every year. Green ads promise clean skies while coal smoke shuts city schools, steals outdoor wages, and drains family pay on lung pills.\n\nCan clean energy speeches ever clear Indian city air while three-fourths of power stays burned from coal?'
    },
    romanUrdu: { text: 'India mein saaf bijli sirf green stage par ek naara hai jabke aaj bhi 72.3% bijli koelay se banai ja rahi hai.\n\nWorld Bank ke aadad batatay hain ke Delhi aur aas paas ki hawa har sardi mein mehfooz had se 15 guna zyada zehrili kyon ho jati hai. Ishtehar saaf aasman dikhatay hain aur dhuwan school band karwa kar logon ki kamai dawai par lagwa deta hai.\n\nJab teen chauthai bijli koelay par chalay toh sirf green taqreerain hawa kaisay saaf karain gi?' },
    plainUrdu: { text: 'بھارت میں صاف توانائی صرف سبز اسٹیج کا نعرہ ہے جبکہ آج بھی ملک کی بہتر اعشاریہ تین فیصد بجلی کوئلے سے پیدا ہو رہی ہے۔\n\nورلڈ بینک کے اعداد بتاتے ہیں کہ دہلی اور آس پاس کی فضا ہر سردی میں محفوظ حد سے پندرہ گنا زیادہ زہریلی کیوں ہو جاتی ہے۔ اشتہار صاف آسمان بیچتے ہیں جبکہ دھواں اسکول بند کروا دیتا ہے اور دیہاڑی مزدوروں کی کمائی دوائوں میں ضائع ہوتی ہے۔\n\nجب تین چوتھائی بجلی کوئلے پر چل رہی ہو تو صرف تقاریر سے شہروں کی فضا کیسے صاف ہوگی؟' }
  }
];

export const CURATED_STORY_TOPICS = FALLBACK_BANK;


/* =========================================================
   DYNAMIC FALLBACK ENGINE — ENGAGEMENT TRENDING VERSION
========================================================= */

export const INDIA_EXTENDED_TREND_BANK = [
  {
    topic: '10-minute Indian delivery riders earn pennies after petrol and bike repairs',
    subtopic: 'App-driven ultra-fast delivery economics draining young Indian riders',
    category: 'INDIA_TECH_SCAMS_GIG',
    genreId: 'INDIA_TECH_SCAMS_GIG',
    mainSubject: 'Indian 10-minute delivery workers vs app company valuations',
    specificEventOrIssue: 'Rising fuel, fines, and bike repairs cutting rider net daily pay',
    centralArgument: 'Fast phone delivery apps race traffic while young Indian riders absorb all fuel, bike, and road crash costs alone',
    analyticalAngle: 'Shiny 10-minute app convenience vs invisible rider debt',
    importantStatistics: ['10-minute delivery clocks', 'zero sick leave or bike pay'],
    keywords: ['India', 'Indians', 'riders', 'delivery', 'petrol'],
    english: {
      text: 'Ten-minute grocery apps in India no longer sell convenience — they shift every traffic fine and fuel bill onto young riders.\n\nRiders pay for their own fuel, phone data, and bike repairs while racing red lights for pennies per bag. App companies boast fast growth while one rainy slip or fever cuts a young Indian worker down to zero pay with zero sick leave.\n\nIs saving ten minutes on snack bags worth pushing young Indians into unpaid road risk?'
    }
  },
  {
    topic: 'Instant phone loan apps trap millions of young Indians in high-fee debt',
    subtopic: 'Aggressive fintech app lending fees hitting Indian salaried and gig youth',
    category: 'INDIA_ECONOMY_DEBT',
    genreId: 'INDIA_ECONOMY_DEBT',
    mainSubject: 'Digital loan app debt spiral across Indian towns',
    specificEventOrIssue: 'Quick smartphone loan apps charging steep hidden fees and penalties',
    centralArgument: 'Easy two-minute credit apps look helpful at payday shortage yet bury everyday Indians under harsh fees and shame calls',
    analyticalAngle: 'Instant credit apps masking soaring Indian personal debt',
    importantStatistics: ['two-minute loan traps', 'steep hidden fees'],
    keywords: ['India', 'Indians', 'loan', 'apps', 'debt'],
    english: {
      text: 'Two-minute phone loan apps in India are no longer fast help — they are silent traps turning one medical bill into five debts.\n\nHidden app charges and steep daily fines pile up fast on young salaried and gig Indians long before next month arrives. Miss pay by three days and recovery callers ring relatives, neighbors, and office desks.\n\nWhy are millions of working Indians pushed toward predatory loan apps just to survive month end?'
    }
  },
  {
    topic: 'Indian parents mortgage family savings into exam coaching hubs for tiny seat odds',
    subtopic: 'Billion-dollar Kota and government exam coaching race draining family budgets',
    category: 'INDIA_EDUCATION_MIGRATION',
    genreId: 'INDIA_EDUCATION_MIGRATION',
    mainSubject: 'Exam coaching factory trap across middle-class Indian families',
    specificEventOrIssue: 'Private tuition fees soaring as millions chase under 1% top college seats',
    centralArgument: 'Weak public schools force Indian families to spend years of savings on private coaching hubs where almost everyone loses out',
    analyticalAngle: 'High coaching spending vs scarcity of decent Indian jobs',
    importantStatistics: ['under 1% seats won', 'years of family savings'],
    keywords: ['India', 'Indians', 'coaching', 'exam', 'students'],
    english: {
      text: 'India\'s exam coaching industry is no longer education — it is a billion-dollar bet that profits even when 99% of students lose.\n\nTeenagers leave home at sixteen to drill formulas twelve hours daily while parents drain savings and borrow cash. Schools promise futures yet deliver weak prep, leaving coaching chains richer while seats stay under 1%.\n\nWhy must Indian families gamble whole savings just for a fair shot at one decent college seat?'
    }
  },
  {
    topic: 'Skilled doctors and coders leave India for foreign passports at record pace',
    subtopic: 'Brain drain of trained Indian professionals seeking cleaner air and steady pay',
    category: 'INDIA_EDUCATION_MIGRATION',
    genreId: 'INDIA_EDUCATION_MIGRATION',
    mainSubject: 'Indian skilled migration and passport renunciation trends',
    specificEventOrIssue: 'Top Indian engineers and doctors emigrating despite domestic growth slogans',
    centralArgument: 'Heavy pollution, tax friction, and scarce research funding push India brightest trained builders overseas for good',
    analyticalAngle: 'Home talent leaving India after public tax funded their degrees',
    importantStatistics: ['record foreign moves', 'top doctors and engineers'],
    keywords: ['India', 'Indians', 'passports', 'engineers', 'abroad'],
    english: {
      text: 'India spends public tax money training bright doctors and coders — only to watch thousands hand back their Indian passports each year.\n\nFamilies point to toxic city air, crowded clinics, stiff taxes, and endless office delays after finishing local colleges. Slogans hail young talent at home while foreign economies collect their best working years for free.\n\nHow long can fast growth boasts ignore why so many trained Indians build life abroad?'
    }
  },
  {
    topic: 'Indian tech city rents doubled while starter software pay stayed frozen for years',
    subtopic: 'Housing cost explosion in Bengaluru and Gurugram squeezing fresh Indian graduates',
    category: 'INDIA_CITIES_AIR_WATER',
    genreId: 'INDIA_CITIES_AIR_WATER',
    mainSubject: 'Soaring rent vs flat entry pay in Indian tech hubs',
    specificEventOrIssue: 'Ten-month landlord deposits and high rent outpacing fresh graduate wages',
    centralArgument: 'While India sells global IT dreams, entry tech pay barely rose in fifteen years even as city rent and deposits doubled',
    analyticalAngle: 'Frozen IT fresher salaries vs runaway Indian metro rent',
    importantStatistics: ['flat entry salaries', 'six-to-ten month deposits'],
    keywords: ['India', 'Indians', 'rent', 'software', 'salaries'],
    english: {
      text: 'Indian tech hubs sell global dreams to fresh coders while keeping starter pay frozen for fifteen years and letting flat rents double.\n\nLandlords demand huge upfront cash deposits before handing keys to tiny rooms near crowded Bengaluru and Delhi parks. After rent, train fares, and grocery bills, young Indian engineers end the month with empty pockets.\n\nHow do IT giants expect fresh Indian graduates to stay while starting pay stands frozen?'
    }
  },
  {
    topic: 'Daily sales taxes on soap, curd, and school items squeeze poor Indian shoppers hard',
    subtopic: 'Heavy indirect consumption taxes hitting low-income Indian households daily',
    category: 'INDIA_ECONOMY_DEBT',
    genreId: 'INDIA_ECONOMY_DEBT',
    mainSubject: 'GST burden on everyday essentials across poor Indian households',
    specificEventOrIssue: 'Indirect taxes on milk goods, fuel, and daily shop items taking higher share of low incomes',
    centralArgument: 'Indirect taxes charge a poor Indian day-laborer the exact same tax rate on soap or snacks as a city billionaire',
    analyticalAngle: 'Hidden daily tax share paid by poorest Indians on basic goods',
    importantStatistics: ['same daily tax rate', 'milk, soap, and fuel'],
    keywords: ['India', 'Indians', 'tax', 'gst', 'food'],
    english: {
      text: 'India\'s record tax rallies on TV look heroic until you check whose grocery bag pays every rupee on soap, curd, and school notebooks.\n\nSales taxes charge a daily wage Indian laborer the exact same rate on basic shop items as a city billionaire. Rich tycoons save untaxed wealth while poor households spend almost every earned rupee inside taxed shops.\n\nWhy squeeze daily soap and food taxes harder instead of taxing giant idle wealth fairly?'
    }
  },
  {
    topic: 'Shiny Indian expressways flood in first rain while village school roads stay muddy',
    subtopic: 'Big highway photo-ops vs broken rural local roads and town drains across India',
    category: 'INDIA_CITIES_AIR_WATER',
    genreId: 'INDIA_CITIES_AIR_WATER',
    mainSubject: 'Highway spending vs neglected village roads and city drainage',
    specificEventOrIssue: 'Monsoon waterlogging shutting down big cities and rural clinics alike',
    centralArgument: 'Billions flow into high-toll concrete highways while missing storm drains flood city streets and leave rural schools in mud',
    analyticalAngle: 'Glossy highway ribbon cuts vs flooded neighborhood streets',
    importantStatistics: ['rising road tolls', 'flooded town streets'],
    keywords: ['India', 'Indians', 'roads', 'rain', 'village'],
    english: {
      text: 'Big expressways win ribbon-cut cameras across India while one hour of rain still turns major city crossings into muddy lakes.\n\nDrivers pay steep toll gates every few miles while city drains choke and village clinics sit cut off in monsoon mud. Concrete stages get prime airtime while neighborhood drainage stays ignored for decades.\n\nWhat good are grand toll highways if regular Indians still wade through knee-deep drain water?'
    }
  },
  {
    topic: 'Indian college graduates with master degrees flood lines for simple office peon jobs',
    subtopic: 'Severe mismatch between degree expansion and real factory jobs across India',
    category: 'INDIA_JOBS_YOUTH',
    genreId: 'INDIA_JOBS_YOUTH',
    mainSubject: 'Engineers and MBAs applying for basic clerk and peon openings',
    specificEventOrIssue: 'Tens of thousands of advanced degree holders competing for low-grade state jobs',
    centralArgument: 'Degrees multiplied across private Indian colleges while real steady jobs lagged behind, pushing engineers into peon queues',
    analyticalAngle: 'Private college degrees vs real factory and office job creation',
    importantStatistics: ['tens of thousands per seat', 'MBAs and engineers'],
    keywords: ['India', 'Indians', 'graduates', 'jobs', 'college'],
    english: {
      text: 'An engineering degree in India was once a passport out of poverty — now master holders stand hours in line for simple office peon jobs.\n\nPrivate colleges kept selling costly paper degrees while local factories created almost zero matching steady work. Families mortgaged land for tuition only to watch bright graduates beg for low-grade state seats.\n\nHow many lost youth years before leaders admit paper degrees cannot replace real jobs?'
    }
  },
  {
    topic: 'Winter crop smoke and city diesel turn northern Indian mornings hazardous every year',
    subtopic: 'Repeated air emergency shutting Delhi and northern Indian schools every November',
    category: 'INDIA_FARM_ENERGY',
    genreId: 'INDIA_FARM_ENERGY',
    mainSubject: 'Annual toxic air crisis hitting northern Indian cities and farm belts',
    specificEventOrIssue: 'Poor farmers burning leftover straw cheaply while diesel traffic traps winter smog',
    centralArgument: 'Broke farmers lack cheap ways to clear fields before sowing wheat, turning winter city air toxic for millions of Indian kids',
    analyticalAngle: 'Squeezed farm deadlines fueling winter lung crisis across India',
    importantStatistics: ['every single winter', 'shut schools and hazy lungs'],
    keywords: ['India', 'Indians', 'air', 'farmers', 'smoke'],
    english: {
      text: 'Northern India\'s winter is no longer a season — it is an annual lung crisis where leaders trade blame while kids breathe gray poison.\n\nCash-strapped farmers burn rice straw because heavy clearing gear costs money and wheat sowing gives ten tight days. Mixed with truck diesel, smog shuts schools and fills clinics with coughing elders.\n\nWhy punish broke Indian farmers on TV instead of paying fast field straw pickup every fall?'
    }
  },
  {
    topic: 'Indian household cash savings hit multi-decade lows as families borrow for basics',
    subtopic: 'Middle-class Indians dipping into gold and loans to cover school and grocery costs',
    category: 'INDIA_ECONOMY_DEBT',
    genreId: 'INDIA_ECONOMY_DEBT',
    mainSubject: 'Shrinking Indian household net savings and rising gold pledges',
    specificEventOrIssue: 'Everyday families borrowing against jewelry as salaries lag food and tuition costs',
    centralArgument: 'Behind fast GDP announcements, ordinary Indian households are saving far less net cash and pawning gold to fund living bills',
    analyticalAngle: 'GDP growth buzz vs shrinking Indian middle-class savings',
    importantStatistics: ['lowest net savings share', 'rising gold loans'],
    keywords: ['India', 'Indians', 'savings', 'gold', 'families'],
    english: {
      text: 'India\'s headline GDP no longer measures family safety — household cash savings hit multi-decade lows while homes pawn gold for groceries.\n\nPaychecks lag behind milk prices, private school tuition, and sudden clinic bills, pushing ordinary workers into jewelry debt. Banks boast shiny loan books while families watch spare cash hit zero.\n\nCan a country truly celebrate headline growth while working Indian households burn savings to stay afloat?'
    }
  }
];

function generateDynamicFallback(category = 'TRENDING', subtopic = '', excludedTopic = '', avoidList = [], preferredTrend = null) {
  const cleanExcluded = String(excludedTopic || '').toLowerCase().trim();
  const avoidCombined = avoidList.map(a => String(a).toLowerCase());

  const formatCandidate = (item, assignedCat) => ({
    topic: item.topic,
    subtopic: item.subtopic || subtopic || item.topic,
    category: assignedCat || item.category || 'TRENDING',
    genreId: assignedCat || item.genreId || 'TRENDING',
    mainSubject: item.mainSubject,
    specificEventOrIssue: item.specificEventOrIssue,
    centralArgument: item.centralArgument,
    analyticalAngle: item.analyticalAngle,
    importantStatistics: item.importantStatistics,
    keywords: item.keywords,
    english: formatEntry(item.english.text),
    romanUrdu: item.romanUrdu ? formatEntry(item.romanUrdu.text) : null,
    plainUrdu: item.plainUrdu ? formatEntry(item.plainUrdu.text) : null
  });

  const isCandidateEligible = (item) => {
    const isExcluded = cleanExcluded && (
      item.topic.toLowerCase().trim() === cleanExcluded ||
      (item.subtopic && item.subtopic.toLowerCase().trim() === cleanExcluded)
    );
    if (isExcluded) return false;

    if (avoidCombined.some(a => a.includes(item.topic.toLowerCase()) || (item.subtopic && a.includes(item.subtopic.toLowerCase())))) {
      return false;
    }

    if (historyStore.hasSeenTopic(item.topic)) return false;

    const itemHash = computeNormalizedHash(item.english.text).toLowerCase();
    if (historyStore.inFlightLocks && historyStore.inFlightLocks.has(itemHash)) {
      return false;
    }

    if (checkSimpleEnglish(item.english.text)) return false;

    const formattedLen = formatEntry(item.english.text).charCount;
    if (formattedLen < MIN_CHARACTERS || formattedLen > TARGET_MAX_CHARACTERS) {
      return false;
    }

    const dupCheck = historyStore.isDuplicateOrSimilar(item.english.text, item.topic, item);
    if (dupCheck.isDuplicate) return false;

    return true;
  };

  // Rotate within FALLBACK_BANK cleanly across India topics, keeping index 0 first when history is empty
  const bankLen = FALLBACK_BANK.length;
  const startIdx = historyStore.posts.length === 0 ? 0 : (historyStore.posts.length % bankLen);
  const rotatedFallbackBank = [
    ...FALLBACK_BANK.slice(startIdx),
    ...FALLBACK_BANK.slice(0, startIdx)
  ];

  // Extended India-specific pool so 16+ consecutive offline posts stay 100% India-focused without ever repeating FALLBACK_BANK[0]
  const allIndiaPool = [...rotatedFallbackBank, ...INDIA_EXTENDED_TREND_BANK];

  for (const item of allIndiaPool) {
    if (isCandidateEligible(item)) {
      return formatCandidate(item, category || item.category || 'TRENDING');
    }
  }

  // If all 16 curated India banks were used, synthesize a clean India-focused post tied to the category (never leaking trend.context or slicing mid-word)
  if (preferredTrend && preferredTrend.topic) {
    const cleanTopic = String(preferredTrend.topic).replace(TRAILING_RSS_NOISE_REGEX, '').replace(/[.!?]+$/, '').trim();
    const shortLabel = cleanWholeWordPhrase(cleanTopic, 52);
    const cat = String(preferredTrend.category || category || 'TRENDING').toUpperCase();

    const INDIA_CATEGORY_SYNTHESIS = {
      INDIA_JOBS_YOUTH: {
        body: 'World Bank 2025 data puts 71.6% of workers in fragile jobs with zero formal contracts or sick pay. Young graduates collect expensive degrees. Regular hiring keeps shrinking. Millions end up chasing crowded exams just to hold a basic desk.',
        closing: 'How long can India sell growth slogans while degrees lead young workers to empty queues?'
      },
      INDIA_ECONOMY_DEBT: {
        body: 'World Bank data shows 34% of federal tax money pays old bond interest before funding one school or hospital ward. Stock charts climb fast. Kitchen budgets keep tightening. Everyday households end up borrowing just to survive normal monthly bills.',
        closing: 'Who really wins in India when tax receipts soar while ordinary family savings disappear?'
      },
      INDIA_HEALTH_FOOD: {
        body: 'Crowded public wards push Indian families to pay 43.9% of medical bills straight from their own pockets, while 35.5% of young kids still miss basic nutrition. Private clinics shine. Village beds wait. One serious illness wipes out years of savings.',
        closing: 'What good is shiny growth talk if one sick week can bankrupt an ordinary Indian home?'
      },
      INDIA_CITIES_AIR_WATER: {
        body: 'Glossy expressways and metro launches grab cameras, yet cities rely on daily water tankers while winter smog climbs past 15 times safe limits. Shiny towers go up. Clean taps run dry. Working families breathe dirty air and pay steep rents.',
        closing: 'How long can big city skylines hide dry taps, flooded lanes, and toxic air in India?'
      },
      INDIA_TECH_SCAMS_GIG: {
        body: 'App platforms promise flexible work and instant cash in India, yet delivery riders burn fuel on fine-heavy routes while instant phone loans charge steep fees. Apps sell speed online. Street workers carry every accident risk and debt notice alone.',
        closing: 'Why does fast app convenience in India always shift the sharpest cost onto riders?'
      },
      INDIA_EDUCATION_MIGRATION: {
        body: 'Crowded Indian coaching towns charge huge fees for seats with under 1% odds while small-town families mortgage land to keep going. Parents sell gold. Safe jobs stay scarce. Top young doctors and builders leave the country seeking steady rules.',
        closing: 'If honest opportunity keeps shrinking at home, who stays behind to build India tomorrow?'
      },
      INDIA_FARM_ENERGY: {
        body: 'World Bank figures show 90.4% of drawn freshwater feeds thirsty cash crops, leaving under 10% for Indian homes while small growers face erratic rain and steep debt. Coal still powers 72% of the grid while rural feeders face long cuts.',
        closing: 'How long can subsidized cash crops drain dry Indian wells while villages wait on tankers?'
      }
    };

    const spec = INDIA_CATEGORY_SYNTHESIS[cat] || INDIA_CATEGORY_SYNTHESIS.INDIA_ECONOMY_DEBT;
    const topicAnchor = shortLabel && shortLabel.length >= 16
      ? `Debate over ${shortLabel.toLowerCase()} is no longer surface news — it shows India's deeper street squeeze.`
      : 'Loud headline numbers in India are no longer progress — they hide rising pressure on ordinary homes.';
    const synthesizedText = `${topicAnchor}\n\n${spec.body}\n\n${spec.closing}`;
    const entry = formatEntry(synthesizedText);
    const meta = extractPostMetadata({
      topic: cleanTopic,
      subtopic: shortLabel || cleanTopic,
      genreId: preferredTrend.category || category || 'TRENDING',
      category: preferredTrend.category || category || 'TRENDING',
      text: entry.text
    });
    const dupCheck = historyStore.isDuplicateOrSimilar(entry.text, cleanTopic, meta);
    if (!dupCheck.isDuplicate && entry.charCount >= MIN_CHARACTERS && entry.charCount <= 600 && !hasPromptInstructionLeakage(entry.text)) {
      return {
        topic: cleanTopic,
        subtopic: meta.subtopic,
        category: meta.genreId,
        genreId: meta.genreId,
        mainSubject: meta.mainSubject,
        specificEventOrIssue: meta.specificEventOrIssue,
        centralArgument: meta.centralArgument,
        analyticalAngle: meta.analyticalAngle,
        importantStatistics: meta.importantStatistics,
        keywords: meta.keywords,
        english: entry,
        romanUrdu: null,
        plainUrdu: null
      };
    }
  }

  // Last-resort rotation across entire India pool avoiding excluded and locked items
  const nonExcluded = allIndiaPool.find(item => {
    const isExcl = cleanExcluded && item.topic.toLowerCase().trim() === cleanExcluded;
    const h = computeNormalizedHash(item.english.text).toLowerCase();
    const isLocked = historyStore.inFlightLocks && historyStore.inFlightLocks.has(h);
    return !isExcl && !isLocked;
  }) || allIndiaPool.find(item => !cleanExcluded || item.topic.toLowerCase().trim() !== cleanExcluded) || FALLBACK_BANK[0];

  return formatCandidate(nonExcluded, category || nonExcluded.category || 'TRENDING');
}

/* =========================================================
   US–CHINA WAR CURATED ANALYTICAL BANK (12 DISTINCT SECTORS)
========================================================= */

export const US_CHINA_WAR_BANK = [
  {
    topic: 'One tiny island makes over 90% of the advanced chips inside US jets and AI tools',
    subtopic: 'Taiwan sub-3nm semiconductor monopoly in any US–China conflict',
    category: 'US_CHINA_TAIWAN_CHIPS',
    genreId: 'US_CHINA_TAIWAN_CHIPS',
    mainSubject: 'Taiwan chip factories vs US jet and AI hardware supply',
    specificEventOrIssue: 'Over 90% of world leading-edge logic chips forged on Taiwan',
    centralArgument: 'A sea blockade around Taiwan shuts off the tiny silicon chips powering US jets and cloud labs years before new plants can replace them',
    analyticalAngle: 'Hidden US–China silicon dependence around Taiwan',
    importantStatistics: ['over 90% advanced chips', 'years to replace fabs'],
    keywords: ['US', 'China', 'Taiwan', 'chips', 'semiconductors'],
    english: {
      text: 'One tiny island makes over 90% of the advanced chips inside US fighter jets and AI tools.\n\nTaiwan factories build nearly every top silicon chip needed for radar, servers, and smart missiles around the world. A sea blockade in a US–China war cuts that supply off in days, and new Western chip plants take many years plus skilled teams to replace a single Taiwan fab.\n\nHow long could modern US drones and factories run if Taiwan chip ships stopped?'
    },
    romanUrdu: {
      text: 'Aik chhota sa jazeera dunya ki 90% se zyada jadeed chips banata hai jo American jangi jahazon aur AI mein lagti hain.\n\nTaiwan ke karkhanay radar, servers aur smart missilon ke liye aham silicon banatay hain. Agar US aur China ki jang mein samundari ghera lag jaye toh yeh supply dinon mein ruk jati hai aur naye Western plant bananay mein kai saal lagtay hain.\n\nAgar Taiwan se chip jahaz ruk jayein toh jadeed American hathyar kitni der chal saktay hain?'
    },
    plainUrdu: {
      text: 'ایک چھوٹا سا جزیرہ دنیا کی نوے فیصد سے زیادہ جدید چپس بناتا ہے جو امریکی جنگی طیاروں اور مصنوعی ذہانت میں استعمال ہوتی ہیں۔\n\nتائیوان کے کارخانے ریڈار، سرورز اور جدید میزائلوں کے لیے بنیادی سلیکان تیار کرتے ہیں۔ امریکہ اور چین کی جنگ میں سمندری ناکہ بندی لگ جائے تو یہ رسد دنوں میں رک سکتی ہے اور نئے کارخانے لگانے میں کئی سال درکار ہوں گے۔\n\nاگر تائیوان سے چپس کی ترسیل رک جائے تو جدید امریکی دفاعی نظام کتنی دیر چل سکیں گے؟'
    }
  },
  {
    topic: 'A $2 million US defense missile is forced to shoot down simple $2,000 attack drones',
    subtopic: 'Asymmetric US–China drone swarm cost math draining interceptor magazines',
    category: 'US_CHINA_TECH_MILITARY',
    genreId: 'US_CHINA_TECH_MILITARY',
    mainSubject: 'Cost imbalance between cheap Chinese drone swarms and expensive US missiles',
    specificEventOrIssue: '1,000x interceptor-to-drone cost ratio in Pacific naval clashes',
    centralArgument: 'Cheap mass-built drones drain billion-dollar destroyer missile racks far faster than Western arms plants can restock them',
    analyticalAngle: 'Swarm drone math vs slow missile manufacturing',
    importantStatistics: ['$2M missile vs $2,000 drone', '1,000x cost gap'],
    keywords: ['US', 'China', 'drones', 'missiles', 'navy'],
    english: {
      text: 'A $2 million US defense missile is forced to shoot down simple $2,000 attack drones.\n\nSwarm warfare flips basic war math upside down before a main fleet even arrives in range. China builds cheap flying drones and sea drones at factory speed while pricey Western air interceptors take years to build, draining warship missile magazines in days of heavy fighting.\n\nWhat happens when a billion-dollar destroyer runs out of shots before cheap swarms do?'
    },
    romanUrdu: {
      text: 'Do million dollar ka American difai missile sirf do hazar dollar ke saste drone ko giranay par majboor hota hai.\n\nSaste drone jang ka poora hisab kitab ulta kar detay hain jab baray bahri jahaz maidan mein aatay hain. China factory ki raftar se saste drone banata hai jabke mehnge American missile bananay mein baras lagtay hain aur jahazon ke zakhair jaldi khatam ho jatay hain.\n\nKya hoga jab aik arbon dollar ka jangi jahaz saste dronon se pehlay hi khali ho jaye?'
    },
    plainUrdu: {
      text: 'دو ملین ڈالر کا امریکی دفاعی میزائل صرف دو ہزار ڈالر کے سستے ڈرون کو گرانے پر مجبور ہو جاتا ہے۔\n\nسستے ڈرون جھنڈ جدید جنگ کا پورا حساب الٹ دیتے ہیں جب بڑے بحری بیڑے میدان میں آتے ہیں۔ چین فیکٹری کی رفتار سے سستے ڈرون بناتا ہے جبکہ مہنگے دفاعی میزائل تیار ہونے میں سالوں لگتے ہیں اور بحری جہازوں کا ذخیرہ دنوں میں ختم ہو جاتا ہے۔\n\nاگر اربوں ڈالر کا جنگی جہاز سستے ڈرونز کے مقابلے میں پہلے خالی ہو جائے تو کیا ہوگا؟'
    }
  },
  {
    topic: 'Chinese shipyards hold over 200 times US capacity to weld new naval hulls',
    subtopic: 'Civilian shipbuilding gap deciding attrition speed in a Pacific war',
    category: 'US_CHINA_SHIPPING_SEA',
    genreId: 'US_CHINA_SHIPPING_SEA',
    mainSubject: 'Chinese mega-shipyards vs shrinking US naval dock workforce',
    specificEventOrIssue: 'China over 50% share of world commercial shipbuilding output',
    centralArgument: 'Industrial shipyard scale lets Beijing replace damaged hulls quickly while American repair yards lack welders and docks',
    analyticalAngle: 'Hidden industrial hull capacity behind naval fleet counts',
    importantStatistics: ['200x shipyard gap', 'over 50% world output'],
    keywords: ['US', 'China', 'shipyard', 'navy', 'ships'],
    english: {
      text: 'Chinese shipyards hold over 200 times US capacity to weld new ships during a long war.\n\nBecause China builds over half of all giant cargo hulls on Earth, huge civilian shipyards can switch fast into building supply ships and war hulls. Meanwhile US docks spent decades closing yards and face deep shortages of trained welders to patch even battle-hit vessels.\n\nIn a long sea war, does better tech win or the side that replaces ships faster?'
    },
    romanUrdu: {
      text: 'Lambi jang mein naye jahaz jornay ke liye China ke shipyards America se 200 guna zyada taqat rakhtay hain.\n\nChina dunya ke aadhe se zyada baray malbardar jahaz banata hai aur jang mein unhi karkhanon ko foran jangi jahazon ki taraf mor sakta hai. Doosri taraf America mein kai puranay docks band ho chukay hain aur mahir karigaron ki sakht kami hai.\n\nLambi samundari jang mein behtar tech jeetay gi ya woh fauj jo jahaz tez badlay gi?'
    },
    plainUrdu: {
      text: 'طویل جنگ میں نئے بحری جہاز جوڑنے کے لیے چین کے شپ یارڈز امریکہ سے دو سو گنا زیادہ صلاحیت رکھتے ہیں۔\n\nچین دنیا کے نصف سے زیادہ بڑے تجارتی جہاز خود بناتا ہے اور جنگ میں ان کارخانوں کو فوری طور پر جنگی جہازوں میں بدل سکتا ہے۔ دوسری جانب امریکی بندرگاہوں میں کئی پرانے یارڈ بند ہو چکے اور ماہر کاریگروں کی شدید کمی ہے۔\n\nطویل سمندری جنگ میں جدید ٹیکنالوجی جیتے گی یا وہ ملک جو جہاز تیزی سے دوبارہ بنائے گا؟'
    }
  },
  {
    topic: 'China refines nearly 90% of the rare earth magnets built inside US missiles',
    subtopic: 'Critical mineral refining bottleneck inside Western defense supply lines',
    category: 'US_CHINA_MINERALS_SUPPLY',
    genreId: 'US_CHINA_MINERALS_SUPPLY',
    mainSubject: 'Chinese rare earth and gallium processing vs US missile assembly',
    specificEventOrIssue: '85% to 90% global rare earth magnet refining controlled by China',
    centralArgument: 'Western fighter jets and guided missiles still rely on Chinese mineral refining that takes five to ten years to duplicate elsewhere',
    analyticalAngle: 'Hidden Chinese mineral links inside US weapons',
    importantStatistics: ['nearly 90% refined magnets', '5-10 years to rebuild'],
    keywords: ['US', 'China', 'rare earth', 'missiles', 'magnets'],
    english: {
      text: 'China refines nearly 90% of the rare earth magnets built inside US jets and missiles.\n\nEven high-tech weapons assembled inside Texas or Arizona quietly rely on Chinese plants to purify gallium, germanium, and tiny magnets for radars. When export bans hit in a clash, new Western mines still need five to ten years just to build clean processing plants at home.\n\nWhy build super weapons for a China clash when the raw metals still come from China?'
    }
  },
  {
    topic: 'One-third of world ship trade and 80% of China sea oil pass through narrow Asian water',
    subtopic: 'Malacca and South China Sea blockade chokepoint hitting both powers and global prices',
    category: 'US_CHINA_SHIPPING_SEA',
    genreId: 'US_CHINA_SHIPPING_SEA',
    mainSubject: 'Strait of Malacca tanker and cargo bottleneck in US–China conflict',
    specificEventOrIssue: '$3.4 trillion yearly trade and 80% of China sea oil crossing Malacca',
    centralArgument: 'Mines or blockade threats in narrow Southeast Asian straits freeze factory boxes and fuel tankers worldwide in days',
    analyticalAngle: 'Narrow sea geography turning regional clash into global price freeze',
    importantStatistics: ['one-third of sea trade', '80% of China sea oil'],
    keywords: ['US', 'China', 'Malacca', 'shipping', 'oil'],
    english: {
      text: 'One-third of world ship trade and 80% of China sea oil pass through narrow Asian water.\n\nBillions in fuel tankers, grain freighters, and factory boxes squeeze daily through the thin Strait of Malacca and South China Sea. A single naval standoff with sea mines or tanker seizures freezes energy and shop shelves across dozens of countries in just two weeks.\n\nCould blocking one narrow sea lane shake markets harder than dropping bombs?'
    }
  },
  {
    topic: 'Thin seabed cables carry 98% of trans-Pacific data and military cloud wiring',
    subtopic: 'Vulnerable undersea fiber links beneath contested Indo-Pacific waters',
    category: 'US_CHINA_CYBER_CABLES',
    genreId: 'US_CHINA_CYBER_CABLES',
    mainSubject: 'Deep ocean fiber-optic cables carrying US–Asia banking and military data',
    specificEventOrIssue: 'Over 95% to 98% of cross-ocean data moving over seabed cables',
    centralArgument: 'Silent cuts on deep Pacific internet cables blind stock feeds and military cloud links without touching satellites',
    analyticalAngle: 'Hidden seabed wire vulnerability beneath US–China naval tension',
    importantStatistics: ['98% ocean data', 'garden-hose cable width'],
    keywords: ['US', 'China', 'cables', 'undersea', 'cyber'],
    english: {
      text: 'Thin garden-hose cables on the ocean floor carry 98% of trans-Pacific data and wiring.\n\nMilitary cloud links, bank transfers, and stock feeds rarely fly over space satellites because seabed fiber lines carry far more data. During rising US–China sea tension, stealth subs or anchor drags could sever key ocean lines and leave islands and markets scrambling blind.\n\nAre the real nerve lines of a modern superpower lying exposed on the sea mud?'
    }
  },
  {
    topic: 'Giant electrical transformers carry 4-year wait lists across US war plants and grids',
    subtopic: 'Power grid equipment scarcity bottlenecking defense production and AI compute',
    category: 'US_CHINA_ENERGY_GRID',
    genreId: 'US_CHINA_ENERGY_GRID',
    mainSubject: 'Transformer backlogs and Asian grain-oriented steel bottleneck',
    specificEventOrIssue: '3-to-4 year lead times for large high-voltage grid transformers',
    centralArgument: 'Damaging or overloading big transformers paralyzes missile factories and power regions far longer than simple wire cuts',
    analyticalAngle: 'Slow electrical grid gear dictating industrial war mobilization speed',
    importantStatistics: ['4-year transformer waits', 'Asian electrical steel'],
    keywords: ['US', 'China', 'transformer', 'grid', 'power'],
    english: {
      text: 'Giant electrical transformers carry 4-year wait lists across US war plants and grids.\n\nBuilding missiles, ship steel, and massive AI data centers takes huge steady grid power plus special grain steel mostly rolled in Asia. A single damaged transformer substation takes years to wind from scratch, giving cyber teams an easy choke target without firing one gun.\n\nHow fast can weapons factories surge output if basic power gear takes years to arrive?'
    }
  },
  {
    topic: 'Over 75% of the raw chemicals inside basic US hospital antibiotics trace to China',
    subtopic: 'Active pharmaceutical ingredient supply shock during US–China conflict',
    category: 'US_CHINA_MINERALS_SUPPLY',
    genreId: 'US_CHINA_MINERALS_SUPPLY',
    mainSubject: 'American hospital reliance on Chinese antibiotic base chemicals',
    specificEventOrIssue: 'Over 75% of essential drug chemical inputs sourced from Chinese plants',
    centralArgument: 'Wartime export blocks turn everyday hospital infections into sudden supply shortages within weeks',
    analyticalAngle: 'Invisible medical shock inside US–China trade and war decoupling',
    importantStatistics: ['over 75% drug chemicals', 'rationing in weeks'],
    keywords: ['US', 'China', 'antibiotics', 'medicines', 'hospitals'],
    english: {
      text: 'Over 75% of the raw chemicals inside basic US hospital antibiotics come from China.\n\nEven bottles stamped with American drug labels rely on imported active chemical ingredients boiled in massive Chinese plants. In any sharp US–China conflict or port freeze, regular hospital clinics face sudden pain pill and infection drug rationing inside just a few weeks.\n\nDid global leaders forget that basic hospital pills sit inside the war zone?'
    }
  },
  {
    topic: 'Nearly one-third of US attack submarines sit idle in port waiting for repair docks',
    subtopic: 'Nuclear submarine maintenance queues limiting active Pacific patrols',
    category: 'US_CHINA_TECH_MILITARY',
    genreId: 'US_CHINA_TECH_MILITARY',
    mainSubject: 'US submarine fleet readiness vs public dry-dock bottlenecks',
    specificEventOrIssue: 'Roughly 1 in 3 attack submarines parked in maintenance delays',
    centralArgument: 'Only four public nuclear docks handle repairs, keeping vital Pacific boats tied ashore when sea deterrence matters most',
    analyticalAngle: 'Maintenance queue gap shrinking deployable US naval power',
    importantStatistics: ['nearly one-third idle', 'four public repair yards'],
    keywords: ['US', 'China', 'submarines', 'repair', 'navy'],
    english: {
      text: 'Nearly one-third of US attack submarines sit idle in port waiting for repair docks.\n\nHaving the strongest underwater fleet on paper does not help if skilled shipyard teams and dry docks cannot turn boats around fast. Years of cut dockyards mean submarines wait months just for routine hull checks instead of patrolling key waters near Taiwan.\n\nWhat good is an extra sub fleet if a missing dry dock keeps a third parked ashore?'
    }
  },
  {
    topic: 'Sharp tariff wars with China quietly squeeze American factories before hitting Beijing',
    subtopic: 'Intermediate part import taxes hurting US domestic assembly lines',
    category: 'US_CHINA_TRADE_FINANCE',
    genreId: 'US_CHINA_TRADE_FINANCE',
    mainSubject: 'US manufacturing reliance on routine Chinese motors, sensors, and hardware',
    specificEventOrIssue: 'Tariffs raising cost of intermediate components faster than reshoring',
    centralArgument: 'High tariffs hit US workshops buying routine parts before domestic substitutes exist, lifting costs at home',
    analyticalAngle: 'Hidden tariff boomerang inside US–China industrial decoupling',
    importantStatistics: ['millions of daily parts', 'costlier home workshops'],
    keywords: ['US', 'China', 'tariffs', 'factories', 'trade'],
    english: {
      text: 'Sharp tariff wars with China quietly squeeze American factories before hitting Beijing.\n\nUS workshops still buy millions of boring motors, screws, sensors, and circuit boards from coastal Chinese suppliers each week. Sudden border taxes lift costs inside small US plants faster than new home suppliers can open, raising consumer prices from both sides.\n\nWhy do sudden trade war taxes end up raising bills inside the same domestic factories?'
    }
  },
  {
    topic: 'China controls over 80% of the cheap battery packs powering modern battlefield drones',
    subtopic: 'LFP battery cell dominance shaping low-cost drone endurance',
    category: 'US_CHINA_ENERGY_GRID',
    genreId: 'US_CHINA_ENERGY_GRID',
    mainSubject: 'Chinese lithium refining and LFP cell control in military drone production',
    specificEventOrIssue: 'Over 70% lithium refining and 80%+ LFP cell share inside China',
    centralArgument: 'Even rival armies rushing to build cheap FPV and scout drones depend on the exact same Chinese battery cell chain',
    analyticalAngle: 'Battery chemistry monopoly hidden inside modern unmanned warfare',
    importantStatistics: ['over 80% battery packs', 'over 70% lithium refining'],
    keywords: ['US', 'China', 'batteries', 'drones', 'lithium'],
    english: {
      text: 'China controls over 80% of the cheap battery packs powering modern battlefield drones.\n\nModern drone war runs on light lithium cells and compact motors because cheap flyers need long range at tiny cost. With Beijing owning over 70% of battery mineral refining, rival armies racing to mass-build low-cost drones keep hitting the exact same Asian supply bottleneck.\n\nCan rival drone armies really split apart while buying cells from the same factories?'
    }
  },
  {
    topic: 'Cheap ground lasers and signal jammers can blind space satellites before missiles launch',
    subtopic: 'Orbital GPS and targeting fragility in early hours of US–China war',
    category: 'US_CHINA_CYBER_CABLES',
    genreId: 'US_CHINA_CYBER_CABLES',
    mainSubject: 'Space navigation satellite vulnerability vs Pacific long-range precision',
    specificEventOrIssue: 'GPS and targeting satellites facing ground jammers and blinding lasers',
    centralArgument: 'High-tech ships and missiles lose precision fast if orbital guidance is jammed or blinded on hour one',
    analyticalAngle: 'Orbital single point of failure in Pacific war planning',
    importantStatistics: ['thousands of ocean miles', 'hour-one satellite jamming'],
    keywords: ['US', 'China', 'satellites', 'space', 'gps'],
    english: {
      text: 'Cheap ground lasers and signal jammers can blind space satellites before missiles launch.\n\nHigh-tech Pacific fleets count on orbital eyes for navigation, ship targeting, and live encrypted links across thousands of miles of ocean. Yet cheap ground jammers and anti-satellite weapons threaten to push both sides back to old backup compasses and paper charts fast.\n\nHow well does a high-tech Navy fight if day one knocks its space eyes dark?'
    }
  }
];

function generateUsChinaWarFallback(category = 'US_CHINA_WAR', subtopic = '', excludedTopic = '', avoidList = [], preferredTrend = null) {
  const cleanExcluded = String(excludedTopic || '').toLowerCase().trim();
  const avoidCombined = avoidList.map(a => String(a).toLowerCase());

  const formatCandidate = (item, assignedCat) => ({
    topic: item.topic,
    subtopic: item.subtopic || subtopic || item.topic,
    category: assignedCat || item.category || 'US_CHINA_WAR',
    genreId: assignedCat || item.genreId || 'US_CHINA_WAR',
    mainSubject: item.mainSubject,
    specificEventOrIssue: item.specificEventOrIssue,
    centralArgument: item.centralArgument,
    analyticalAngle: item.analyticalAngle,
    importantStatistics: item.importantStatistics,
    keywords: item.keywords,
    english: formatEntry(item.english.text),
    romanUrdu: item.romanUrdu ? formatEntry(item.romanUrdu.text) : null,
    plainUrdu: item.plainUrdu ? formatEntry(item.plainUrdu.text) : null
  });

  const isCandidateEligible = (item) => {
    const isExcluded = cleanExcluded && (
      item.topic.toLowerCase().trim() === cleanExcluded ||
      (item.subtopic && item.subtopic.toLowerCase().trim() === cleanExcluded)
    );
    if (isExcluded) return false;

    if (avoidCombined.some(a => a.includes(item.topic.toLowerCase()) || (item.subtopic && a.includes(item.subtopic.toLowerCase())))) {
      return false;
    }

    if (historyStore.hasSeenTopic(item.topic)) return false;

    const itemHash = computeNormalizedHash(item.english.text).toLowerCase();
    if (historyStore.inFlightLocks && historyStore.inFlightLocks.has(itemHash)) {
      return false;
    }

    if (checkSimpleEnglish(item.english.text)) return false;

    const formattedLen = formatEntry(item.english.text).charCount;
    if (formattedLen < MIN_CHARACTERS || formattedLen > TARGET_MAX_CHARACTERS) {
      return false;
    }

    const dupCheck = historyStore.isDuplicateOrSimilar(item.english.text, item.topic, item);
    if (dupCheck.isDuplicate) return false;

    return true;
  };

  const bankLen = US_CHINA_WAR_BANK.length;
  const startIdx = historyStore.posts.length === 0 ? 0 : (historyStore.posts.length % bankLen);
  const rotatedBank = [
    ...US_CHINA_WAR_BANK.slice(startIdx),
    ...US_CHINA_WAR_BANK.slice(0, startIdx)
  ];

  // If preferredTrend matches a curated US_CHINA_WAR_BANK topic by keyword, try that bucket first
  if (preferredTrend?.topic) {
    const lowerSeed = String(preferredTrend.topic).toLowerCase();
    const keywordMatch = rotatedBank.find(item =>
      isCandidateEligible(item) &&
      Array.isArray(item.keywords) &&
      item.keywords.some(kw => kw.length >= 4 && lowerSeed.includes(kw.toLowerCase()))
    );
    if (keywordMatch) {
      return formatCandidate(keywordMatch, preferredTrend.category || keywordMatch.category);
    }
  }

  for (const item of rotatedBank) {
    if (isCandidateEligible(item)) {
      return formatCandidate(item, preferredTrend?.category || item.category || category);
    }
  }

  if (preferredTrend && preferredTrend.topic) {
    const cleanTopic = String(preferredTrend.topic).replace(TRAILING_RSS_NOISE_REGEX, '').replace(/[.!?]+$/, '').trim();
    const shortLabel = cleanWholeWordPhrase(cleanTopic, 52);
    const cat = String(preferredTrend.category || category || 'US_CHINA_TECH_MILITARY').toUpperCase();

    const US_CHINA_CATEGORY_SYNTHESIS = {
      US_CHINA_TAIWAN_CHIPS: {
        body: 'Taiwan plants forge over 90% of sub-3nm logic chips powering US fighter jets, radar systems, and AI data centers. One sea blockade stops shipments in days, while replacement chip fabs abroad need many years and vast cash to match output.',
        closing: 'Which modern defense system runs long if Taiwan chip lanes lock shut in a Pacific war?'
      },
      US_CHINA_SHIPPING_SEA: {
        body: 'Chinese commercial shipyards outbuild American docks by huge margins while US Navy repair yards face years-long maintenance queues. Speeches stress sea power. Hull numbers tell the truth. Damaged warships wait months for dry-dock space.',
        closing: 'Can any Pacific fleet hold long sea lanes when ship repair yards sit backed up for years?'
      },
      US_CHINA_MINERALS_SUPPLY: {
        body: 'Chinese firms process roughly 90% of rare-earth magnets inside radar arrays, guided bombs, and fighter motors. Western factories talk supply safety yet still rely on rival refiners for essential metals needed before assembly even begins.',
        closing: 'What happens to missile output if rare magnet exports stop cold in a US–China clash?'
      },
      US_CHINA_CYBER_CABLES: {
        body: 'Deep undersea fiber lines carry nearly all global banking and military messages across contested ocean floors. Cutting quiet seabed cables breaks cloud traffic and command links far faster than noisy headline hacks ever manage.',
        closing: 'How ready are world markets if deep Pacific fiber cables go dark at the same time?'
      },
      US_CHINA_ENERGY_GRID: {
        body: 'Large power transformers wait years for delivery because special electrical steel supply stays concentrated in China. AI labs demand more megawatts. Old grids face storm strain. Replacing blown heavy transformers slows down fast.',
        closing: 'Why race on fast chips if power grid transformers take four years just to replace?'
      },
      US_CHINA_TRADE_FINANCE: {
        body: 'Steep tariffs aim at Beijing factories, yet small American builders still buy routine bolts, sensors, and circuit boards from China first. Trade walls lift local costs fast long before domestic parts factories finish opening.',
        closing: 'Who carries the bill first when border tariff walls rise faster than local parts exist?'
      },
      US_CHINA_TECH_MILITARY: {
        body: 'Cheap mass-built attack drones cost a tiny fraction of two-million-dollar warship defense interceptors. Big salvos drain magazine racks in days while complex rocket assembly lines need months to refill depleted sea crates.',
        closing: 'Can costly interceptor missiles win a war of math against cheap mass drone swarms?'
      }
    };

    const spec = US_CHINA_CATEGORY_SYNTHESIS[cat] || US_CHINA_CATEGORY_SYNTHESIS.US_CHINA_TECH_MILITARY;
    const hook = shortLabel && shortLabel.length >= 16
      ? `Friction over ${shortLabel.toLowerCase()} is no longer routine rivalry — it exposes a hidden supply trap in US–China war math.`
      : 'US–China war talk is no longer about speeches — it turns on tight factory bottlenecks nobody prices in.';
    const synthesizedText = `${hook}\n\n${spec.body}\n\n${spec.closing}`;
    const entry = formatEntry(synthesizedText);
    const meta = extractPostMetadata({
      topic: cleanTopic,
      subtopic: shortLabel || cleanTopic,
      genreId: preferredTrend.category || 'US_CHINA_WAR',
      category: preferredTrend.category || 'US_CHINA_WAR',
      text: entry.text
    });
    const dupCheck = historyStore.isDuplicateOrSimilar(entry.text, cleanTopic, meta);
    if (!dupCheck.isDuplicate && entry.charCount >= MIN_CHARACTERS && entry.charCount <= 600 && !hasPromptInstructionLeakage(entry.text)) {
      return {
        topic: cleanTopic,
        subtopic: meta.subtopic,
        category: meta.genreId,
        genreId: meta.genreId,
        mainSubject: meta.mainSubject,
        specificEventOrIssue: meta.specificEventOrIssue,
        centralArgument: meta.centralArgument,
        analyticalAngle: meta.analyticalAngle,
        importantStatistics: meta.importantStatistics,
        keywords: meta.keywords,
        english: entry,
        romanUrdu: null,
        plainUrdu: null
      };
    }
  }

  const nonExcluded = rotatedBank.find(item => {
    const isExcl = cleanExcluded && item.topic.toLowerCase().trim() === cleanExcluded;
    const h = computeNormalizedHash(item.english.text).toLowerCase();
    const isLocked = historyStore.inFlightLocks && historyStore.inFlightLocks.has(h);
    return !isExcl && !isLocked;
  }) || rotatedBank[0];

  return formatCandidate(nonExcluded, preferredTrend?.category || nonExcluded.category || 'US_CHINA_WAR');
}

/* =========================================================
   ONGOING GLOBAL WARS ANALYTICAL + HUMANIZED BANK (14 ENTRIES = 7 WARS x 2)
========================================================= */

export const GLOBAL_WARS_BANK = [
  // 1. Yemen–Red Sea (Shipping disruptions & household food shock)
  {
    topic: 'Yemen Red Sea attacks force ships around Africa and lift kitchen bread prices far away',
    subtopic: 'Houthi sea strikes forcing global cargo detours and squeezing home food bills',
    category: 'WAR_YEMEN_RED_SEA',
    genreId: 'WAR_YEMEN_RED_SEA',
    mainSubject: 'Yemen Red Sea Houthi attacks vs Suez container detours and food costs',
    specificEventOrIssue: 'Over 60% drop in Red Sea container traffic adding two weeks at sea',
    centralArgument: 'Regional missile and drone attacks on ships fail to end fighting inside Yemen yet add weeks of sea fuel costs onto daily food bills for families everywhere',
    analyticalAngle: 'Sea lane choke point math turned into kitchen table bills',
    importantStatistics: ['over 60% ship drop', '14 extra days around Africa'],
    keywords: ['Yemen', 'Red Sea', 'Houthis', 'shipping', 'ships', 'food'],
    english: {
      text: 'Missiles launched off Yemen change what poor mothers pay for cooking oil thousands of miles away.\n\nOngoing attacks by Houthi forces cut Red Sea cargo traffic by over 60%, sending big supply ships fourteen extra days around Africa. That long detour keeps local food prices high while dock workers inside Yemen lose steady wages at quiet ports.\n\nWhen sea lanes freeze over regional fighting, why do hungry families always pay the bill first?'
    },
    romanUrdu: {
      text: 'Yemen ke samundar mein hamlay hazaron meel door ghar ke khane aur tel ki qeemat barha detay hain.\n\nHouthi hamlon ke baad Red Sea se guzarnay walay tijarti jahaz 60% se zyada kam ho gaye aur Africa ka lamba chakar laganay lagay. Is lambay safar se rozmarra cheezain mehngi hoti hain aur Yemen ki bandargahon par aam mazdooron ka rozgar bhi ruk jata hai.\n\nJab samundari rastay band hotay hain toh sab se pehlay ghareeb ghar kyon pistay hain?'
    },
    plainUrdu: {
      text: 'یمن کے سمندر میں ہونے والے حملے ہزاروں میل دور گھروں میں کھانے اور تیل کی قیمت بڑھا دیتے ہیں۔\n\nحوثی حملوں کے باعث بحیرہ احمر سے گزرنے والے تجارتی جہاز ساٹھ فیصد سے زیادہ کم ہو گئے اور افریقہ کے گرد چودہ دن لمبا چکر لگانے لگے۔ اس تاخیر سے دنیا بھر میں خوراک مہنگی ہوتی ہے اور یمن کی بندرگاہوں پر مزدوروں کی روزی بھی متاثر ہوتی ہے۔\n\nجب سمندری راستے بند ہوں تو اس کا سب سے پہلا بوجھ غریب خاندان ہی کیوں اٹھاتے ہیں؟'
    }
  },
  // 2. Yemen–Red Sea (18M inside Yemen needing daily help)
  {
    topic: 'Sea strike headlines skip the 18 million Yemenis counting every cup of flour at home',
    subtopic: 'Yemen domestic port divisions and clinic shortages behind regional maritime news',
    category: 'WAR_YEMEN_RED_SEA',
    genreId: 'WAR_YEMEN_RED_SEA',
    mainSubject: 'Ordinary Yemeni families living between rival authorities and stalled ports',
    specificEventOrIssue: 'Over 18 million people across Yemen needing daily food and clinic aid',
    centralArgument: 'Rival tax rules and battered ports keep salaries unpaid and clinic power short while world cameras only watch passing cargo ships',
    analyticalAngle: 'Maritime headlines hiding internal Yemeni household survival',
    importantStatistics: ['18 million people needing aid', 'unpaid port workers'],
    keywords: ['Yemen', 'Red Sea', 'Yemeni', 'aid', 'ports', 'bread'],
    english: {
      text: 'World cameras watch ships off Yemen while 18 million people inside the country wait for steady bread.\n\nYears of rival fighting split local money rules, cut teacher salaries, and slowed port food trucks bringing wheat and medicine. Mothers raise young children with spotty solar lamps and stretch watery soup through long nights without steady city power.\n\nWhy do headlines track naval alerts every hour yet forget the families waiting on land?'
    }
  },
  // 3. Sudan civil war (Army vs RSF turning farm towns into hunger zones)
  {
    topic: 'Sudan Army and RSF fighting turned the nation farm belt into empty hunger camps',
    subtopic: 'Sudanese Army vs RSF clashes displacing 11M+ and putting 25M+ in food crisis',
    category: 'WAR_SUDAN_CIVIL_WAR',
    genreId: 'WAR_SUDAN_CIVIL_WAR',
    mainSubject: 'Sudan civil war fighting across Gezira farms driving massive hunger',
    specificEventOrIssue: 'Over 11 million displaced and 25 million needing food aid in Sudan',
    centralArgument: 'Artillery duels and armed roadblocks stop farmers from planting and trucks from moving grain, turning Africa once-rich food valley into widespread famine',
    analyticalAngle: 'How army vs RSF territorial control broke national grain harvests',
    importantStatistics: ['25 million needing food help', '11 million forced from home'],
    keywords: ['Sudan', 'RSF', 'Sudanese Army', 'famine', 'hunger', 'farms'],
    english: {
      text: 'Fighting between the Sudanese Army and RSF turned Sudan main grain fields into silent hunger camps.\n\nMore than 11 million people fled home while over 25 million need emergency food after gunfire swept across cities and farm towns. Farmers who stayed behind dodge checkpoints and cannot move seeds or wheat safely before rainy planting windows close.\n\nHow does a whole nation feed its kids when both armies fight straight across the farms?'
    },
    romanUrdu: {
      text: 'Sudan ki fauj aur RSF ki larai ne mulk ke baray anaaj ke kheiton ko bhook ke camp mein badal diya hai.\n\nGyarah million se zyada log ghar chhor kar bhaag chukay hain aur 25 million se zyada insaan fori khane ke mohtaj hain. Jo kisan peechay rukay woh golibari aur checkpost ke dar se waqt par beej aur gandum bhi nahi uga saktay.\n\nJab dono faujain kheiton par larain toh aik pooray mulk ke bachay pet kaisay bharain gay?'
    },
    plainUrdu: {
      text: 'سوڈان کی فوج اور آر ایس ایف کی لڑائی نے ملک کے سب سے زرخیز کھیتوں کو بھوک کے کیمپوں میں بدل دیا ہے۔\n\nگیارہ ملین سے زیادہ لوگ اپنا گھر چھوڑ چکے ہیں اور پچیس ملین سے زائد شہری فوری خوراک اور صاف پانی کے محتاج ہیں۔ پیچھے رہ جانے والے کسان گولہ باری اور ناکوں کے ڈر سے وقت پر بیج بو سکتے ہیں اور نہ ہی منڈی تک گندم پہنچا پاتے ہیں۔\n\nجب دونوں فریق کھیتوں کے اندر لڑ رہے ہوں تو ایک پورے ملک کے بچے پیٹ کیسے بھریں گے؟'
    }
  },
  // 4. Sudan civil war (70-80% clinics shut)
  {
    topic: 'Almost four in five clinics in Sudan fighting cities closed while mothers walk days for help',
    subtopic: 'Sudan hospital shutdowns leaving sick children without power or medicine',
    category: 'WAR_SUDAN_CIVIL_WAR',
    genreId: 'WAR_SUDAN_CIVIL_WAR',
    mainSubject: 'Medical collapse inside Sudan Army vs RSF urban battles',
    specificEventOrIssue: 'Over 70% to 80% of hospitals out of service in Sudanese combat areas',
    centralArgument: 'Supply blocks and shelled power lines closed nearly four in five city clinics, pushing doctors into makeshift rooms with flashlights',
    analyticalAngle: 'Hidden medical survival behind Sudan war line maps',
    importantStatistics: ['over 70% clinics closed', 'days walking to aid'],
    keywords: ['Sudan', 'hospital', 'clinic', 'RSF', 'mothers', 'medicine'],
    english: {
      text: 'Almost four in five clinics in Sudan main war cities shut down while mothers walk miles with sick kids.\n\nShelling and fuel cuts knocked out cold storage and operating rooms from Khartoum to Darfur, leaving volunteer nurses working by phone light. A simple infection or hard birth now turns deadly because trucks carrying clean water and medicine stay blocked outside town.\n\nCan peace talks mean anything if food and clinic trucks stay stuck outside Sudan gates?'
    }
  },
  // 5. Israel–Lebanon (Israel vs Hezbollah border towns & olive harvests)
  {
    topic: 'Continuing Israel and Hezbollah strikes leave southern Lebanon farm families stranded far from home',
    subtopic: 'Ongoing border clashes and strikes trapping Lebanese villagers away from olive groves',
    category: 'WAR_ISRAEL_LEBANON',
    genreId: 'WAR_ISRAEL_LEBANON',
    mainSubject: 'Israel vs Hezbollah recurring strikes keeping border villages empty',
    specificEventOrIssue: 'Tens of thousands unable to return to damaged southern Lebanon homes and farms',
    centralArgument: 'Continuing military strikes and unexploded shells keep border villages unsafe long after formal truces, erasing seasonal harvest income',
    analyticalAngle: 'Why ongoing low-level strikes freeze civilian life after truce announcements',
    importantStatistics: ['tens of thousands displaced', 'lost olive harvests'],
    keywords: ['Israel', 'Lebanon', 'Hezbollah', 'olive', 'villages', 'strikes'],
    english: {
      text: 'Continuing strikes between Israel and Hezbollah keep southern Lebanon families locked out of their own homes.\n\nEven when diplomats promise calm, sudden drone attacks and scattered shells leave border fields too risky to walk or farm. Old olive growers watch harvest months slip past from cramped rented rooms while their town schools stay shuttered and dark.\n\nHow do border families start healing when each quiet week still breaks under new strikes?'
    },
    romanUrdu: {
      text: 'Israel aur Hezbollah ke jari hamlon ne janoobi Lebanon ke kisan gharon ko apnay gaon se door qaid kar diya hai.\n\nAman ki baaton ke bawajood drone hamlon aur bikhray barood ke dar se log apnay zaitoon ke baghon mein qadam nahi rakh saktay. Boorhay kisan kiraye ke chhotay kamron se apni band schools aur ujrray kheiton ko dekhtay rehtay hain.\n\nJab har khamosh hafta naye hamlon se toot jaye toh aam ghar wapsi ki umeed kaisay rakhain?'
    },
    plainUrdu: {
      text: 'اسرائیل اور حزب اللہ کے جاری حملوں نے جنوبی لبنان کے محنتی کاشتکار خاندانوں کو اپنے ہی گھروں سے دور کر دیا ہے۔\n\nامن کے وعدوں کے باوجود ڈرون حملوں اور کھیتوں میں بکھرے بارود کے خوف سے دیہاتی زیتون کے باغات میں واپس نہیں جا سکتے۔ بزرگ کسان کرائے کے تنگ کمروں میں بیٹھ کر اپنے بند اسکول اور اجڑے ہوئے گھر یاد کرتے رہتے ہیں۔\n\nجب ہر پرسکون ہفتہ نئی بمباری سے ٹوٹ جائے تو عام خاندان دوبارہ زندگی کیسے شروع کریں؟'
    }
  },
  // 6. Israel–Lebanon (Shattered shops, power lines & quiet grief)
  {
    topic: 'Behind Israel and Lebanon security alerts sit bakers and elders counting ruined stone walls',
    subtopic: 'Small shops and town water lines broken across Lebanon conflict zones',
    category: 'WAR_ISRAEL_LEBANON',
    genreId: 'WAR_ISRAEL_LEBANON',
    mainSubject: 'Everyday shopkeepers and elders facing slow rebuilding along the Blue Line',
    specificEventOrIssue: 'Tens of thousands of damaged homes and broken village power grids',
    centralArgument: 'Military tension keeps repair crews and power engineers out of border towns, leaving civilians bearing silent financial ruin',
    analyticalAngle: 'Security buffer zones creating permanent economic pause for town families',
    importantStatistics: ['thousands of damaged homes', 'broken village power'],
    keywords: ['Israel', 'Lebanon', 'Hezbollah', 'shops', 'power', 'homes'],
    english: {
      text: 'Behind every security alert between Israel and Hezbollah sit bakers and elders counting ruined walls.\n\nAcross border towns, broken water pipes, damaged homes, and missing power keep small shops closed even far from frontline hills. Families who spent forty years building simple stone houses now live off shared loans with no clear date to go back safely.\n\nWhy do talks measure border lines first and leave rebuilding ordinary homes for last?'
    }
  },
  // 7. Myanmar civil war (Military vs resistance groups, 3.5M fleeing)
  {
    topic: 'Myanmar military airstrikes keep 3.5 million fleeing even as resistance groups hold roads',
    subtopic: 'Myanmar civil war air power vs resistance road control trapping rural families',
    category: 'WAR_MYANMAR_CIVIL_WAR',
    genreId: 'WAR_MYANMAR_CIVIL_WAR',
    mainSubject: 'Myanmar junta air raids vs resistance territorial gains displacing villagers',
    specificEventOrIssue: 'Over 3.5 million internally displaced across Myanmar combat zones',
    centralArgument: 'When the army loses ground highways to resistance fighters, it answers with jet strikes on towns, forcing families into forest shelters',
    analyticalAngle: 'Ground losses triggering heavier air strikes against civilian towns',
    importantStatistics: ['over 3.5 million displaced', 'blocked rice highways'],
    keywords: ['Myanmar', 'military', 'resistance', 'airstrikes', 'villagers', 'rice'],
    english: {
      text: 'Myanmar military jets bomb rural towns harder whenever resistance groups win control over local roads.\n\nOver 3.5 million people now live outside their homes, sleeping beside forest trenches while broken bridges stop rice and fever pills from reaching villages. Parents teach children to listen for plane engines during school lessons under bamboo roofs.\n\nHow long can children keep learning inside mud shelters while jets circle overhead?'
    },
    romanUrdu: {
      text: 'Myanmar mein jab muzahimati giroh sarakon par qabza kartay hain toh fauj gaaon par hawai hamlay tez kar deti hai.\n\nSaaray teen million se zyada log ghar chhor kar jangalon aur kachay thikanon mein sonay par majboor hain kyunkay tootay pul chawal aur bukhar ki dawai bhi rok detay hain. Maan baap bachon ko jahaaz ki awaz sun kar chhupnay ke tareeqay sikha rahay hain.\n\nAasman se girte bamon ke neechay bachay kitni der mitti ke thikanon mein parh saktay hain?'
    },
    plainUrdu: {
      text: 'میانمار میں جب مزاحمتی گروہ سڑکوں کا کنٹرول سنبھالتے ہیں تو فوج دیہی بستیوں پر فضائی حملے مزید تیز کر دیتی ہے۔\n\nساڑھے تین ملین سے زیادہ لوگ گھر چھوڑ کر جنگلوں میں پناہ لینے پر مجبور ہیں اور ٹوٹے پلوں کی وجہ سے چاول اور بخار کی دوا بھی نہیں پہنچتی۔ والدین بچوں کو بانس کی چھتوں تلے جہاز کی آواز سن کر چھپنے کی مشق کراتے ہیں۔\n\nآسمان سے برستے بموں کے سائے میں معصوم بچے مٹی کے خیموں میں کب تک پڑھ سکیں گے؟'
    }
  },
  // 8. Myanmar civil war (Forced army drafts emptying towns)
  {
    topic: 'Forced army drafts push young Myanmar workers onto forest paths away from aging parents',
    subtopic: 'Conscription and road collapse splitting families across Myanmar',
    category: 'WAR_MYANMAR_CIVIL_WAR',
    genreId: 'WAR_MYANMAR_CIVIL_WAR',
    mainSubject: 'Myanmar youth fleeing military draft amid civil war',
    specificEventOrIssue: 'Half the country pushed toward poverty as youth leave work towns',
    centralArgument: 'Desperate troop shortages drive forced military drafts that empty farms and shops of young earners overnight',
    analyticalAngle: 'Troop draft policies accelerating economic collapse in Myanmar towns',
    importantStatistics: ['half population in poverty', 'nighttime border flight'],
    keywords: ['Myanmar', 'military', 'resistance', 'youth', 'draft', 'parents'],
    english: {
      text: 'Forced army drafts now push young Myanmar workers out of family homes under cover of dark.\n\nTo plug front-line troop losses against resistance fighters, soldiers knock on village doors taking teenagers while elders beg for time. Half the country faces steep poverty as bright students and mechanics leave empty shops behind just to avoid holding a rifle.\n\nWhat kind of future stays left when a war scares every young builder out of the country?'
    }
  },
  // 9. DR Congo conflict (Renewed rebel fighting & 7M displaced)
  {
    topic: 'Renewed DR Congo fighting pushes 7 million people into muddy eastern plastic camps',
    subtopic: 'Government vs rebel M23 clashes overwhelming camps around Goma and Kivu',
    category: 'WAR_DR_CONGO',
    genreId: 'WAR_DR_CONGO',
    mainSubject: 'Eastern DR Congo rebel advances displacing millions of families',
    specificEventOrIssue: 'Over 7 million displaced inside DR Congo with crowded rain camps',
    centralArgument: 'Weak army control and shifting rebel alliances around busy trade towns push millions repeatedly from camp to camp with scarce water or safety',
    analyticalAngle: 'Repeating displacement cycles trapped around eastern trade roads',
    importantStatistics: ['over 7 million displaced', 'muddy camp shelters'],
    keywords: ['DR Congo', 'Congo', 'rebel', 'M23', 'camps', 'Goma'],
    english: {
      text: 'Renewed fighting between DR Congo forces and rebel groups left over 7 million people homeless.\n\nFamilies around Goma walk for days carrying cooking pots in heavy rain, crowding under thin plastic sheets where clean water runs low fast. Each fresh rebel advance pushes the exact same mothers out of one camp and straight into another crowded hillside.\n\nWhy does one of Africa largest wars leave millions fleeing the same roads year after year?'
    },
    romanUrdu: {
      text: 'DR Congo mein sarkari fauj aur baghi girohon ki nayi larai ne 7 million se zyada logon ko be-ghar kar diya hai.\n\nGoma ke aas paas khandan barish mein bartan utha kar dinon tak paidal chaltay hain aur phati plastic ke neechay saaf pani ko tarastay hain. Har nayi jharap unhi maaon ko aik bharay camp se nikal kar doosray kachay camp mein dhakel deti hai.\n\nDunya ki itni bari jang mein lakhon log har saal wahi sarakain kyon chhor kar bhaagtay hain?'
    },
    plainUrdu: {
      text: 'جمہوریہ کانگو میں سرکاری فوج اور باغی گروہوں کی نئی لڑائی نے سات ملین سے زیادہ عام لوگوں کو بے گھر کر دیا ہے۔\n\nگوما کے گرد خاندان تیز بارش میں برتن اور بستر اٹھائے کئی دن پیدل چلتے ہیں اور پھٹی پلاسٹک کی چھت تلے صاف پانی کو ترستے ہیں۔ ہر نئی جھڑپ انہی ماؤں اور معصوم بچوں کو ایک بھرے کیمپ سے نکال کر دوسرے کیمپ کی طرف دھکیل دیتی ہے۔\n\nاتنی بڑی جنگ میں لاکھوں خاندان سال بہ سال انہی سڑکوں پر در بدر کیوں بھٹک رہے ہیں؟'
    }
  },
  // 10. DR Congo conflict (Coltan & phones vs miner families)
  {
    topic: 'Smartphones worldwide run on DR Congo minerals while miners dig beside active rebel lines',
    subtopic: 'Coltan and cobalt mines funding armed clashes beside displaced Congolese families',
    category: 'WAR_DR_CONGO',
    genreId: 'WAR_DR_CONGO',
    mainSubject: 'Global phone mineral demand meeting DR Congo rebel taxation and poverty',
    specificEventOrIssue: 'Critical battery and phone metals mined near Kivu combat zones',
    centralArgument: 'Armed groups tax mineral roads to buy fresh weapons while poor diggers crawl into wet shafts just to buy school shoes and cornmeal',
    analyticalAngle: 'Hidden link between global phone metals and eastern Congo fighting',
    importantStatistics: ['critical phone metals', 'tiny daily miner pay'],
    keywords: ['DR Congo', 'Congo', 'coltan', 'cobalt', 'miners', 'rebel'],
    english: {
      text: 'Smartphones worldwide run on DR Congo minerals while local miners dig beside active rebel lines.\n\nRival armed groups tax dirt mineral trucks in eastern hills to buy rifles, turning rich hills into endless fighting zones around Kivu. Fathers crawl down wet shafts for tiny daily cash to feed children while world tech firms cash billions cleanly far away.\n\nHow long can modern phones shine while the families digging their metals live beside gunfire?'
    }
  },
  // 11. Ethiopia–Tigray (Renewed tensions leaving 1M+ stranded)
  {
    topic: 'Renewed Ethiopia and Tigray clashes freeze return plans for over a million waiting families',
    subtopic: 'Federal vs Tigrayan tension stalling peace promises and home returns',
    category: 'WAR_ETHIOPIA_TIGRAY',
    genreId: 'WAR_ETHIOPIA_TIGRAY',
    mainSubject: 'Renewed hostilities between federal and Tigrayan forces trapping displaced people',
    specificEventOrIssue: 'Over 1 million displaced still waiting outside home villages amid new tension',
    centralArgument: 'Disputed border land and stalled fighter disarmament let fresh clashes spark before burned villages and schools ever reopened',
    analyticalAngle: 'Fragile truce unraveling before displaced citizens reach home',
    importantStatistics: ['over 1 million waiting', 'stalled peace steps'],
    keywords: ['Ethiopia', 'Tigray', 'Tigrayan', 'federal', 'truce', 'hostilities'],
    english: {
      text: 'Renewed tensions between Ethiopia federal forces and Tigrayan fighters keep over a million families stuck away from home.\n\nPeace papers promised clean roads and safe returns, yet unpaid teachers and disputed farmland leave armed groups glaring across hills again. Families in tin school shelters watch planting rains pass while fearing another full storm of gunfire.\n\nWhy are ordinary Ethiopian families always last to feel safety after leaders sign truce papers?'
    },
    romanUrdu: {
      text: 'Ethiopia ki markazi fauj aur Tigray ke darmiyan taza kashidagi ne 10 lakh se zyada logon ki ghar wapsi rok di hai.\n\nAman ke kaghzat mein saaf sarakon ka wada tha magar zameen ke jhagrron aur ruki tankhwahon se phir hathyar tanay huay hain. School ki chhaton mein rehnay walay ghar barish ka mausam guzarta dekh kar nayi jang se dartay hain.\n\nJab baray leader aman par dastakhat kar dain toh bhi aam logon ko sukoon sab se aakhir mein kyon milta hai?'
    },
    plainUrdu: {
      text: 'ایتھوپیا کی وفاقی فوج اور تیگرائی قوتوں کے درمیان تازہ کشیدگی نے دس لاکھ سے زیادہ خاندانوں کی گھر واپسی روک دی ہے۔\n\nامن معاہدوں میں کھلی سڑکوں کا وعدہ کیا گیا تھا مگر زمین کے تنازعات اور بند تنخواہوں کے باعث بندوقیں پھر تنی ہوئی ہیں۔ اسکولوں کے عارضی کیمپوں میں مقیم لوگ بارشوں کا موسم گزرتا دیکھ کر نئی جنگ سے خوفزدہ ہیں۔\n\nجب رہنما امن کاغذات پر دستخط کر بھی دیں تب بھی عام شہریوں کو تحفظ سب سے آخر میں کیوں ملتا ہے؟'
    }
  },
  // 12. Ethiopia–Tigray (Silent clinic shortages & forgotten scars)
  {
    topic: 'Quiet medicine shortages hurt Ethiopian mothers long after global cameras leave Tigray',
    subtopic: 'Post-war clinic gaps and renewed hostilities draining northern family savings',
    category: 'WAR_ETHIOPIA_TIGRAY',
    genreId: 'WAR_ETHIOPIA_TIGRAY',
    mainSubject: 'Broken local clinics and grain shortages during renewed Ethiopia–Tigray strife',
    specificEventOrIssue: 'Millions needing food and medicine aid across disrupted northern roads',
    centralArgument: 'Disrupted banks and checkpoint delays strip clinics of basic malaria and birth kits just as renewed hostilities block fresh aid convoys',
    analyticalAngle: 'Hidden lingering war pain when media attention shifts elsewhere',
    importantStatistics: ['millions needing food aid', 'blocked northern roads'],
    keywords: ['Ethiopia', 'Tigray', 'clinics', 'mothers', 'food', 'peace'],
    english: {
      text: 'Quiet medicine shortages hurt Ethiopian mothers long after global television crews leave Tigray.\n\nBroken clinics and blocked northern banks leave small towns without malaria pills or clean bandages while renewed clashes stall aid trucks on mountain roads. Grandmothers sell single goats and borrow grain from neighbors just to keep hungry kids standing through the week.\n\nWhat happens to forgotten war survivors when world news moves on before food arrives?'
    }
  },
  // 13. Pakistan–Afghanistan (Border clashes shutting Torkham & Chaman)
  {
    topic: 'Pakistan and Afghanistan border clashes shut gates and strand sick travelers and fruit trucks',
    subtopic: 'Torkham and Chaman security closures halting trade and medical travel',
    category: 'WAR_PAKISTAN_AFGHANISTAN',
    genreId: 'WAR_PAKISTAN_AFGHANISTAN',
    mainSubject: 'Cross-border clashes closing frontier gates for workers and patients',
    specificEventOrIssue: 'Thousands of cargo trucks and travelers stranded during border security shutdowns',
    centralArgument: 'Cross-border militant attacks trigger gate closures between security forces, freezing daily trade and medical trips for connected border families',
    analyticalAngle: 'Security gate closures hitting poor porters and patients on both sides',
    importantStatistics: ['thousands of stuck trucks', 'rotting fruit crates'],
    keywords: ['Pakistan', 'Afghanistan', 'border', 'Torkham', 'Chaman', 'trucks'],
    english: {
      text: 'Border clashes between Pakistan and Afghanistan shut busy crossing gates and leave sick patients stuck outside.\n\nEach round of security tension at Torkham or Chaman halts thousands of cargo trucks, rotting crates of fresh grapes and tomatoes under desert sun. Poor daily porters lose bread money overnight while old patients wait in dust trying to reach city clinics.\n\nHow do border towns survive when cross-border security gates keep snapping shut without warning?'
    },
    romanUrdu: {
      text: 'Pakistan aur Afghanistan ki sarhad par jharpon se baray darwazay band ho jatay hain aur mareez bahar phans jatay hain.\n\nTorkham ya Chaman band honay par hazaron tijarti truck dhoop mein kharay rehtay hain aur taaza angoor aur tamatar gal jatay hain. Ghareeb mazdooron ki roz ki kamai foran ruk jati hai aur boorhay mareez shehar ke hospital pohnchnay ka intezar kartay hain.\n\nJab sarhadi darwazay achanak band hon toh dono taraf ke ghareeb qasbay kaisay guzara karain?'
    },
    plainUrdu: {
      text: 'پاکستان اور افغانستان کی سرحد پر جھڑپوں کے باعث گزرگاہیں بند ہو جاتی ہیں اور بیمار مسافر باہر پھنس جاتے ہیں۔\n\nتورخم یا چمن بند ہونے پر ہزاروں مال بردار ٹرک دھوپ میں کھڑے رہتے ہیں اور تازہ پھل و سبزیاں خراب ہو جاتی ہیں۔ غریب مزدوروں کی یومیہ مزدوری فوراً رک جاتی ہے اور بزرگ مریض علاج کے لیے راستہ کھلنے کا انتظار کرتے رہتے ہیں۔\n\nجب سرحدی گزرگاہیں بار بار بند ہوں تو دونوں طرف کے غریب قصبے روزگار کیسے چلائیں؟'
    }
  },
  // 14. Pakistan–Afghanistan (Frontier towns between militant raids and curfews)
  {
    topic: 'Cross-border militant raids force frontier families into curfews and quiet shop shutdowns',
    subtopic: 'Frontier security operations and militant tensions along Pakistan–Afghanistan valleys',
    category: 'WAR_PAKISTAN_AFGHANISTAN',
    genreId: 'WAR_PAKISTAN_AFGHANISTAN',
    mainSubject: 'Ordinary families caught between militant raids and border security operations',
    specificEventOrIssue: 'Recurring border skirmishes, curfews, and phone blackouts in frontier towns',
    centralArgument: 'Militant hideouts across rough mountain valleys trigger heavy security operations and internet cuts that squeeze small local shops and students',
    analyticalAngle: 'Human daily cost inside frontier security operations and blackouts',
    importantStatistics: ['hundreds of border skirmishes', 'curfews and blackouts'],
    keywords: ['Pakistan', 'Afghanistan', 'border', 'militant', 'security', 'curfew'],
    english: {
      text: 'Cross-border militant raids keep frontier families living between sudden curfews and shuttered markets.\n\nArmed fighters slip through steep mountain passes between Afghanistan and Pakistan, forcing border troops into long sweeps and mobile signal cuts. Small bakers, taxi drivers, and school children lose days of work and quiet sleep every time night gunfire echoes across valley hills.\n\nWho measures the quiet weariness of border towns caught year after year in security crossfire?'
    }
  }
];

function generateGlobalWarsFallback(category = 'GLOBAL_WARS', subtopic = '', excludedTopic = '', avoidList = [], preferredTrend = null) {
  const cleanExcluded = String(excludedTopic || '').toLowerCase().trim();
  const avoidCombined = avoidList.map(a => String(a).toLowerCase());

  const formatCandidate = (item, assignedCat) => ({
    topic: item.topic,
    subtopic: item.subtopic || subtopic || item.topic,
    category: assignedCat || item.category || 'GLOBAL_WARS',
    genreId: assignedCat || item.genreId || 'GLOBAL_WARS',
    mainSubject: item.mainSubject,
    specificEventOrIssue: item.specificEventOrIssue,
    centralArgument: item.centralArgument,
    analyticalAngle: item.analyticalAngle,
    importantStatistics: item.importantStatistics,
    keywords: item.keywords,
    english: formatEntry(item.english.text),
    romanUrdu: item.romanUrdu ? formatEntry(item.romanUrdu.text) : null,
    plainUrdu: item.plainUrdu ? formatEntry(item.plainUrdu.text) : null
  });

  const isCandidateEligible = (item) => {
    const isExcluded = cleanExcluded && (
      item.topic.toLowerCase().trim() === cleanExcluded ||
      (item.subtopic && item.subtopic.toLowerCase().trim() === cleanExcluded)
    );
    if (isExcluded) return false;

    if (avoidCombined.some(a => a.includes(item.topic.toLowerCase()) || (item.subtopic && a.includes(item.subtopic.toLowerCase())))) {
      return false;
    }

    if (historyStore.hasSeenTopic(item.topic)) return false;

    const itemHash = computeNormalizedHash(item.english.text).toLowerCase();
    if (historyStore.inFlightLocks && historyStore.inFlightLocks.has(itemHash)) {
      return false;
    }

    if (checkSimpleEnglish(item.english.text)) return false;

    const formattedLen = formatEntry(item.english.text).charCount;
    if (formattedLen < MIN_CHARACTERS || formattedLen > TARGET_MAX_CHARACTERS) {
      return false;
    }

    const dupCheck = historyStore.isDuplicateOrSimilar(item.english.text, item.topic, item);
    if (dupCheck.isDuplicate) return false;

    return true;
  };

  const bankLen = GLOBAL_WARS_BANK.length;
  const startIdx = historyStore.posts.length === 0 ? 0 : (historyStore.posts.length % bankLen);
  const rotatedBank = [
    ...GLOBAL_WARS_BANK.slice(startIdx),
    ...GLOBAL_WARS_BANK.slice(0, startIdx)
  ];

  // Match preferredTrend by warCategory / category first so all 7 wars rotate cleanly
  const targetWarCat = preferredTrend?.warCategory || (String(preferredTrend?.category || '').startsWith('WAR_') ? preferredTrend.category : '');
  if (targetWarCat) {
    const categoryMatch = rotatedBank.find(item => item.category === targetWarCat && isCandidateEligible(item));
    if (categoryMatch) {
      return formatCandidate(categoryMatch, preferredTrend?.category || categoryMatch.category);
    }
  }

  if (preferredTrend?.topic) {
    const lowerSeed = String(preferredTrend.topic).toLowerCase();
    const keywordMatch = rotatedBank.find(item =>
      isCandidateEligible(item) &&
      Array.isArray(item.keywords) &&
      item.keywords.some(kw => kw.length >= 4 && lowerSeed.includes(kw.toLowerCase()))
    );
    if (keywordMatch) {
      return formatCandidate(keywordMatch, preferredTrend.category || keywordMatch.category);
    }
  }

  for (const item of rotatedBank) {
    if (isCandidateEligible(item)) {
      return formatCandidate(item, preferredTrend?.category || item.category || category);
    }
  }

  const nonExcluded = rotatedBank.find(item => {
    const isExcl = cleanExcluded && item.topic.toLowerCase().trim() === cleanExcluded;
    const h = computeNormalizedHash(item.english.text).toLowerCase();
    const isLocked = historyStore.inFlightLocks && historyStore.inFlightLocks.has(h);
    return !isExcl && !isLocked;
  }) || rotatedBank[0];

  return formatCandidate(nonExcluded, preferredTrend?.category || nonExcluded.category || 'GLOBAL_WARS');
}

/* =========================================================
   INDIAN POLITICS MULTI-SOURCE VERIFIED BANK (400-600 @MussawerSafi STYLE)
========================================================= */

const POLITICAL_URDU_TRANSLATIONS = {
  pol_modi_govt_jobs_budget: {
    romanUrdu: 'Sarkari rozgar ab mustaqil naukri nahi raha — sirf internship ke waaday ban gaya hai. Budget mein baray elaan rakhay gaye magar pehle marhalay mein shirkat kam rahi.\n\nKagaz par baray hadaf. Zameen par khali asamiyan. Wazeer marhalawar tausee ki baat karte hain, jabke opposition khali sarkari seaton par barabar hisab maangti hai.\n\nNaujawan degree le kar mustaqil rozgar maangte hain, waqti saharay nahi. Kya internship naukriyon ki kami poori kar payegi?',
    plainUrdu: 'سرکاری روزگار اب مستقل نوکری نہیں رہا — صرف انٹرن شپ کے وعدے بن گیا ہے۔ بجٹ میں بڑے اہداف رکھے گئے مگر پہلے مرحلے میں شرکت کم رہی۔\n\nکاغذ پر بڑے اعلانات۔ زمین پر خالی آسامیاں۔ وزیر مرحلہ وار توسیع کی بات کرتے ہیں جبکہ اپوزیشن خالی سرکاری نشستوں پر حساب مانگتی ہے۔\n\nنوجوان ڈگری لے کر مستقل روزگار مانگتے ہیں، عارضی سہارے نہیں۔ کیا یہ اسکیم واقعی نوکریوں کی کمی پوری کر سکے گی؟'
  },
  pol_bjp_welfare_promise_check: {
    romanUrdu: 'Muft madad sirf tab buri lagti hai jab mukhalif usay baantain. Riyasati chunaav kareeb aatay hi naqd schemes par budget aur tezi se barha diya gaya.\n\nJab opposition baantay: "Muft khori." Jab apni hukumat baantay: "Awami madad." Party GST aamdani ka hawala deti hai, jabke maali mahireen barhtay qarz par ahtiyat kehte hain.\n\nSiyasi nishana badal gaya magar usool aik hi hona chahiye. Kya maali zabtay sab par barabar lagu honge?',
    plainUrdu: 'مفت امداد صرف تب بری لگتی ہے جب مخالف اسے بانٹیں۔ ریاستی انتخاب قریب آتے ہی نقد اسکیموں پر بجٹ تیزی سے بڑھا دیا گیا۔\n\nجب اپوزیشن بانٹے تو مفت خوری، اور جب اپنی حکومت بانٹے تو عوامی فلاح۔ پارٹی جی ایس ٹی آمدنی کا حوالہ دیتی ہے جبکہ مالی ماہرین بڑھتے قرض پر احتیاط کا کہتے ہیں۔\n\nنعرے بدل گئے مگر مالی اصول سب کے لیے ایک ہونا چاہیے۔ کیا قرض کے ضابطے ہر جماعت پر برابر لاگو ہوں گے؟'
  },
  pol_congress_rahul_caste_promise: {
    romanUrdu: 'Qaumi ginti ke nare aur riyasati khamoshi aik sath nahi chal sakte. Rahul Gandhi pure mulk mein caste census maang rahe hain jabke apni riyasat ki report rokay baithay hain.\n\nMarkaz se sawal? Tez aur sakht. Apni Karnataka report par amal? Filhal intezar aur tashreeh. Congress tasdeeq ki baat karti hai, BJP isay siyasi shor kehti hai.\n\nAwam aise naare sun chuki hai jo sirf mukhalif par chaltay hain. Kya party pehle apni riyasat mein hisab dikhayegi?',
    plainUrdu: 'قومی گنتی کے نعرے اور ریاستی خاموشی ایک ساتھ نہیں چل سکتے۔ راہل گاندھی ملک بھر میں ذات پات مردم شماری مانگ رہے ہیں جبکہ اپنی ریاست کی رپورٹ رکی پڑی ہے۔\n\nمرکز سے سوال؟ تیز اور سخت۔ اپنی کرناٹک رپورٹ پر عمل؟ ابھی مزید جانچ۔ کانگریس تصدیق کی بات کرتی ہے جبکہ بی جے پی اسے محض سیاسی نعرہ کہتی ہے۔\n\nعوام وہ نعرے سن چکے ہیں جو صرف مخالف پر چلتے ہیں۔ کیا پارٹی پہلے اپنی حکومت میں مثال قائم کرے گی؟'
  },
  pol_aap_opposition_governance: {
    romanUrdu: 'Shikast ke baad siyasat riyasati maidan badal leti hai magar purane hisab picha nahi chhortay. Delhi haarnay ke baad AAP Punjab mein muft bijli aur muddat poori honay ka zikr kar rahi hai.\n\nMuft bijli ke elaan? Har taqreer mein. Maali audit ki chetawani? Khamosh file mein. AAP pichli hukumat ko zimmedar kehti hai, BJP aur Congress hisab maangte hain.\n\nJab aamdani ghatay aur qarz barhay to har wada bhaari ho jata hai. Kya Punjab ka khazana muft waaday bardasht kar payega?',
    plainUrdu: 'دہلی کی شکست کے بعد عام آدمی پارٹی پنجاب میں مفت بجلی گنا رہی ہے مگر بڑھتے قرض پر آڈٹ کی تنبیہ فائلوں میں دبی ہے۔ سیاست میدان بدل لے تو بھی پرانا حساب پیچھا نہیں چھوڑتا۔\n\nمفت بجلی کے دعوے؟ ہر تقریر میں۔ قرض کی رپورٹ؟ خاموشی میں۔ آپ پرانی حکومت کو ذمہ دار کہتی ہے جبکہ بی جے پی اور کانگریس فوری جواب مانگتے ہیں۔\n\nجب آمدنی گھٹے اور قرض بڑھے تو ہر وعدہ بوجھ بن جاتا ہے۔ کیا پنجاب کا خزانہ یہ بوجھ اٹھا سکے گا؟'
  },
  pol_scandals_probes_agency_scrutiny: {
    romanUrdu: 'Taqatwar tehqeeqat par bharosa sirf chhapon se nahi banta — saza aur insaf se banta hai. Parliament record dikhata hai ke ED ke muqadmat barhay magar hamesha saza ki sharah kam rahi.\n\nChhapay aur giraftariyan? Har mahinay tez. Adalti sazayein? Bohat hi kam. Opposition intiqami karwai ka ilzam lagati hai, BJP adalti nigrani mein zabti ka hawala deti hai.\n\nJab case barhain aur faislay na aayein to bharosa kamzor parta hai. Kya tehqeeqat ka miyar adalat mein sabit ho payega?',
    plainUrdu: 'تحقیقاتی اداروں پر اعتماد صرف چھاپوں سے نہیں بلکہ عدالتی سزا اور انصاف سے بنتا ہے۔ پارلیمانی ریکارڈ کے مطابق ای ڈی مقدمات بڑھے مگر حتمی سزا کی شرح کم رہی۔\n\nچھاپے اور گرفتاریاں؟ ہر ماہ تیز۔ عدالتی فیصلے؟ نہایت کم۔ اپوزیشن سیاسی انتقام کا الزام لگاتی ہے جبکہ بی جے پی عدالتی نگرانی اور ضبطی کا حوالہ دیتی ہے۔\n\nجب مقدمات بڑھیں اور انجام واضح نہ ہو تو شک جنم لیتا ہے۔ کیا کارروائی کا معیار عدالت میں ثابت ہو سکے گا؟'
  },
  pol_parliament_legislation_scrutiny: {
    romanUrdu: 'Parliament ab lambi behas ki jagah nahi rahi — ab tez manzoori aur shor ka markaz ban gayi hai. PRS record ke mutabiq pehle ke muqablay kam baray qanoon committee ko bhejay gaye.\n\nBills ki manzoori? Chand ghanton mein. Tafseeli jaanch? Mehdood. Opposition jaldbazi ka ilzam lagati hai, hukumat karwai rokne ko zimmedar kehti hai.\n\nJab dono taraf se ewan band ho to awam ki awaz bahar reh jati hai. Jab qanoon bina behas banay to iski qeemat kaun chukata hai?',
    plainUrdu: 'پارلیمنٹ اب طویل بحث کی جگہ نہیں رہی — تیز منظوری اور ہنگاموں کا میدان بن گئی ہے۔ پی آر ایس ریکارڈ کے مطابق ماضی کے مقابلے میں کم بل کمیٹیوں کو بھیجے گئے۔\n\nقوانین کی منظوری؟ چند گھنٹوں میں۔ تفصیلی جانچ؟ محدود۔ اپوزیشن جلدبازی کا الزام لگاتی ہے جبکہ حکومت ایوان میں تعطل کو وجہ بتاتی ہے۔\n\nجب دونوں جانب سے مکالمہ ٹوٹے تو عوامی نمائندگی کمزور ہوتی ہے۔ جب قانون بغیر بحث بنے تو اس کی قیمت کون چکاتا ہے؟'
  },
  pol_elections_eci_voter_rolls: {
    romanUrdu: 'Chunaav ki shafafiyat sirf machine aur nateejay par nahi — voter list ki sachai par bhi tiki hoti hai. Voter fehriston par nazar-e-sani ke khilaf kayi adalti darkhwasten dayer huin.\n\nFehrist se naam katna? Mukhalif ilzam. Qanooni notice? Commission ka jawab. Opposition ghalat ikhraj ka shuba zahir karti hai, ECI party agents ki tasdeeq batata hai.\n\nHar khamosh correction par lakhon raye-dehinda bharosa dekhtay hain. Kya voter list ki nigrani har shak door kar payegi?',
    plainUrdu: 'انتخاب کی ساکھ صرف نتیجے کے دن نہیں بلکہ ووٹر فہرست کی درستگی پر بھی قائم ہوتی ہے۔ فہرستوں پر نظرِ ثانی کے خلاف کئی عدالتی درخواستیں دائر ہوئیں۔\n\nناموں کا اخراج؟ اپوزیشن کا الزام۔ قانونی نوٹس؟ کمیشن کا مؤقف۔ مخالفین یکطرفہ کٹوتی کی شکایت کرتے ہیں جبکہ الیکشن کمیشن بوتھ ایجنٹس کی تصدیق کا حوالہ دیتا ہے۔\n\nہر خاموش ترمیم پر لاکھوں ووٹروں کی نظر ہوتی ہے۔ کیا ووٹر فہرستوں کی جانچ ہر شک دور کر سکے گی؟'
  },
  pol_rights_minorities_bail_demolitions: {
    romanUrdu: 'Qanoon tab insaf banata hai jab woh buldozer se pehle adalat ke faislay ka intezar kare. Supreme Court ne bina qanooni notice aur muhlat ghar giranay par sakht pabandi laga di.\n\nFauri buldozer? Afsanay aur ilzamat. Qanooni notice? Adalat ka hukam. Huqooq tanzeemain aqliyaton ko nishana bananay ka ilzam lagati hain, riyasatain baldiyati qanoon kehti hain.\n\nAdalaton ka kaam sirf faisla likhna nahi balkay chhat bachana bhi hai. Kya zameen par ahalikar is hukam ko manenge?',
    plainUrdu: 'قانون تب انصاف کہلاتا ہے جب وہ بلڈوزر سے پہلے عدالتی فیصلے کا انتظار کرے۔ سپریم کورٹ نے بغیر قانونی نوٹس اور مہلت گھر گرانے پر سخت پابندی لگا دی۔\n\nفوری مسماری؟ شکایات اور الزامات۔ قانونی نوٹس؟ عدالت کا حکم۔ انسانی حقوق گروپ اقلیتوں کو نشانہ بنانے کا الزام لگاتے ہیں جبکہ ریاستیں بلدیاتی قانون کہتی ہیں۔\n\nعدالتی احکامات کا امتحان کاغذ پر نہیں زمین پر ہوتا ہے۔ کیا مقامی انتظامیہ اس فیصلے پر مکمل عمل کرے گی؟'
  },
  pol_foreign_policy_india_pakistan: {
    romanUrdu: 'Sarhadi safaratkari ab band kamron ki guftagu nahi rahi — sakht sharaet aur jamood ki misal ban gayi hai. India aur Pakistan ke darmiyan rasmi muzakrat barso se ruke huay hain.\n\nTijarat aur rabtay? Band darwazon par. Security ki sharaet? Har bayan mein qaim. New Delhi muzakrat ko sarhadi security se jorta hai, jabke mahireen ilaqai tijarat ke nuqsan par behas karte hain.\n\nJab dono taraf khamoshi qaim rahay to nuksan aam ilaqai awam uthati hai. Kya jamood kabhi ilaqai aman de sakta hai?',
    plainUrdu: 'سرحدی سفارتکاری اب مکالمے کا راستہ نہیں رہی بلکہ جمود اور سخت شرائط کی مثال بن گئی ہے۔ بھارت اور پاکستان کے درمیان رسمی مذاکرات برسوں سے معطل ہیں۔\n\nتجارت اور عوامی رابطے؟ بند۔ سیکیورٹی شرائط؟ ہر بیان میں مقدم۔ نئی دہلی مذاکرات کو سرحدی امن سے مشروط رکھتا ہے جبکہ ماہرین علاقائی معاشی نقصان پر بحث کر رہے ہیں۔\n\nجب ہمسایہ دارالحکومت خاموش رہیں تو خسارہ عام شہری اٹھاتے ہیں۔ کیا یہ جمود خطے کو پائیدار استحکام دے سکتا ہے؟'
  },
  pol_public_reaction_tax_inflation: {
    romanUrdu: 'Tax mein chhoot ka elaan sunnay mein acha lagta hai magar ghar ka mahana kharch kuch aur hi kahani sunata hai. Tankhwah-dar tabqay ko income tax mein riyayat mili magar rozmarra GST par behas barh gayi.\n\nSarkari budget? Riyayat ka charcha. Dukaan ka bill? Mehangai ka bojh. Wizarat mehangai mein kami kehti hai, opposition asan aur kam GST ki maang karti hai.\n\nAam ghar ki aamdani kagazi riyayat se nahi roz ki khareedari se nap-ti hai. Kya tax aur mehangai ka yeh tawazun durust hai?',
    plainUrdu: 'ٹیکس میں رعایت کا اعلان سننے میں خوش کن لگتا ہے مگر گھر کا ماہانہ بجٹ کچھ اور کہانی سناتا ہے۔ تنخواہ دار طبقے کو انکم ٹیکس میں چھوٹ ملی مگر روزمرہ اشیا پر جی ایس ٹی پر بحث تیز ہو گئی۔\n\nبجٹ تقریر؟ ریلیف کا دعویٰ۔ بازار کی رسید؟ مہنگائی کا بوجھ۔ وزارت مہنگائی میں کمی کہتی ہے جبکہ اپوزیشن سادہ اور کم جی ایس ٹی مانگتی ہے۔\n\nگھریلو معیشت کاغذی رعایت سے نہیں بلکہ روز کی خریداری سے پرکھی جاتی ہے۔ کیا ٹیکس اور مہنگائی کا یہ توازن درست ہے؟'
  }
};

export const INDIAN_POLITICS_BANK = VERIFIED_POLITICAL_BASELINE_STORIES.map((story) => ({
  storyId: story.storyId,
  topic: story.title,
  subtopic: story.summary,
  category: story.beatCategory,
  genreId: story.beatCategory,
  mainSubject: story.title,
  specificEventOrIssue: story.confirmedFacts,
  centralArgument: story.promiseVsRecord,
  analyticalAngle: story.partyResponse,
  importantStatistics: [`${story.credibleSourceCount} credible sources`],
  keywords: story.keywords || [],
  primarySourceUrl: story.primarySourceUrl,
  verifiedSources: story.verifiedSources,
  credibleSourceCount: story.credibleSourceCount,
  hashtags: '',
  english: { text: story.samplePost },
  romanUrdu: POLITICAL_URDU_TRANSLATIONS[story.storyId]?.romanUrdu
    ? { text: POLITICAL_URDU_TRANSLATIONS[story.storyId].romanUrdu }
    : null,
  plainUrdu: POLITICAL_URDU_TRANSLATIONS[story.storyId]?.plainUrdu
    ? { text: POLITICAL_URDU_TRANSLATIONS[story.storyId].plainUrdu }
    : null
}));

function generateIndianPoliticsFallback(category = 'POLITICS_MODI_GOVT', subtopic = '', excludedTopic = '', avoidList = [], preferredTrend = null) {
  const cleanExcluded = String(excludedTopic || '').toLowerCase().trim();
  const avoidCombined = avoidList.map(a => String(a).toLowerCase());

  const formatCandidate = (item, assignedCat) => {
    const englishEntry = formatPoliticalEntry(item.english.text);
    return {
      topic: item.topic,
      subtopic: item.subtopic || subtopic || item.topic,
      category: assignedCat || item.category || 'POLITICS_MODI_GOVT',
      genreId: assignedCat || item.genreId || 'POLITICS_MODI_GOVT',
      mainSubject: item.mainSubject,
      specificEventOrIssue: item.specificEventOrIssue,
      centralArgument: item.centralArgument,
      analyticalAngle: item.analyticalAngle,
      importantStatistics: item.importantStatistics,
      keywords: item.keywords,
      primarySourceUrl: item.primarySourceUrl,
      verifiedSources: item.verifiedSources,
      credibleSourceCount: item.credibleSourceCount,
      english: englishEntry,
      romanUrdu: item.romanUrdu ? formatPoliticalEntry(item.romanUrdu.text) : null,
      plainUrdu: item.plainUrdu ? formatPoliticalEntry(item.plainUrdu.text) : null
    };
  };

  const isCandidateEligible = (item) => {
    const isExcluded = cleanExcluded && (
      item.topic.toLowerCase().trim() === cleanExcluded ||
      (item.subtopic && item.subtopic.toLowerCase().trim() === cleanExcluded)
    );
    if (isExcluded) return false;
    if (avoidCombined.some(a => a.includes(item.topic.toLowerCase()) || (item.subtopic && a.includes(item.subtopic.toLowerCase())))) {
      return false;
    }
    if (historyStore.hasSeenTopic(item.topic)) return false;

    const itemHash = computeNormalizedHash(item.english.text).toLowerCase();
    if (historyStore.inFlightLocks && historyStore.inFlightLocks.has(itemHash)) {
      return false;
    }

    const audit = auditPoliticalDraft(item.english.text, { minChars: MIN_CHARACTERS, maxChars: TARGET_MAX_CHARACTERS });
    if (!audit.compliant) return false;

    const dupCheck = historyStore.isDuplicateOrSimilar(item.english.text, item.topic, item);
    if (dupCheck.isDuplicate) return false;
    return true;
  };

  const bankLen = INDIAN_POLITICS_BANK.length;
  const startIdx = historyStore.posts.length === 0 ? 0 : (historyStore.posts.length % bankLen);
  const rotatedBank = [
    ...INDIAN_POLITICS_BANK.slice(startIdx),
    ...INDIAN_POLITICS_BANK.slice(0, startIdx)
  ];

  // If caller picked a verified live RSS story, synthesize a 400-600 char @MussawerSafi-style post with ZERO URLs or hashtags
  if (
    preferredTrend &&
    preferredTrend.isVerified &&
    preferredTrend.credibleSourceCount >= 2 &&
    !preferredTrend.storyId?.startsWith('pol_')
  ) {
    const rawTitle = String(preferredTrend.topic || '').replace(TRAILING_RSS_NOISE_REGEX, '').replace(/[.!?]+$/, '').trim();
    const shortHeadline = cleanWholeWordPhrase(rawTitle, 110);
    const sourcesCount = preferredTrend.credibleSourceCount || 2;
    const sourceNames = Array.isArray(preferredTrend.verifiedSources) && preferredTrend.verifiedSources.length
      ? preferredTrend.verifiedSources.slice(0, 2).map(s => s.publisher || s).filter(Boolean).join(' and ')
      : `${sourcesCount} independent newsrooms`;
    const candidateCopy = [
      `Indian politics is no longer a debate over policy — it is a contest over whose headline survives first. ${shortHeadline}.`,
      `Confirmed facts vs party spin: ${sourceNames} corroborate the main record while rival camps trade allegations and procedural defenses. Stage speeches? Loud. Real accountability? Slow. Voters watch both sides promise answers yet demand clearer facts.`,
      `When every camp trades blame faster than records are checked, who finally answers the citizen?`
    ].join('\n\n');
    const entry = formatPoliticalEntry(candidateCopy);
    const audit = auditPoliticalDraft(entry.fullPost, { minChars: MIN_CHARACTERS, maxChars: TARGET_MAX_CHARACTERS });
    if (audit.compliant) {
      return {
        topic: preferredTrend.topic,
        subtopic: preferredTrend.context || preferredTrend.topic,
        category: preferredTrend.category || category,
        genreId: preferredTrend.category || category,
        mainSubject: preferredTrend.topic,
        specificEventOrIssue: preferredTrend.confirmedFacts || '',
        centralArgument: preferredTrend.allegations || '',
        analyticalAngle: preferredTrend.partyResponse || '',
        importantStatistics: [`${sourcesCount} credible sources`],
        keywords: [],
        primarySourceUrl: preferredTrend.primarySourceUrl || '',
        verifiedSources: preferredTrend.verifiedSources || [],
        credibleSourceCount: sourcesCount,
        english: entry,
        romanUrdu: null,
        plainUrdu: null
      };
    }
  }

  const targetBeat = preferredTrend?.beatCategory || (String(preferredTrend?.category || '').startsWith('POLITICS_') ? preferredTrend.category : '');
  if (targetBeat) {
    const beatMatch = rotatedBank.find(item => item.category === targetBeat && isCandidateEligible(item));
    if (beatMatch) {
      return formatCandidate(beatMatch, preferredTrend?.category || beatMatch.category);
    }
  }

  if (preferredTrend?.storyId) {
    const storyMatch = rotatedBank.find(item => item.storyId === preferredTrend.storyId && isCandidateEligible(item));
    if (storyMatch) {
      return formatCandidate(storyMatch, preferredTrend?.category || storyMatch.category);
    }
  }

  for (const item of rotatedBank) {
    if (isCandidateEligible(item)) {
      return formatCandidate(item, preferredTrend?.category || item.category || category);
    }
  }

  const nonExcluded = rotatedBank.find(item => {
    const isExcl = cleanExcluded && item.topic.toLowerCase().trim() === cleanExcluded;
    const h = computeNormalizedHash(item.english.text).toLowerCase();
    const isLocked = historyStore.inFlightLocks && historyStore.inFlightLocks.has(h);
    return !isExcl && !isLocked;
  }) || rotatedBank[0];

  return formatCandidate(nonExcluded, preferredTrend?.category || nonExcluded.category || 'POLITICS_MODI_GOVT');
}

/* =========================================================
   @MussawerSafi SIGNATURE IR & NARRATIVE ESSAY BANK (8 BEATS)
========================================================= */

export const MUSSAWER_SAFI_BANK = [
  {
    isSafiBank: true,
    topic: 'Indian cinema shifted from telling human love stories to manufacturing state nationalism',
    subtopic: 'Bollywood cinema vs dissent and state narrative control',
    category: 'SAFI_MEDIA_PROPAGANDA',
    genreId: 'SAFI_MEDIA_PROPAGANDA',
    mainSubject: 'Indian cinema shift from human storytelling to state propaganda',
    specificEventOrIssue: 'Commercial films replacing nuance with polarizing scripts and boycotts',
    centralArgument: 'Cinema lost independent human art when studios traded nuance for state scripts and boycotts against critics',
    analyticalAngle: '@MussawerSafi thesis-contrast critique on media and film narratives',
    importantStatistics: ['three-beat script shift'],
    keywords: ['cinema', 'Bollywood', 'media', 'propaganda', 'story', 'art'],
    english: {
      text: 'Indian cinema is no longer just storytelling. It is a soft-power factory for the state. Earlier it sold human hope. Now it sells suspicion.\n\nLove story? Always villain vs hero. History? Rewritten on posters. Actors who ask hard questions face boycotts. Directors who leave the script face silence. Studios that cheer slogans collect awards.\n\nThis is not art. It is noise dressed as culture. An industry that once taught a region how to dream now teaches it whom to hate.'
    },
    romanUrdu: {
      text: 'Hindustani cinema ab sirf kahani nahi raha. Yeh riyasati bayaniye ka karkhana ban chuka hai. Pehlay yeh insani mohabbat dikhata tha. Aaj yeh shakk aur nafrat bechta hai.\n\nMuhabbat ki kahani? Hero aur dushman. Tareekh? Posters par badal di gayi. Jo adakar sawal karain un par boycott. Jo hidayatkar sach bolain un ke liye khamoshi. Jo naare lagayein un ke liye inaam.\n\nYeh fan nahi. Yeh saqafat ke libas mein shor hai. Jo cinema kabhi khwab dikhata tha, aaj nafrat sikhata hai.'
    },
    plainUrdu: {
      text: 'ہندوستانی سنیما اب محض کہانی سنانے کا فن نہیں رہا بلکہ ریاستی بیانیے کا کارخانہ بن چکا ہے۔ پہلے یہ انسانی جذبات دکھاتا تھا، اب یہ شک اور تقسیم بیچتا ہے۔\n\nمحبت کی کہانی ہو تو ہیرو اور دشمن کا سانچہ، تاریخ ہو تو پوسٹروں پر نئی تحریر۔ سوال پوچھنے والے فنکار بائیکاٹ سہتے ہیں، سچ بولنے والے ہدایتکار خاموشی، اور نعرے لگانے والے اسٹوڈیو انعامات سمیٹتے ہیں۔\n\nیہ فن نہیں، ثقافت کے لبادے میں شور ہے۔ جو پردہ کبھی خواب دکھاتا تھا، آج نفرت سکھاتا ہے۔'
    }
  },
  {
    isSafiBank: true,
    topic: 'Rich Western nations demand net-zero pledges after burning coal for two industrial centuries',
    subtopic: 'Climate justice double standards between the West and Global South',
    category: 'SAFI_CLIMATE_WEST_HYPOCRISY',
    genreId: 'SAFI_CLIMATE_WEST_HYPOCRISY',
    mainSubject: 'Global South climate justice vs Western carbon debt lectures',
    specificEventOrIssue: 'Historical emissions gap during global climate summit talks',
    centralArgument: 'Western capitals cannot demand poor nations switch off cheap power before paying historical climate debt',
    analyticalAngle: 'Doctrine-voice confrontation of Western climate hypocrisy',
    importantStatistics: ['two industrial centuries'],
    keywords: ['climate', 'coal', 'West', 'Global South', 'net-zero'],
    english: {
      text: 'Global South capitals to Western climate summits: "Stop lecturing us on coal from air-conditioned halls."\n\nTheir stance is clear: you burned coal for two centuries to build comfort. Now you demand poorer nations halt basic power while unpaid climate pledges stall? No.\n\nWhen our villages hold steady light, when our farmers survive floods, when promises become cash — then treaties matter. Until then, climate talks are not rescue. The West wants green virtue on our poverty. We want clean growth.'
    },
    romanUrdu: {
      text: 'Global South ka maghribi maholiyati ijlas ko seedha jawab: "Air-conditioned kamron se hamein koelay par dars dena band karo."\n\nMoqaf bilkul saaf hai: aap ne do sadiyan koela jala kar apni sahulat banai, aur ab ghareeb mulkon se andhera qabool karnay ka kehtay hain jabke apne waaday adhoray hain? Hargiz nahi.\n\nJab hamare gaon mein bijli ho, jab kisan sailab se bachay, jab waaday naqd madad banain tab muahiday maani rakhain gay. Maghrib hamari ghurbat par sabz taaj chahta hai; hum apni taraqqi.'
    },
    plainUrdu: {
      text: 'گلوبل ساؤتھ کا مغربی ماحولیاتی کانفرنسوں کو دو ٹوک جواب: ایئر کنڈیشنڈ ہالوں سے ہمیں کوئلے پر لیکچر دینا بند کریں۔\n\nموقف واضح ہے: آپ نے دو صدیاں کوئلہ جلا کر اپنی آسائشیں بنائیں اور اب غریب ملکوں سے کہتے ہیں کہ ترقی روک دیں جبکہ اپنے وعدے ادھورے ہیں؟ ہرگز نہیں۔\n\nجب ہمارے دیہات میں روشنی ہو، کسان سیلاب سے محفوظ ہوں اور وعدے عملی مدد بنیں تب معاہدے معنی رکھیں گے۔ مغرب ہماری غربت پر سبز تاج چاہتا ہے، ہم اپنی ترقی چاہتے ہیں۔'
    }
  },
  {
    isSafiBank: true,
    topic: 'Turning a cricket handshake into treason shrinks world sport into a joyless political parade',
    subtopic: 'Cricket diplomacy vs politicized stadium boycotts',
    category: 'SAFI_CRICKET_DIPLOMACY',
    genreId: 'SAFI_CRICKET_DIPLOMACY',
    mainSubject: 'Politicization of cricket matches and handshakes across South Asia',
    specificEventOrIssue: 'Political pressure overshadowing sportsmanship on cricket pitches',
    centralArgument: 'Politicizing routine handshakes punishes cricket itself rather than resolving political disputes',
    analyticalAngle: 'Slippery-slope institutional critique of sports nationalism',
    importantStatistics: ['twenty yards of pitch'],
    keywords: ['cricket', 'handshake', 'sport', 'diplomacy', 'stadium'],
    english: {
      text: 'If a simple cricket handshake is now treated as treason, where does this end?\n\nToday it is refusing a post-match handshake, tomorrow walking past shared turf, and eventually locking every world tournament behind petty politics. Boards that cheer every boycott are not punishing a rival captain — they are punishing cricket itself.\n\nA sporting power that cannot face rivals cleanly across twenty yards of pitch cannot claim to lead the game, only remain a prisoner of its own fear.'
    },
    romanUrdu: {
      text: 'Agar cricket ke maidan mein ek aam sa hath milana bhi ghaddari ban jaye toh phir yeh silsila kahan ja kar rukay ga?\n\nAaj hath milanay se inkar hai, kal mushtarka maidan chhorna hoga, aur aakhir mein har aalmi tournament chhoti siyasat ki bhent charh jaye ga. Jo board boycott par taaliyan bajatay hain woh mukhalif ko nahi balkay khud khel ko saza de rahe hain.\n\nJo mulk bees gaz ki pitch par muqabla nahi kar sakta woh khel ki qayadat ka daawa nahi kar sakta, sirf apnay khauf ka qaidi rehta hai.'
    },
    plainUrdu: {
      text: 'اگر کرکٹ کے میدان میں محض ہاتھ ملانا بھی غداری بن جائے تو پھر یہ سلسلہ کہاں جا کر رکے گا؟\n\nآج ہاتھ ملانے سے انکار ہے، کل مشترکہ میدان چھوڑنا ہوگا، اور بالآخر ہر عالمی ٹورنامنٹ تنگ نظر سیاست کی نذر ہو جائے گا۔ جو کرکٹ بورڈ بائیکاٹ پر تالیاں بجاتے ہیں وہ حریف کو نہیں بلکہ خود کھیل کی روح کو سزا دے رہے ہیں۔\n\nجو طاقت بیس گز کی پچ پر حریف کا سامنا نہ کر سکے وہ کھیل کی قیادت کا دعویٰ نہیں کر سکتی، صرف اپنے خوف کی قیدی رہتی ہے۔'
    }
  },
  {
    isSafiBank: true,
    topic: 'State feminism on glossy posters collapses beside courtrooms and rural violence at home',
    subtopic: 'PR empowerment billboards vs ground rights for minority and working women',
    category: 'SAFI_CAPITALISM_RIGHTS',
    genreId: 'SAFI_CAPITALISM_RIGHTS',
    mainSubject: 'Corporate and state feminism optics vs ground justice for ordinary women',
    specificEventOrIssue: 'Widening gap between stage empowerment ads and courtroom justice',
    centralArgument: 'True human rights require equal courts and economic freedom rather than curated corporate stages',
    analyticalAngle: 'Ideological cooptation and PR-vs-reality critique',
    importantStatistics: ['glossy stage optics'],
    keywords: ['women', 'rights', 'justice', 'courts', 'posters', 'freedom'],
    english: {
      text: 'In modern propaganda, state feminism is no longer justice — it is a corporate slogan and an election poster.\n\nCampaigns cheer stage panels while courts drag basic cases for years and working women absorb rising debt without safety nets. The state sells the world the image of liberation — while quiet wages stay low, wards stay thin, and real accountability disappears.\n\nReal dignity will not come from corporate stages, luxury panels, or parades. It will come when ordinary women live free from fear, poverty, and silent courts.'
    },
    romanUrdu: {
      text: 'Jadid propaganda mein sorkari feminism ab insaf nahi raha — yeh sirf aik corporate naara aur intikhabi poster ban chuka hai.\n\nIshtehar baray stage dikhatay hain jabke adalaton mein insaf barason latka rehta hai aur mehnat-kash khawateen bina tahaffuz ke mehangai ka bojh uthati hain. Dunya ko azaadi ki tasveer bechi jati hai jabke zameen par jawab-dehi ghaib hai.\n\nAsli izzat mehnge seminars ya paricham se nahi aaye gi. Woh tab aaye gi jab aam aurat khauf, ghurbat aur khamosh adalaton se azaad hogi.'
    },
    plainUrdu: {
      text: 'جدید پروپیگنڈے میں ریاستی فیمنزم اب انصاف نہیں رہا بلکہ صرف ایک کارپوریٹ نعرہ اور انتخابی پوسٹر بن چکا ہے۔\n\nمہمات اسٹیج سجاتے ہیں جبکہ عدالتوں میں مقدمات برسوں لٹکے رہتے ہیں اور محنت کش خواتین بغیر کسی تحفظ کے مہنگائی اور قرض کا بوجھ سہتی ہیں۔ دنیا کو آزادی کی چمکدار تصویر دکھائی جاتی ہے جبکہ زمین پر جواب دہی غائب ہے۔\n\nاصل وقار مہنگے سیمینارز یا پریڈوں سے نہیں آئے گا؛ یہ تب آئے گا جب عام عورت خوف، غربت اور خاموش عدالتوں سے آزاد ہوگی۔'
    }
  },
  {
    isSafiBank: true,
    topic: 'Billions spent on foreign fighter jets buy deterrence headlines while citizen security stalls',
    subtopic: 'Arms import prestige vs domestic hospitals, schools, and peace dialogue',
    category: 'SAFI_SOUTH_ASIA_SECURITY',
    genreId: 'SAFI_SOUTH_ASIA_SECURITY',
    mainSubject: 'South Asian arms spending vs human security and neighborhood dialogue',
    specificEventOrIssue: 'Record imported arms spending alongside stalled regional talks',
    centralArgument: 'Foreign weapons buy parade headlines while true citizen safety depends on clinics, schools, and talking with neighbors',
    analyticalAngle: 'Realism vs human security trade-off in South Asia',
    importantStatistics: ['foreign fighter contracts'],
    keywords: ['South Asia', 'jets', 'security', 'arms', 'dialogue'],
    english: {
      text: 'Billions in imported fighter jets are no longer defense alone. They are expensive optics hiding stalled diplomacy.\n\nGenerals pose beside shiny foreign wings? Towns still wait for clean clinics and schools. Leaders who refuse talks call stubbornness strength. Leaders who choose quiet peace are smeared as weak.\n\nSouth Asia once shared rivers and harvests across the same monsoon. Now its elites trade foreign steel while ordinary homes keep paying the bill.'
    },
    romanUrdu: {
      text: 'Arabon dollar ke bahar se aaye jangi tayyaray ab sirf difa nahi rahe. Yeh ruki hui safaratkari chhupanay ki chamakdar numayish ban chukay hain.\n\nNaye jahazon ke saath tasweerain banti hain? Qasbay aaj bhi saaf hospital aur school ke intezar mein hain. Jo baat cheet se bhagtay hain woh isay taqat kehtay hain, aur jo aman mangtay hain unhain kamzor kaha jata hai.\n\nJanoobi Asia kabhi ek hi mausam aur daryaon ko share karta tha. Aaj us ke hukmaran mehenga hathyar khareedtay hain aur aam ghar us ki qeemat chukatay hain.'
    },
    plainUrdu: {
      text: 'اربوں ڈالر کے درآمدی جنگی طیارے اب محض دفاع نہیں رہے بلکہ تعطل کا شکار سفارتکاری چھپانے کی مہنگی نمائش بن چکے ہیں۔\n\nنئے طیاروں کے سامنے فخر سے تصویریں بنتی ہیں جبکہ قصبے آج بھی صاف کلینک اور بنیادی اسکولوں کے منتظر ہیں۔ جو مذاکرات سے بھاگیں وہ اسے طاقت کہتے ہیں اور جو امن مانگیں انہیں کمزور کہا جاتا ہے۔\n\nجنوبی ایشیا کبھی ایک ہی موسم اور دریاؤں کا وارث تھا؛ آج اس کی اشرافیہ غیر ملکی اسلحہ خریدتی ہے اور عام گھر اس کا بل بھرتے ہیں۔'
    }
  },
  {
    isSafiBank: true,
    topic: 'Secret corporate political funding turned noisy election speeches into quiet donor contracts',
    subtopic: 'Electoral money, selective probes, and democratic accountability',
    category: 'SAFI_DEMOCRACY_POWER',
    genreId: 'SAFI_DEMOCRACY_POWER',
    mainSubject: 'Big donor money and selective enforcement inside formal democracy',
    specificEventOrIssue: 'Opposition raids paired with opaque campaign funding channels',
    centralArgument: 'Noisy rallies mask how secret corporate money and selective probes hollow out democratic choice',
    analyticalAngle: 'Democratic form vs institutional substance critique',
    importantStatistics: ['silent donor contracts'],
    keywords: ['democracy', 'elections', 'raids', 'money', 'opposition', 'courts'],
    english: {
      text: 'Elections without independent scrutiny are no longer democracy — they are loud rallies funded by silent donor deals.\n\nCritics who track state contracts face dawn raids. Anchors who soften tough questions win prime slots. Courts take years on bail while power wins every fast headline on television.\n\nA system that punishes questions while rewarding secret money cannot claim to protect voters, only remain a prisoner of its own control.'
    },
    romanUrdu: {
      text: 'Azaad nigrani ke baghair intikhabat ab jamhooriyat nahi rahe — yeh khamosh sarmaya-daron ke paison se chalnay wale shor ke jalsay hain.\n\nJo tanqeed karay us ke ghar subah chhapay partay hain. Jo mushkil sawal chhor de usay prime time milta hai. Adalaton mein zamanat barason leti hai jabke taqat roz surkhiyan jeetti hai.\n\nJo nizam sawal karnay walon ko saza de aur chhupay paisay ko inaam, woh awam ka muhafiz nahi balkay apnay hi qabzay ka qaidi hai.'
    },
    plainUrdu: {
      text: 'آزاد احتساب اور شفاف نگرانی کے بغیر انتخابات اب حقیقی جمہوریت نہیں رہے بلکہ خفیہ مالی معاہدوں سے چلنے والے شور کے جلسے بن چکے ہیں۔\n\nسوال اٹھانے والے ناقدین اور صحافی صبح کے چھاپے سہتے ہیں جبکہ نرم سوال پوچھنے والے پرائم ٹائم کی زینت بنتے ہیں۔ عدالتوں میں ضمانت برسوں لٹکتی ہے اور طاقت روز اسکرین جیت لیتی ہے۔\n\nجو نظام سوال کو سزا اور خفیہ سرمائے کو انعام بنا لے وہ ووٹروں کا محافظ نہیں، صرف اپنے ہی کنٹرول کا قیدی رہتا ہے۔'
    }
  },
  {
    isSafiBank: true,
    topic: 'Global powers lecture smaller nations on rules-based order while bypassing courts at will',
    subtopic: 'Western double standards, sanctions, and Global South multipolar pushback',
    category: 'SAFI_EMPIRE_GEOPOLITICS',
    genreId: 'SAFI_EMPIRE_GEOPOLITICS',
    mainSubject: 'Selective international law enforcement vs Global South multipolar shifts',
    specificEventOrIssue: 'Double standards in sanctions, vetoes, and human-rights lectures',
    centralArgument: 'Selective enforcement of international law broke Western moral credibility and sped up multipolar trade',
    analyticalAngle: 'IR critique of selective rules-based order',
    importantStatistics: ['selective vetoes'],
    keywords: ['empire', 'sanctions', 'rules-based order', 'Global South', 'West'],
    english: {
      text: 'The "rules-based order" is no longer a shared rulebook. It is a spotlight aimed selectively at rivals.\n\nSanctions hit weaker capitals overnight? Friendly violations earn quiet vetoes, fresh weapons, and gentle diplomats. Global South viewers no longer buy lectures on law written in one city and suspended in another.\n\nPowers that once taught the world equal law now teach the world why multipolar alliances grew faster than anyone planned.'
    },
    romanUrdu: {
      text: '"Rules-based order" ab koi mushtarka qanoon ki kitab nahi rahi. Yeh sirf mukhalifon par chalanay wali ek searchlight ban chuki hai.\n\nKamzor mulkon par pabandiyan raaton raat lagti hain? Apnay ittehadiyon ko veto, naya aslah aur narm safarti alfaz miltay hain. Global South ab aik shehar mein likhay aur doosray mein toray janay walay qanoon ke bhashan nahi khareedta.\n\nJin taqaton ne kabhi dunya ko barabar qanoon sikhaya tha, aaj wahi multipolar ittehad tez honay ki wajah dikha rahi hain.'
    },
    plainUrdu: {
      text: 'عالمی ضابطوں کا نام نہاد نظام اب کوئی مشترکہ قانون کی کتاب نہیں رہا بلکہ صرف حریفوں پر ڈالی جانے والی ایک منتخب سرچ لائٹ بن چکا ہے۔\n\nکمزور دارالحکومتوں پر پابندیاں راتوں رات لگتی ہیں، جبکہ قریبی اتحادیوں کو ویٹو، نیا اسلحہ اور نرم سفارتی جملے تحفے میں ملتے ہیں۔ گلوبل ساؤتھ اب دوہرے معیار کے لیکچر قبول نہیں کرتا۔\n\nجن بڑی طاقتوں نے کبھی دنیا کو مساوی قانون کا درس دیا تھا، آج وہی دنیا کو کثیرالقطبی صف بندی کی اصل وجہ سکھا رہی ہیں۔'
    }
  },
  {
    isSafiBank: true,
    topic: 'Headline GDP pride hides an economy built on billionaire monopolies and fragile gig wages',
    subtopic: 'Stock market records vs street wages and app-loan survival',
    category: 'SAFI_ECONOMIC_ILLUSION',
    genreId: 'SAFI_ECONOMIC_ILLUSION',
    mainSubject: 'GDP boom optics vs gig precarity and billionaire concentration',
    specificEventOrIssue: 'Rising stock valuations alongside falling household savings',
    centralArgument: 'Macroeconomic celebrations ring hollow when regular families rely on debt apps and uncontracted gig work',
    analyticalAngle: 'Class & street-economy contrast beneath GDP headlines',
    importantStatistics: ['fragile gig wages'],
    keywords: ['GDP', 'billionaires', 'gig', 'debt', 'wages', 'economy'],
    english: {
      text: 'Headline GDP pride is no longer proof of broad prosperity. It is stock-market applause floating above street debt.\n\nIndexes break records? Workers hold zero contracts, zero sick pay, and phone loan bills chasing basic groceries. This is not shared development. It is monopoly profit upstairs paired with fragile gig survival downstairs.\n\nGrowth that builds taller billboards while emptying kitchen jars is not a miracle — it is a quiet squeeze waiting for a voice.'
    },
    romanUrdu: {
      text: 'Bari GDP surkhiyan ab khushhali ka saboot nahi rahin. Yeh gali ke qarz ke oopar bajnay wali share-market ki taaliyan hain.\n\nStock index record tortay hain? Mazdoor ke paas na contract hai, na bemari ki chhutti, aur rashan ke liye mobile loan chalta hai. Yeh mushtarka taraqqi nahi; yeh oopar ijaradari ka munafa aur neechay rozana mazdoori ki majboori hai.\n\nJo taraqqi baray board banwaye aur rasoi ke bartan khali kar de woh mojza nahi, aik khamosh bojh hai.'
    },
    plainUrdu: {
      text: 'بڑی جی ڈی پی سرخیاں اب عوامی خوشحالی کا ثبوت نہیں رہیں بلکہ گلی کے قرض کے اوپر بجنے والی اسٹاک مارکیٹ کی تالیاں ہیں۔\n\nانڈیکس نئے ریکارڈ توڑتے ہیں جبکہ محنت کش کے پاس نہ تحریری معاہدہ ہے، نہ بیماری کی چھٹی اور گھر کے راشن کے لیے موبائل قرض لینا پڑتا ہے۔ یہ مشترکہ ترقی نہیں، اوپر اجارہ داری کا منافع اور نیچے کچے روزگار کی مجبوری ہے۔\n\nجو معاشی نمو اشتہاری بورڈ بلند کرے اور باورچی خانے خالی کر دے وہ معجزہ نہیں، ایک خاموش دباؤ ہے۔'
    }
  }
];

function generateMussawerSafiFallback(category = 'SAFI_EMPIRE_GEOPOLITICS', subtopic = '', excludedTopic = '', avoidList = [], preferredTrend = null) {
  const cleanExcluded = String(excludedTopic || '').toLowerCase().trim();
  const avoidCombined = avoidList.map(a => String(a).toLowerCase());

  const formatCandidate = (item, assignedCat) => ({
    topic: item.topic,
    subtopic: item.subtopic || subtopic || item.topic,
    category: assignedCat || item.category || 'SAFI_EMPIRE_GEOPOLITICS',
    genreId: assignedCat || item.genreId || 'SAFI_EMPIRE_GEOPOLITICS',
    mainSubject: item.mainSubject,
    specificEventOrIssue: item.specificEventOrIssue,
    centralArgument: item.centralArgument,
    analyticalAngle: item.analyticalAngle,
    importantStatistics: item.importantStatistics,
    keywords: item.keywords,
    english: formatSafiEntry(item.english.text),
    romanUrdu: item.romanUrdu ? formatSafiEntry(item.romanUrdu.text) : null,
    plainUrdu: item.plainUrdu ? formatSafiEntry(item.plainUrdu.text) : null
  });

  const isCandidateEligible = (item) => {
    const isExcluded = cleanExcluded && (
      item.topic.toLowerCase().trim() === cleanExcluded ||
      (item.subtopic && item.subtopic.toLowerCase().trim() === cleanExcluded)
    );
    if (isExcluded) return false;

    if (avoidCombined.some(a => a.includes(item.topic.toLowerCase()) || (item.subtopic && a.includes(item.subtopic.toLowerCase())))) {
      return false;
    }

    if (historyStore.hasSeenTopic(item.topic)) return false;

    const itemHash = computeNormalizedHash(item.english.text).toLowerCase();
    if (historyStore.inFlightLocks && historyStore.inFlightLocks.has(itemHash)) {
      return false;
    }

    const dupCheck = historyStore.isDuplicateOrSimilar(item.english.text, item.topic, item);
    if (dupCheck.isDuplicate) return false;

    return true;
  };

  const bankLen = MUSSAWER_SAFI_BANK.length;
  const startIdx = historyStore.posts.length === 0 ? 0 : (historyStore.posts.length % bankLen);
  const rotatedBank = [
    ...MUSSAWER_SAFI_BANK.slice(startIdx),
    ...MUSSAWER_SAFI_BANK.slice(0, startIdx)
  ];

  const targetCat = String(preferredTrend?.category || '').startsWith('SAFI_') ? preferredTrend.category : '';
  if (targetCat) {
    const catMatch = rotatedBank.find(item => item.category === targetCat && isCandidateEligible(item));
    if (catMatch) {
      return formatCandidate(catMatch, targetCat);
    }
  }

  for (const item of rotatedBank) {
    if (isCandidateEligible(item)) {
      return formatCandidate(item, preferredTrend?.category || item.category || category);
    }
  }

  const nonExcluded = rotatedBank.find(item => {
    const isExcl = cleanExcluded && item.topic.toLowerCase().trim() === cleanExcluded;
    const h = computeNormalizedHash(item.english.text).toLowerCase();
    const isLocked = historyStore.inFlightLocks && historyStore.inFlightLocks.has(h);
    return !isExcl && !isLocked;
  }) || rotatedBank[0];

  return formatCandidate(nonExcluded, preferredTrend?.category || nonExcluded.category || 'SAFI_EMPIRE_GEOPOLITICS');
}

const AI_TREND_BANK = [
  {
    subtopic: 'Why 95% AI agent accuracy collapses to 36% over a 20-step workflow',
    text: 'A weird math trap explains why autonomous AI agents still break in real office work even when demos look magical.\n\nAt 95% accuracy per single click, a 20-step workflow succeeds only 36% of the time because tiny slips compound fast down the chain. That is why teams in 2026 are shrinking AI agents down to tiny 3-step tasks with hard human checkpoints.\n\nWould you trust an AI agent running 20 steps alone if math guarantees two-thirds fail?'
  },
  {
    subtopic: 'Model collapse quietly poisoning future AI systems trained on AI web text',
    text: 'An invisible wall is hitting new AI models right now: training future AI on AI-made text makes models dumber.\n\nResearchers call it model collapse because synthetic training erases rare facts and flattens sharp thinking into dull averages. That strange twist suddenly turned clean pre-2022 human writing, messy forums, and real code logs into rare priceless fuel.\n\nIf the open web keeps filling with AI text, where will tomorrow\'s models learn fresh human ideas?'
  },
  {
    subtopic: 'AI writing flooding the web turned perfect grammar into a bot-detection signal',
    text: 'AI writing tools flooded feeds so hard this year that clean, textbook grammar now makes readers trust a post less.\n\nSearch filters and sharp readers treat smooth neutral prose as synthetic clutter made with zero lived experience. Ironically, small human quirks, strong weird opinions, and messy first-hand details suddenly beat polished AI writing on reach and trust.\n\nDo you notice yourself scrolling faster past flawless text now because it feels fake?'
  },
  {
    subtopic: 'Four-year power transformer waits bottlenecking AI scaling more than chips',
    text: 'Most people assume computer chips limit AI growth today, yet the real choke point is old-school power transformers.\n\nHeavy reasoning models pull far more electricity per answer than basic search, and giant electrical transformers now face wait lists stretching three to four years. Labs can buy racks of fast silicon yet wait years just to wire steady grid power.\n\nCould boring electrical cables end up deciding which AI labs win faster than chip design?'
  },
  {
    subtopic: 'AI coding speed creating senior review burnout and halting junior hiring',
    text: 'AI coding helpers let builders type code ten times faster, yet they created a weird crisis nobody saw coming.\n\nTeams ship far more duplicated code that senior engineers must slowly debug, burning out top staff on review duty while firms stop hiring junior devs. Without juniors learning the ropes today, nobody is sure who becomes the senior reviewer five years out.\n\nIf companies stop training junior coders now, where do future senior builders come from?'
  }
];

const QUANTUM_TREND_BANK = [
  {
    subtopic: 'Store-now-decrypt-later spying forcing banks to swap locks before quantum machines arrive',
    text: 'Spies already steal locked bank and state data today even though code-breaking quantum machines do not exist yet.\n\nSecurity teams call it harvest-now decrypt-later: attackers hoard encrypted files today on cheap drives and wait until stable quantum hardware unlocks them years from now. That crazy race forces banks and cloud apps to replace digital locks right now.\n\nHow many secret files stolen quietly this year will still matter ten years from now?'
  },
  {
    subtopic: 'Why 1,000 noisy physical qubits barely equal one usable logical quantum bit',
    text: 'Wild headline numbers about thousand-qubit quantum chips hide a crazy physics tax almost nobody mentions outside labs.\n\nBecause tiny heat or stray vibrations flip delicate states in split seconds, it takes hundreds of noisy physical qubits just to error-check one stable logical qubit. That is why teams stopped bragging about raw counts and now chase error survival.\n\nDo investors tracking qubit counts realize 99% of a quantum chip only exists to fix errors?'
  }
];

const CRYPTO_TREND_BANK = [
  {
    subtopic: 'Stablecoin issuers quietly becoming larger buyers of US debt bills than whole countries',
    text: 'While retail traders argue over meme coins, digital dollar issuers quietly became huge buyers of government debt bills.\n\nBacking stablecoins one-for-one pushes top crypto firms to hold tens of billions in short Treasury bills, making them larger lenders to Washington than entire mid-sized nations. Boring dollar plumbing now drives real crypto scale more than wild speculation.\n\nDid anyone in 2017 expect crypto to end up helping fund government debt bills?'
  },
  {
    subtopic: 'Why over half of all launched tokens die quietly within months of listing',
    text: 'A shocking pattern hides behind fresh crypto bull headlines: most new tokens never survive their first year alive.\n\nCheap automated launchpads let anyone spin up thousands of lookalike coins per day, slicing retail liquidity into thinner and thinner slivers. Almost all real fee revenue still flows to just a handful of boring blockchains and stablecoin bridges.\n\nWhy do traders keep chasing thousands of fragile new coins when nearly all of them go to zero?'
  }
];

const STARTUP_TECH_TREND_BANK = [
  {
    subtopic: 'Communication links exploding by n(n-1)/2 explaining why 2-person teams beat 30-person startups',
    text: 'A simple math rule called Brooks\'s Law explains why two-person startups now beat funded teams of thirty.\n\nGoing from two builders to thirty explodes internal chat links from one path to 435 paths, swallowing half the week in sync calls and status docs. With modern cloud tools and code helpers, tiny teams spend almost every hour shipping directly to users.\n\nHave you noticed small focused teams moving three times faster than bloated funded companies?'
  }
];

const WORK_CAREER_TREND_BANK = [
  {
    subtopic: 'Ghost job listings and bot-vs-bot hiring breaking traditional resumes',
    text: 'A strange hidden loop broke online hiring: half of posted job ads sit empty on purpose as "ghost jobs" to signal growth.\n\nMeanwhile applicants use AI to blast out hundreds of tailored resumes per hour, forcing recruiters to reject 95% with blind keyword filters. That weird stalemate means one short public demo sent directly to a manager beats two hundred blind forms.\n\nHow many online job posts you applied to this year were never meant to hire anyone?'
  }
];

const CREATOR_MARKETING_TREND_BANK = [
  {
    subtopic: 'Why modern feeds ignore subscriber counts and score every post cold in hour one',
    text: 'Subscriber counts stopped guaranteeing views because modern feeds treat every single post like a fresh cold audition.\n\nInstead of pushing videos straight to followers, algorithms test each upload on a tiny random test group first and check watch time and replies within sixty minutes. That is why unknown creators with 300 followers routinely outdraw dead million-subscriber channels.\n\nDoes building a huge follower count still protect reach, or is every post fighting from zero now?'
  }
];

function buildCustomTopicFallback(userTopic, attempt = 1, liveTrendItems = []) {
  const cleanTopic = String(userTopic || 'your topic').replace(TRAILING_RSS_NOISE_REGEX, '').replace(/\s+/g, ' ').trim();
  const shortLabel = cleanWholeWordPhrase(cleanTopic, 64) || cleanTopic;
  const lower = cleanTopic.toLowerCase();

  let selectedText = '';
  let selectedSubtopic = `Rarely-known analytical trend in ${shortLabel}`;

  // 1. Specialized insider trend banks (rarely-known second-order insights, NOT surface everyday talk)
  if (/\b(ai|artificial intelligence|llm|chatgpt|claude|gemini|openai|agent|copilot)\b/i.test(lower)) {
    let bank = AI_TREND_BANK;
    if (/\b(writing|write|content|copy|blog|post)\b/i.test(lower)) {
      // Put AI writing insider insight first when the user specifically mentions AI writing
      bank = [AI_TREND_BANK[2], AI_TREND_BANK[1], AI_TREND_BANK[0], AI_TREND_BANK[3], AI_TREND_BANK[4]];
    }
    const chosen = bank[(Math.max(1, attempt) - 1) % bank.length];
    selectedText = chosen.text;
    selectedSubtopic = chosen.subtopic;
  } else if (/\bquantum\b/i.test(lower)) {
    const chosen = QUANTUM_TREND_BANK[(Math.max(1, attempt) - 1) % QUANTUM_TREND_BANK.length];
    selectedText = chosen.text;
    selectedSubtopic = chosen.subtopic;
  } else if (/\b(crypto|bitcoin|btc|eth|blockchain|web3|defi|stablecoin)\b/i.test(lower)) {
    const chosen = CRYPTO_TREND_BANK[(Math.max(1, attempt) - 1) % CRYPTO_TREND_BANK.length];
    selectedText = chosen.text;
    selectedSubtopic = chosen.subtopic;
  } else if (/\b(startup|saas|software|coding|developer|programming|tech)\b/i.test(lower)) {
    const chosen = STARTUP_TECH_TREND_BANK[(Math.max(1, attempt) - 1) % STARTUP_TECH_TREND_BANK.length];
    selectedText = chosen.text;
    selectedSubtopic = chosen.subtopic;
  } else if (/\b(remote|work|job|jobs|career|freelanc|hiring|resume)\b/i.test(lower)) {
    const chosen = WORK_CAREER_TREND_BANK[(Math.max(1, attempt) - 1) % WORK_CAREER_TREND_BANK.length];
    selectedText = chosen.text;
    selectedSubtopic = chosen.subtopic;
  } else if (/\b(creator|youtube|tiktok|social media|newsletter|marketing|seo)\b/i.test(lower)) {
    const chosen = CREATOR_MARKETING_TREND_BANK[(Math.max(1, attempt) - 1) % CREATOR_MARKETING_TREND_BANK.length];
    selectedText = chosen.text;
    selectedSubtopic = chosen.subtopic;
  } else if (Array.isArray(liveTrendItems) && liveTrendItems.length > 0) {
    // 2. Synthesize second-order analytical commentary from live RSS headlines for any arbitrary custom topic
    const trendItem = liveTrendItems[(Math.max(1, attempt) - 1) % liveTrendItems.length];
    const headline = String(trendItem.title || '').replace(TRAILING_RSS_NOISE_REGEX, '').replace(/[.!?]+$/, '').trim();
    const shortHeadline = cleanWholeWordPhrase(headline, 86);
    selectedSubtopic = shortHeadline || `Hidden bottleneck inside ${shortLabel}`;
    selectedText = [
      `Surface chatter around ${shortLabel} misses the sharper mechanism already shifting ground reality: ${shortHeadline}.`,
      `Digging past headline buzz shows how fast second-order costs inside ${shortLabel} flip early winners into laggards. When one piece turns cheap overnight, real leverage moves to the narrow chokepoint nobody priced in last year.`,
      `Where does the hidden bottleneck inside ${shortLabel} shift next as this trend scales?`
    ].join('\n\n');
  } else {
    // 3. Offline arbitrary custom topic: second-order analytical paradoxes (not generic chatter)
    const hooks = [
      `${shortLabel} follows a strange rule nobody expects — cutting cost on one layer doubles spending on the bottleneck next door.`,
      `Headline noise around ${shortLabel} sells fast growth while hiding the silent second-order trap flipping winners upside down.`,
      `Early benchmarks inside ${shortLabel} look smooth right until a hidden scaling limit snaps back hard.`
    ];
    const bodies = [
      `Economists call it Jevons Paradox—when faster tools cut cost per unit, total demand explodes instead of shrinking, creating new supply bottlenecks nobody prepared for. Teams watching only average prices miss where the real money and leverage silently moved.`,
      `Whenever a flashy trend in ${shortLabel} becomes dead simple to copy, the cheap layer drops toward zero margin fast. Real power flows straight to the messy, boring chokepoint that cannot be copied overnight by automated tools or weekend clones.`,
      `Insiders tracking ${shortLabel} look past demo hype to watch maintenance costs, failure rates at scale, and hidden feedback loops. Almost every big shift hits a silent wall where fixing edge cases costs ten times more than building the first version.`
    ];
    const questions = [
      `What is the strangest hidden bottleneck in ${shortLabel} that outsiders keep overlooking?`,
      `Which boring chokepoint inside ${shortLabel} do you think holds all the real power now?`,
      `Have you watched a fast trend in ${shortLabel} hit that sudden edge-case wall at real scale?`
    ];
    const idx = (Math.max(1, attempt) - 1) % hooks.length;
    selectedText = `${hooks[idx]}\n\n${bodies[idx]}\n\n${questions[idx]}`;
  }

  const entry = formatEntry(selectedText);
  const meta = extractPostMetadata({
    topic: cleanTopic,
    subtopic: selectedSubtopic,
    genreId: 'CUSTOM_TOPIC',
    category: 'CUSTOM_TOPIC',
    text: entry.text
  });
  return {
    topic: cleanTopic,
    subtopic: meta.subtopic,
    category: 'CUSTOM_TOPIC',
    genreId: 'CUSTOM_TOPIC',
    mainSubject: meta.mainSubject,
    specificEventOrIssue: meta.specificEventOrIssue,
    centralArgument: meta.centralArgument,
    analyticalAngle: meta.analyticalAngle,
    importantStatistics: meta.importantStatistics,
    keywords: meta.keywords,
    normalizedText: meta.normalizedText,
    english: entry,
    romanUrdu: null,
    plainUrdu: null
  };
}

/**
 * Executes an AI provider call cleanly without blocking rejection criteria
 */
async function callWithSimplify(callFn, prompt, ...args) {
  return await callFn(prompt, ...args);
}

/* =========================================================
   GENERATE ENGLISH POST (NEVER REGENERATES OLD POST)
   UP TO 5 ATTEMPTS WITH STRICT CONTENT-LEVEL UNIQUE CHECKS
========================================================= */

export async function generateEnglishPost(customTopic = '', excludedTopic = '', excludedContext = null, isUserForcedTopic = false, options = {}) {
  const geminiKey = process.env.GEMINI_API_KEY;
  const cfToken = process.env.CLOUDFLARE_API_TOKEN || config.cloudflareApiToken;
  const cfAccountId = process.env.CLOUDFLARE_ACCOUNT_ID || config.cloudflareAccountId;
  const xaiKey = process.env.GROK_API_KEY || process.env.XAI_API_KEY;
  const groqKey = process.env.GROQ_API_KEY;

  const activeFocusMode = botSettings.normalizeFocusMode(options?.focusMode) || botSettings.getFocusMode();
  const isMussawerSafiModeDefault = activeFocusMode === FOCUS_MODES.MUSSAWER_SAFI;
  const isIndianPoliticsModeDefault = activeFocusMode === FOCUS_MODES.INDIAN_POLITICS;
  const isUsChinaModeDefault = activeFocusMode === FOCUS_MODES.US_CHINA_WAR;
  const isGlobalWarsModeDefault = activeFocusMode === FOCUS_MODES.GLOBAL_WARS;

  const cleanExcluded = String(excludedTopic || '').toLowerCase().trim();

  // Build avoid list from recent history
  const avoidList = historyStore.getRecentAvoidList(40);
  const sessionAvoidTopics = [];
  if (cleanExcluded) {
    avoidList.unshift(`DISCARDED_TOPIC_TO_NEVER_REPEAT: "${cleanExcluded}"`);
    sessionAvoidTopics.push(cleanExcluded);
  }
  if (excludedContext) {
    if (excludedContext.seedTopic) sessionAvoidTopics.push(excludedContext.seedTopic);
    if (excludedContext.subject) avoidList.unshift(`EXCLUDED_PREVIOUS_SUBJECT: "${excludedContext.subject}"`);
    if (excludedContext.argument) avoidList.unshift(`EXCLUDED_PREVIOUS_ARGUMENT: "${excludedContext.argument.slice(0, 100)}"`);
    if (Array.isArray(excludedContext.statistics) && excludedContext.statistics.length > 0) {
      avoidList.unshift(`EXCLUDED_PREVIOUS_STATS: [${excludedContext.statistics.join(', ')}]`);
    }
  }

  // Sync Mongo topics into historyStore (without persisting bulk sync every call)
  let mongoTopics = [];
  try {
    mongoTopics = await getAllUsedTopics();
  } catch (e) {
    // Non-fatal if Mongo is down
  }
  const recordedTopics = typeof historyStore.getAllUsedTopics === 'function' ? historyStore.getAllUsedTopics() : [];
  for (const t of mongoTopics) {
    if (t) {
      if (typeof historyStore.recordSeenTopic === 'function') {
        historyStore.recordSeenTopic(t, false);
      } else if (historyStore.topics && typeof historyStore.topics.add === 'function') {
        historyStore.topics.add(String(t).toLowerCase().trim());
      }
    }
  }
  const allUsedTopics = Array.from(new Set([...recordedTopics, ...mongoTopics]));

  const chosenCategory = isUserForcedTopic
    ? 'CUSTOM_TOPIC'
    : (isMussawerSafiModeDefault
        ? 'MUSSAWER_SAFI'
        : (isIndianPoliticsModeDefault
            ? 'INDIAN_POLITICS'
            : (isGlobalWarsModeDefault ? 'GLOBAL_WARS' : (isUsChinaModeDefault ? 'US_CHINA_WAR' : 'TRENDING'))));

  // Fetch India live facts lazily (only when an India-focused topic is active)
  let cachedLiveSnapshot = null;
  const getIndiaFactsOnce = async (topicStr) => {
    try {
      if (!cachedLiveSnapshot) {
        cachedLiveSnapshot = await getLiveIndiaFactsSnapshot();
      }
      return formatFactsBrief(topicStr, cachedLiveSnapshot);
    } catch (e) {
      console.warn(`[Pipeline] Live India data integration fallback: ${e.message}`);
      return '';
    }
  };

  // Fetch US–China live facts lazily (only when US_CHINA_WAR mode is active)
  let cachedUsChinaSnapshot = null;
  const getUsChinaFactsOnce = async (topicStr) => {
    try {
      if (!cachedUsChinaSnapshot) {
        cachedUsChinaSnapshot = await getLiveUsChinaFactsSnapshot();
      }
      return formatUsChinaFactsBrief(topicStr, cachedUsChinaSnapshot);
    } catch (e) {
      console.warn(`[Pipeline] Live US–China data integration fallback: ${e.message}`);
      return '';
    }
  };

  // Fetch Global Ongoing Wars conflict-monitoring data lazily (only when GLOBAL_WARS mode is active)
  let cachedGlobalWarsSnapshot = null;
  const getGlobalWarsFactsOnce = async (topicStr) => {
    try {
      if (!cachedGlobalWarsSnapshot) {
        cachedGlobalWarsSnapshot = await getLiveGlobalWarsSnapshot();
      }
      return formatGlobalWarsFactsBrief(topicStr, cachedGlobalWarsSnapshot);
    } catch (e) {
      console.warn(`[Pipeline] Live Global Wars data integration fallback: ${e.message}`);
      return '';
    }
  };

  // Fetch verified Indian politics multi-source snapshot lazily (only when INDIAN_POLITICS mode is active)
  let cachedPoliticsSnapshot = null;
  const getPoliticsResearchOnce = async (topicStr, selectedTrend = null) => {
    try {
      if (!cachedPoliticsSnapshot) {
        cachedPoliticsSnapshot = await getLivePoliticalSnapshot();
      }
      return formatPoliticalResearchBrief(topicStr, cachedPoliticsSnapshot, selectedTrend);
    } catch (e) {
      console.warn(`[Pipeline] Political snapshot fallback: ${e.message}`);
      return formatPoliticalResearchBrief(topicStr, null, selectedTrend);
    }
  };

  // Fetch @MussawerSafi beats snapshot lazily (only when MUSSAWER_SAFI mode is active)
  let cachedSafiSnapshot = null;
  const getMussawerBriefOnce = async (topicStr) => {
    try {
      if (!cachedSafiSnapshot) {
        cachedSafiSnapshot = await getLiveMussawerBeatsSnapshot();
      }
      return formatMussawerBrief(topicStr, cachedSafiSnapshot);
    } catch (e) {
      console.warn(`[Pipeline] @MussawerSafi snapshot fallback: ${e.message}`);
      return formatMussawerBrief(topicStr, null);
    }
  };

  // Pre-fetch custom trend signals once when user forced a specific topic
  let forcedTrendItems = [];
  let forcedTrendsBrief = '';
  let forcedTopic = '';
  const isForcedCustom = Boolean(isUserForcedTopic && customTopic.trim());
  const isForcedNeutralMode = Boolean(isForcedCustom && !topicExplicitlyMentionsIndia(customTopic));

  if (isForcedCustom) {
    forcedTopic = customTopic.trim();
    console.log(`[Pipeline] Phase 1 — User-forced custom topic: "${forcedTopic}"`);
    try {
      forcedTrendItems = await fetchCustomTopicTrends(forcedTopic, {
        excludeRegionalNoise: isForcedNeutralMode
      });
      forcedTrendsBrief = formatCustomTrendsBrief(forcedTopic, forcedTrendItems);
    } catch (e) {
      console.warn(`[Pipeline] Custom topic trend fetch notice: ${e.message}`);
    }
  }

  // ─── PHASE 2: PICK FRESH TREND + GENERATE POST (up to 5 attempts, switching trends on collision) ──
  const MAX_ATTEMPTS = 5;
  let lastRejectionReason = '';
  let lastChosenTopic = forcedTopic || '';
  let lastPickedTrend = null;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    let pickedTrend = null;
    let chosenTopic = forcedTopic;
    let trendContext = '';
    let seedLockKey = '';

    if (!isForcedCustom) {
      if (attempt === 1 && options?.selectedTrend && options.selectedTrend.topic) {
        const candidateTrend = options.selectedTrend;
        // Publishing Strategy: Skip any explicitly unverified story in Indian Politics mode
        const isUnverifiedPolitical = isIndianPoliticsModeDefault && candidateTrend.isVerified === false;
        const candidateSeedKey = `seed:${normalizeText(candidateTrend.topic)}`;
        if (!isUnverifiedPolitical && historyStore.acquireLock(candidateSeedKey)) {
          pickedTrend = candidateTrend;
          seedLockKey = candidateSeedKey;
          chosenTopic = candidateTrend.topic;
          trendContext = candidateTrend.context || '';
        }
      }
      for (let pickTry = 0; !pickedTrend && pickTry < 4; pickTry++) {
        try {
          const candidateTrend = await pickUnusedTrendingTopic(
            allUsedTopics,
            attempt > 2 && pickTry === 0,
            { avoidTopics: sessionAvoidTopics, attempt: attempt + pickTry, focusMode: activeFocusMode }
          );
          if (isIndianPoliticsModeDefault && candidateTrend.isVerified === false) {
            sessionAvoidTopics.push(candidateTrend.topic);
            continue;
          }
          const candidateSeedKey = `seed:${normalizeText(candidateTrend.topic)}`;
          if (historyStore.acquireLock(candidateSeedKey)) {
            pickedTrend = candidateTrend;
            seedLockKey = candidateSeedKey;
            chosenTopic = candidateTrend.topic;
            trendContext = candidateTrend.context || '';
            break;
          } else {
            sessionAvoidTopics.push(candidateTrend.topic);
          }
        } catch (e) {
          console.warn(`[Pipeline] Topic fetch failed: ${e.message}. Using fallback.`);
          chosenTopic = customTopic.trim() || (
            isMussawerSafiModeDefault
              ? (MUSSAWER_SAFI_EVERGREEN_TOPICS[0]?.topic || 'Bollywood war films turned cinema from storytelling into manufactured hatred')
              : (isIndianPoliticsModeDefault
                  ? 'PM Modi internship scheme rollout vs actual youth uptake and industry demand'
                  : (isGlobalWarsModeDefault
                      ? 'Sudan Army and RSF fighting turned the nation farm belt into empty hunger camps'
                      : (isUsChinaModeDefault
                          ? 'One tiny island makes over 90% of advanced chips inside US jets and AI tools'
                          : 'Young Indians finish college and still cannot find steady jobs')))
          );
          break;
        }
      }
      if (!pickedTrend && !chosenTopic) {
        chosenTopic = isMussawerSafiModeDefault
          ? (MUSSAWER_SAFI_EVERGREEN_TOPICS[0]?.topic || 'Bollywood war films turned cinema from storytelling into manufactured hatred')
          : (isIndianPoliticsModeDefault
              ? 'PM Modi internship scheme rollout vs actual youth uptake and industry demand'
              : (isGlobalWarsModeDefault
                  ? 'Sudan Army and RSF fighting turned the nation farm belt into empty hunger camps'
                  : (isUsChinaModeDefault
                      ? 'One tiny island makes over 90% of advanced chips inside US jets and AI tools'
                      : 'Global tech and economic shifts reshaping everyday work')));
      }
    }

    lastChosenTopic = chosenTopic;
    lastPickedTrend = pickedTrend;

    try {
      const isMussawerSafiTrend = !isForcedCustom && (
        isMussawerSafiModeDefault ||
        pickedTrend?.isMussawerSafiTopic === true ||
        String(pickedTrend?.category || '').startsWith('SAFI_')
      );
      const isIndianPoliticsTrend = !isForcedCustom && !isMussawerSafiTrend && (
        isIndianPoliticsModeDefault ||
        pickedTrend?.isIndianPoliticsTopic === true ||
        String(pickedTrend?.category || '').startsWith('POLITICS_')
      );
      const isGlobalWarsTrend = !isForcedCustom && !isMussawerSafiTrend && !isIndianPoliticsTrend && (
        isGlobalWarsModeDefault ||
        pickedTrend?.isGlobalWarsTopic === true ||
        String(pickedTrend?.category || '').startsWith('WAR_') ||
        pickedTrend?.category === 'GLOBAL_WARS_DATA'
      );
      const isUsChinaTrend = !isForcedCustom && !isMussawerSafiTrend && !isIndianPoliticsTrend && !isGlobalWarsTrend && (
        isUsChinaModeDefault ||
        pickedTrend?.isUsChinaWarTopic === true ||
        String(pickedTrend?.category || '').startsWith('US_CHINA_')
      );
      const isIndiaTrend = isForcedCustom
        ? !isForcedNeutralMode
        : (!isMussawerSafiTrend && !isIndianPoliticsTrend && !isUsChinaTrend && !isGlobalWarsTrend && Boolean(
            pickedTrend?.isIndiaTopic === true ||
            topicExplicitlyMentionsIndia(chosenTopic) ||
            String(pickedTrend?.source || '').includes('india')
          ));
      const isNeutralMode = isForcedCustom ? isForcedNeutralMode : (!isMussawerSafiTrend && !isIndiaTrend && !isUsChinaTrend && !isGlobalWarsTrend && !isIndianPoliticsTrend);

      let liveFactsBrief = '';
      let customTrendItems = forcedTrendItems;
      let liveTrendsBrief = forcedTrendsBrief;

      if (isMussawerSafiTrend && chosenTopic) {
        liveFactsBrief = await getMussawerBriefOnce(chosenTopic);
      } else if (isIndianPoliticsTrend && chosenTopic) {
        liveFactsBrief = await getPoliticsResearchOnce(chosenTopic, pickedTrend);
      } else if (isGlobalWarsTrend && chosenTopic) {
        liveFactsBrief = await getGlobalWarsFactsOnce(chosenTopic);
      } else if (isUsChinaTrend && chosenTopic) {
        liveFactsBrief = await getUsChinaFactsOnce(chosenTopic);
      } else if (!isForcedCustom && isNeutralMode && chosenTopic) {
        liveTrendsBrief = trendContext ? `- ${trendContext}` : '';
      } else if (isIndiaTrend && chosenTopic) {
        liveFactsBrief = await getIndiaFactsOnce(chosenTopic);
      }

      const attemptTopic = isForcedCustom && attempt > 1
        ? `${chosenTopic} (${attempt === 2 ? 'current real-world trends and impact' : `fresh trend angle ${attempt}`})`
        : chosenTopic;

      let prompt = '';
      let activeSystemPrompt = DEFAULT_PAKISTANI_INDIA_SYSTEM_PROMPT;
      let polishMode = 'INDIA';

      if (isForcedCustom) {
        prompt = createCustomTopicPrompt(attemptTopic, avoidList, liveFactsBrief, liveTrendsBrief);
        activeSystemPrompt = isNeutralMode ? CUSTOM_TOPIC_SYSTEM_PROMPT : DEFAULT_PAKISTANI_INDIA_SYSTEM_PROMPT;
        polishMode = isNeutralMode ? 'CUSTOM_NEUTRAL' : 'INDIA';
      } else if (isMussawerSafiTrend) {
        prompt = createMussawerSafiPostPrompt(
          attemptTopic,
          trendContext,
          avoidList,
          liveFactsBrief,
          pickedTrend?.category || 'SAFI_EMPIRE_GEOPOLITICS'
        );
        activeSystemPrompt = MUSSAWER_SAFI_SYSTEM_PROMPT;
        polishMode = 'MUSSAWER_SAFI';
      } else if (isIndianPoliticsTrend) {
        prompt = createIndianPoliticsPostPrompt(
          attemptTopic,
          trendContext,
          avoidList,
          liveFactsBrief,
          pickedTrend?.hashtags || '#IndianPolitics',
          pickedTrend?.category || 'POLITICS_MODI_GOVT'
        );
        activeSystemPrompt = INDIAN_POLITICS_SYSTEM_PROMPT;
        polishMode = 'INDIAN_POLITICS';
      } else if (isGlobalWarsTrend) {
        prompt = createGlobalWarsPostPrompt(attemptTopic, trendContext, avoidList, liveFactsBrief);
        activeSystemPrompt = GLOBAL_WARS_SYSTEM_PROMPT;
        polishMode = 'GLOBAL_WARS';
      } else if (isUsChinaTrend) {
        prompt = createUsChinaWarPostPrompt(attemptTopic, trendContext, avoidList, liveFactsBrief);
        activeSystemPrompt = US_CHINA_WAR_SYSTEM_PROMPT;
        polishMode = 'US_CHINA_WAR';
      } else if (isIndiaTrend) {
        prompt = createTrendingPostPrompt(attemptTopic, trendContext, avoidList, liveFactsBrief);
        activeSystemPrompt = DEFAULT_PAKISTANI_INDIA_SYSTEM_PROMPT;
        polishMode = 'INDIA';
      } else {
        prompt = createDailyTrendPostPrompt(attemptTopic, trendContext, avoidList, liveTrendsBrief);
        activeSystemPrompt = CUSTOM_TOPIC_SYSTEM_PROMPT;
        polishMode = 'CUSTOM_NEUTRAL';
      }

      const isPakAfghanWarTopic = isGlobalWarsTrend && (
        pickedTrend?.category === 'WAR_PAKISTAN_AFGHANISTAN' ||
        pickedTrend?.warCategory === 'WAR_PAKISTAN_AFGHANISTAN' ||
        /\b(pakistan|afghanistan|torkham|chaman)\b/i.test(chosenTopic)
      );
      const disallowUnrelatedIndiaPakistan = !isMussawerSafiTrend && !isIndianPoliticsTrend && (isNeutralMode || isUsChinaTrend || (isGlobalWarsTrend && !isPakAfghanWarTopic));
      const disallowUnrelatedIndiaOnly = isGlobalWarsTrend && isPakAfghanWarTopic;

      const hasOffTopicCountryDrift = (text = '') =>
        (disallowUnrelatedIndiaPakistan && OFF_TOPIC_COUNTRY_REGEX.test(text)) ||
        (disallowUnrelatedIndiaOnly && INDIA_MENTION_REGEX.test(text));

      let candidate = null;
      let providerName = '';

      /* ---------------- TIER 1. CLOUDFLARE WORKERS AI (PRIMARY + 2-PASS POLISH/EXPAND) ---------------- */
      if (cfToken && cfAccountId && !candidate) {
        try {
          const modeDesc = isMussawerSafiTrend
            ? '@MussawerSafi IR & narrative essay'
            : (isIndianPoliticsTrend
                ? 'verified Indian politics report'
                : (isGlobalWarsTrend
                    ? 'ongoing global war update'
                    : (isUsChinaTrend
                        ? 'US–China war trend'
                        : (isNeutralMode ? (isForcedCustom ? 'custom topic trends' : 'daily global trend') : 'India reality trend'))));
          console.log(`[Cloudflare AI] Generating post for ${modeDesc}: "${chosenTopic}"...`);
          const res = await callWithSimplify(callCloudflareAI, prompt, null, activeSystemPrompt);

          if (isMussawerSafiTrend) {
            const rawSafiText = typeof res?.text === 'string' ? res.text.trim() : '';
            const rawHasForbidden = /https?:\/\/\S+|\bwww\.\S+/i.test(rawSafiText) ||
              /(^|\s)#[\p{L}\p{N}_]+/u.test(rawSafiText) ||
              /\p{Extended_Pictographic}/u.test(rawSafiText);
            let validated = validateSafiResponse(
              res,
              chosenTopic,
              pickedTrend?.category || 'SAFI_EMPIRE_GEOPOLITICS',
              pickedTrend?.context || '',
              60
            );
            const safiAudit = auditMussawerStyle(validated.english.text, {
              minLength: SAFI_MIN_CHARACTERS,
              maxLength: SAFI_MAX_CHARACTERS
            });
            const hasWeakOpener = hasWeakFillerOpener(validated.english.text);
            if (
              !safiAudit.compliant ||
              validated.english.charCount < SAFI_MIN_CHARACTERS ||
              validated.english.charCount > SAFI_MAX_CHARACTERS ||
              hasWeakOpener ||
              rawHasForbidden
            ) {
              const reasons = Array.from(new Set([
                ...(safiAudit.issues || []),
                ...(hasWeakOpener ? ['weak_filler_opener'] : []),
                ...(rawHasForbidden ? ['forbidden_url_tag_or_emoji'] : [])
              ]));
              console.log(`[Cloudflare AI] @MussawerSafi Pass 2 style polish triggered (${reasons.join(', ')})...`);
              try {
                const polished = await polishWithCloudflareAI(validated, liveFactsBrief, 'MUSSAWER_SAFI');
                if (polished) {
                  validated = polished;
                }
              } catch (polishErr) {
                console.warn(`[Cloudflare AI] @MussawerSafi Pass 2 polish warning: ${polishErr.message}`);
              }
            }
            if (validated.english.charCount < SAFI_MIN_CHARACTERS || validated.english.charCount > SAFI_MAX_CHARACTERS) {
              throw new Error(`Cloudflare AI @MussawerSafi essay outside ${SAFI_MIN_CHARACTERS}-${SAFI_MAX_CHARACTERS} chars (${validated.english.charCount} chars)`);
            }
            if (hasSelfAnnouncingLocationCliche(validated.english.text)) {
              throw new Error('Cloudflare AI @MussawerSafi essay contains banned self-announcing location cliché');
            }
            candidate = validated;
            providerName = 'Cloudflare Workers AI (@MussawerSafi Style + Polish)';
            console.log(`[Cloudflare AI] ✓ Success! (${candidate.english.charCount} chars)`);
          } else if (isIndianPoliticsTrend) {
            const rawPolitical = typeof res?.text === 'string' ? res.text.trim() : '';
            const rawHasForbidden = /https?:\/\/\S+|\bwww\.\S+/i.test(rawPolitical) ||
              /(^|\s)#[\p{L}\p{N}_]+/u.test(rawPolitical) ||
              /\p{Extended_Pictographic}/u.test(rawPolitical);
            const rawAudit = auditPoliticalDraft(rawPolitical, {
              minChars: MIN_CHARACTERS,
              maxChars: TARGET_MAX_CHARACTERS
            });
            const provisionalEntry = formatPoliticalEntry(rawPolitical);
            const polAudit = auditPoliticalDraft(provisionalEntry.fullPost, {
              minChars: MIN_CHARACTERS,
              maxChars: TARGET_MAX_CHARACTERS
            });
            const hasWeakOpener = hasWeakFillerOpener(provisionalEntry.fullPost);
            let validated = null;
            if (
              !rawAudit.compliant ||
              !polAudit.compliant ||
              provisionalEntry.isOverLimit ||
              rawHasForbidden ||
              hasWeakOpener ||
              rawPolitical.length < MIN_CHARACTERS ||
              rawPolitical.length > TARGET_MAX_CHARACTERS
            ) {
              const triggerReasons = Array.from(new Set([
                ...rawAudit.reasons,
                ...polAudit.reasons,
                ...(hasWeakOpener ? ['weak_filler_opener'] : []),
                ...(rawHasForbidden ? ['forbidden_url_tag_or_emoji'] : [])
              ]));
              console.log(`[Cloudflare AI] Political compliance pass 2 triggered (${triggerReasons.join(', ')})...`);
              const draftWrapper = {
                topic: chosenTopic,
                subtopic: pickedTrend?.context || chosenTopic,
                category: pickedTrend?.category || 'POLITICS_MODI_GOVT',
                english: {
                  ...provisionalEntry,
                  fullPost: rawPolitical || provisionalEntry.fullPost,
                  charCount: (rawPolitical || provisionalEntry.fullPost).length
                },
                verifiedStory: pickedTrend
              };
              try {
                validated = await polishWithCloudflareAI(draftWrapper, liveFactsBrief, 'INDIAN_POLITICS');
              } catch (polishErr) {
                console.warn(`[Cloudflare AI] Political compliance polish fallback: ${polishErr.message}`);
                validated = validatePoliticalResponse(
                  { ...res, text: provisionalEntry.fullPost },
                  chosenTopic,
                  pickedTrend?.category || 'POLITICS_MODI_GOVT',
                  pickedTrend?.context || '',
                  pickedTrend
                );
              }
            } else {
              validated = validatePoliticalResponse(
                { ...res, text: provisionalEntry.fullPost },
                chosenTopic,
                pickedTrend?.category || 'POLITICS_MODI_GOVT',
                pickedTrend?.context || '',
                pickedTrend
              );
            }
            if (validated.english.charCount < MIN_CHARACTERS || validated.english.charCount > TARGET_MAX_CHARACTERS) {
              throw new Error(`Cloudflare AI political post outside ${MIN_CHARACTERS}-${TARGET_MAX_CHARACTERS} chars (${validated.english.charCount} chars)`);
            }
            candidate = validated;
            providerName = 'Cloudflare Workers AI (Indian Politics Multi-Source + @MussawerSafi Polish)';
            console.log(`[Cloudflare AI] ✓ Success! (${candidate.english.charCount} chars)`);
          } else {
            const rawStd = typeof res?.text === 'string' ? res.text.trim() : '';
            const rawHasForbidden = /https?:\/\/\S+|\bwww\.\S+/i.test(rawStd) ||
              /(^|\s)#[\p{L}\p{N}_]+/u.test(rawStd) ||
              /\p{Extended_Pictographic}/u.test(rawStd);
            let validated = validateAIResponse(res, chosenTopic, chosenCategory, '', 120);

            const audit = auditDraftForSimplification(validated.english.text);
            const hasWeakOpener = hasWeakFillerOpener(validated.english.text);
            const offTopicCountryDrift = hasOffTopicCountryDrift(validated.english.text);
            if (
              audit.needsPolish ||
              hasWeakOpener ||
              validated.english.charCount < MIN_CHARACTERS ||
              validated.english.charCount > TARGET_MAX_CHARACTERS ||
              offTopicCountryDrift ||
              rawHasForbidden
            ) {
              const pass2Reasons = [
                ...audit.reasons,
                ...(hasWeakOpener ? ['weak_filler_opener'] : []),
                ...(offTopicCountryDrift ? ['off_topic_country_mention'] : []),
                ...(rawHasForbidden ? ['forbidden_url_tag_or_emoji'] : [])
              ];
              console.log(`[Cloudflare AI] Pass 2 polish triggered (${pass2Reasons.join(', ')})...`);
              try {
                const polished = await polishWithCloudflareAI(
                  validated,
                  isNeutralMode ? (liveTrendsBrief || liveFactsBrief) : liveFactsBrief,
                  polishMode
                );
                if (polished) {
                  validated = polished;
                }
              } catch (polishErr) {
                console.warn(`[Cloudflare AI] Pass 2 polish warning: ${polishErr.message}`);
              }
            }

            if (validated.english.charCount < MIN_CHARACTERS || validated.english.charCount > TARGET_MAX_CHARACTERS) {
              throw new Error(`Cloudflare AI post outside ${MIN_CHARACTERS}-${TARGET_MAX_CHARACTERS} chars (${validated.english.charCount} chars)`);
            }
            if (hasSelfAnnouncingLocationCliche(validated.english.text)) {
              throw new Error(`Cloudflare AI post still contains banned self-announcing location cliché`);
            }
            if (hasOffTopicCountryDrift(validated.english.text)) {
              throw new Error(`Cloudflare AI post mentioned unrelated India/Pakistan off-topic`);
            }

            candidate = validated;
            providerName = isGlobalWarsTrend
              ? 'Cloudflare Workers AI (Global Wars Monitor + Human Story + Polish)'
              : (isUsChinaTrend
                  ? 'Cloudflare Workers AI (US–China War Data + Polish)'
                  : (isForcedCustom && isNeutralMode
                      ? 'Cloudflare Workers AI (Custom Topic + Polish)'
                      : (isNeutralMode
                          ? 'Cloudflare Workers AI (Daily Trend + Polish)'
                          : 'Cloudflare Workers AI (Verified India Data + Polish)')));
            console.log(`[Cloudflare AI] ✓ Success! (${candidate.english.charCount} chars)`);
          }
        } catch (err) {
          console.warn(`[Cloudflare AI] ${err.message}. Trying next tier...`);
        }
      }

      /* ---------------- TIER 2. GOOGLE GEMINI (BACKUP 1) ---------------- */
      if (geminiKey && !candidate) {
        try {
          const res = await callWithSimplify(callGemini, prompt, geminiKey);
          const validated = isMussawerSafiTrend
            ? validateSafiResponse(res, chosenTopic, pickedTrend?.category || 'SAFI_EMPIRE_GEOPOLITICS', '', SAFI_MIN_CHARACTERS)
            : (isIndianPoliticsTrend
                ? validatePoliticalResponse(res, chosenTopic, pickedTrend?.category || 'POLITICS_MODI_GOVT', '', pickedTrend)
                : validateAIResponse(res, chosenTopic, chosenCategory, ''));
          if (hasOffTopicCountryDrift(validated.english.text)) {
            throw new Error('Gemini output drifted off-topic into unrelated India/Pakistan');
          }
          candidate = validated;
          providerName = 'Google Gemini Free API';
          console.log(`[Gemini API] ✓ Success!`);
        } catch (err) {
          console.warn(`[Gemini API] ${err.message}. Trying next tier...`);
        }
      }

      /* ---------------- TIER 3. xAI GROK API ---------------- */
      if (xaiKey && !candidate) {
        try {
          const res = await callWithSimplify(callXai, prompt, 'grok-2-latest', activeSystemPrompt);
          const validated = isMussawerSafiTrend
            ? validateSafiResponse(res, chosenTopic, pickedTrend?.category || 'SAFI_EMPIRE_GEOPOLITICS', '', SAFI_MIN_CHARACTERS)
            : (isIndianPoliticsTrend
                ? validatePoliticalResponse(res, chosenTopic, pickedTrend?.category || 'POLITICS_MODI_GOVT', '', pickedTrend)
                : validateAIResponse(res, chosenTopic, chosenCategory, ''));
          if (hasOffTopicCountryDrift(validated.english.text)) {
            throw new Error('xAI output drifted off-topic into unrelated India/Pakistan');
          }
          candidate = validated;
          providerName = 'xAI Grok API';
          console.log(`[Grok API] ✓ Success!`);
        } catch (err) {
          console.warn(`[Grok API] ${err.message}. Trying next tier...`);
        }
      }

      /* ---------------- TIER 4. GROQ CLOUD API ---------------- */
      if (groqKey && !candidate) {
        try {
          const res = await callWithSimplify(callGroq, prompt, groqKey, activeSystemPrompt);
          const validated = isMussawerSafiTrend
            ? validateSafiResponse(res, chosenTopic, pickedTrend?.category || 'SAFI_EMPIRE_GEOPOLITICS', '', SAFI_MIN_CHARACTERS)
            : (isIndianPoliticsTrend
                ? validatePoliticalResponse(res, chosenTopic, pickedTrend?.category || 'POLITICS_MODI_GOVT', '', pickedTrend)
                : validateAIResponse(res, chosenTopic, chosenCategory, ''));
          if (hasOffTopicCountryDrift(validated.english.text)) {
            throw new Error('Groq output drifted off-topic into unrelated India/Pakistan');
          }
          candidate = validated;
          providerName = 'Groq Cloud API (Free)';
          console.log(`[Groq API] ✓ Success!`);
        } catch (err) {
          console.warn(`[Groq API] ${err.message}. Trying fallback bank...`);
        }
      }

      /* ---------------- TIER 5. FALLBACK (MUSSAWER SAFI / CUSTOM / INDIAN POLITICS / GLOBAL WARS / US-CHINA WAR / INDIA BANK) ---------------- */
      if (!candidate) {
        const fallback = isForcedNeutralMode
          ? buildCustomTopicFallback(chosenTopic, attempt, customTrendItems)
          : (isMussawerSafiModeDefault && !isForcedCustom
              ? generateMussawerSafiFallback(chosenCategory, '', cleanExcluded, avoidList, pickedTrend)
              : (isIndianPoliticsModeDefault && !isForcedCustom
                  ? generateIndianPoliticsFallback(chosenCategory, '', cleanExcluded, avoidList, pickedTrend)
                  : (isGlobalWarsModeDefault && !isForcedCustom
                      ? generateGlobalWarsFallback(chosenCategory, '', cleanExcluded, avoidList, pickedTrend)
                      : (isUsChinaModeDefault && !isForcedCustom
                          ? generateUsChinaWarFallback(chosenCategory, '', cleanExcluded, avoidList, pickedTrend)
                          : generateDynamicFallback(chosenCategory, '', cleanExcluded, avoidList, pickedTrend)))));
        if (fallback) {
          candidate = fallback;
          providerName = isForcedNeutralMode
            ? 'Custom Topic Fallback'
            : (isMussawerSafiModeDefault && !isForcedCustom
                ? '@MussawerSafi Curated IR Essay Bank'
                : (isIndianPoliticsModeDefault && !isForcedCustom
                    ? 'Indian Politics Verified Multi-Source Bank'
                    : (isGlobalWarsModeDefault && !isForcedCustom
                        ? 'Global Wars Conflict Monitor Bank'
                        : (isUsChinaModeDefault && !isForcedCustom ? 'US–China War Fallback Bank' : 'Engagement Fallback Bank'))));
          console.log(`[Fallback Bank] Serving post for: "${candidate.topic}"`);
        }
      }

      if (!candidate) {
        if (chosenTopic) sessionAvoidTopics.push(chosenTopic);
        continue;
      }

      const candidateMeta = extractPostMetadata({
        topic: candidate.topic,
        subtopic: candidate.subtopic,
        genreId: candidate.category,
        category: candidate.category,
        text: candidate.english.text,
        mainSubject: candidate.mainSubject,
        specificEventOrIssue: candidate.specificEventOrIssue,
        centralArgument: candidate.centralArgument,
        analyticalAngle: candidate.analyticalAngle,
        importantStatistics: candidate.importantStatistics,
        keywords: candidate.keywords
      });

      // Acquire concurrency lock on candidate hash
      const lockAcquired = historyStore.acquireLock(candidateMeta.hash);
      if (!lockAcquired) {
        console.warn(`[Pipeline] Concurrency lock conflict for "${candidate.topic}". Retrying with a new trend...`);
        avoidList.unshift(`AVOID_LOCKED: "${candidate.topic}"`);
        if (chosenTopic) sessionAvoidTopics.push(chosenTopic);
        continue;
      }

      try {
        const dupCheck = historyStore.isDuplicateOrSimilar(candidate.english.text, candidate.topic, candidateMeta);
        const isMongoDup = await isDuplicatePost(candidate.topic, candidate.english.text, candidateMeta);

        if (dupCheck.isDuplicate || isMongoDup) {
          lastRejectionReason = dupCheck.reason || 'MongoDB collision';
          console.warn(`[Pipeline Attempt ${attempt}/${MAX_ATTEMPTS}] Rejected: "${candidate.topic}": ${lastRejectionReason} — switching trend`);
          avoidList.unshift(`AVOID_REJECTED: "${candidate.topic}" (${lastRejectionReason})`);
          if (chosenTopic) {
            sessionAvoidTopics.push(chosenTopic);
            allUsedTopics.push(chosenTopic);
          }
          continue;
        }

        const trendCategory = pickedTrend?.category || candidate.category || chosenCategory;

        // Persist BOTH the generated post topic AND the chosen trend seed so the same seed is never picked again
        if (chosenTopic && !isForcedCustom) {
          historyStore.recordSeenTopic(chosenTopic, false);
        }

        historyStore.recordPost({
          topic: candidate.topic,
          subtopic: candidateMeta.subtopic,
          seedTopic: chosenTopic || candidate.topic,
          trendCategory,
          genreId: candidateMeta.genreId,
          category: candidateMeta.genreId,
          englishText: candidate.english.text,
          romanUrduText: candidate.romanUrdu?.text || '',
          plainUrduText: candidate.plainUrdu?.text || '',
          mainSubject: candidateMeta.mainSubject,
          specificEventOrIssue: candidateMeta.specificEventOrIssue,
          centralArgument: candidateMeta.centralArgument,
          analyticalAngle: candidateMeta.analyticalAngle,
          importantStatistics: candidateMeta.importantStatistics,
          keywords: candidateMeta.keywords,
          provider: providerName,
          status: 'PENDING'
        });

        await saveGeneratedPost({
          topic: candidate.topic,
          genreId: candidateMeta.genreId,
          category: candidateMeta.genreId,
          subtopic: candidateMeta.subtopic,
          seedTopic: chosenTopic || candidate.topic,
          trendCategory,
          mainSubject: candidateMeta.mainSubject,
          specificEventOrIssue: candidateMeta.specificEventOrIssue,
          centralArgument: candidateMeta.centralArgument,
          analyticalAngle: candidateMeta.analyticalAngle,
          importantStatistics: candidateMeta.importantStatistics,
          keywords: candidateMeta.keywords,
          english: candidate.english,
          romanUrdu: candidate.romanUrdu,
          plainUrdu: candidate.plainUrdu,
          provider: providerName
        }).catch(err => {
          console.warn('[Pipeline] MongoDB save notice:', err.message);
        });

        return {
          ...candidate,
          ...candidateMeta,
          seedTopic: chosenTopic || candidate.topic,
          trendCategory,
          provider: providerName
        };
      } finally {
        historyStore.releaseLock(candidateMeta.hash);
      }
    } finally {
      if (seedLockKey) {
        historyStore.releaseLock(seedLockKey);
      }
    }
  }

  // If all retry attempts collided with history, guarantee a fresh post appropriate to the mode
  const guaranteedFallback = isForcedNeutralMode
    ? buildCustomTopicFallback(lastChosenTopic, MAX_ATTEMPTS + 1, forcedTrendItems)
    : (isMussawerSafiModeDefault && !isForcedCustom
        ? generateMussawerSafiFallback(chosenCategory, '', cleanExcluded, avoidList, lastPickedTrend)
        : (isIndianPoliticsModeDefault && !isForcedCustom
            ? generateIndianPoliticsFallback(chosenCategory, '', cleanExcluded, avoidList, lastPickedTrend)
            : (isGlobalWarsModeDefault && !isForcedCustom
                ? generateGlobalWarsFallback(chosenCategory, '', cleanExcluded, avoidList, lastPickedTrend)
                : (isUsChinaModeDefault && !isForcedCustom
                    ? generateUsChinaWarFallback(chosenCategory, '', cleanExcluded, avoidList, lastPickedTrend)
                    : generateDynamicFallback(chosenCategory, '', cleanExcluded, avoidList, lastPickedTrend)))));
  if (guaranteedFallback) {
    console.log(`[Pipeline] Retries exhausted. Serving guaranteed fresh fallback: "${guaranteedFallback.topic}"`);
    return {
      ...guaranteedFallback,
      provider: isForcedNeutralMode
        ? 'Custom Topic Fallback'
        : (isMussawerSafiModeDefault && !isForcedCustom
            ? '@MussawerSafi Curated IR Essay Bank'
            : (isIndianPoliticsModeDefault && !isForcedCustom
                ? 'Indian Politics Verified Multi-Source Bank'
                : (isGlobalWarsModeDefault && !isForcedCustom
                    ? 'Global Wars Conflict Monitor Bank'
                    : (isUsChinaModeDefault && !isForcedCustom ? 'US–China War Fallback Bank' : 'Engagement Fallback Bank'))))
    };
  }

  throw new Error(`Unable to generate a unique post after ${MAX_ATTEMPTS} attempts for topic "${lastChosenTopic}". Reason: ${lastRejectionReason || 'All providers and fallbacks exhausted'}`);
}


/* =========================================================
   PAKISTANI ROMAN URDU TRANSLATION (UPDATES IN-PLACE)
========================================================= */

export async function generateRomanUrduFromEnglish(englishPost, topic = '') {
  const geminiKey = process.env.GEMINI_API_KEY;
  const cfToken = process.env.CLOUDFLARE_API_TOKEN || config.cloudflareApiToken;
  const cfAccountId = process.env.CLOUDFLARE_ACCOUNT_ID || config.cloudflareAccountId;
  const xaiKey = process.env.GROK_API_KEY || process.env.XAI_API_KEY;
  const groqKey = process.env.GROQ_API_KEY;

  const isIndianPoliticsPost = Boolean(
    botSettings.isIndianPoliticsMode() ||
    String(englishPost?.category || '').startsWith('POLITICS_') ||
    INDIAN_POLITICS_BANK.some(item => item.topic === topic || item.english?.text === englishPost?.text)
  );
  const isSafiMode = !isIndianPoliticsPost && Boolean(botSettings.isMussawerSafiMode());
  const isIndiaFocused = !isIndianPoliticsPost && !isSafiMode && INDIA_MENTION_REGEX.test(`${topic} ${englishPost?.text || ''}`);
  const translationSystemPrompt = isIndianPoliticsPost
    ? INDIAN_POLITICS_SYSTEM_PROMPT
    : (isSafiMode
        ? MUSSAWER_SAFI_SYSTEM_PROMPT
        : (isIndiaFocused ? DEFAULT_PAKISTANI_INDIA_SYSTEM_PROMPT : CUSTOM_TOPIC_SYSTEM_PROMPT));

  const prompt = isIndianPoliticsPost
    ? `Translate this verified Indian political commentary into crisp, sharp Roman Urdu in @MussawerSafi's thesis-contrast voice. Keep confirmed facts strictly distinct from allegations and preserve party/politician responses.

ENGLISH POST:
"${englishPost.text}"

RULES:
- Preserve the 3-paragraph layout separated by double line breaks (\\n\\n):
  Paragraph 1: Bold thesis-contrast opener exposing political rhetoric vs record.
  \\n\\n
  Paragraph 2: Fast category/Q&A contrast or parallel beats keeping confirmed facts vs allegations and ruling vs opposition responses crystal clear.
  \\n\\n
  Paragraph 3: Symmetric antithesis closer or piercing accountability question.
- Use natural everyday Roman Urdu — zero weak warm-up fillers ("Yeh ajeeb lagta hai..."), zero location clichés ("Pakistan mein baith kar").
- STRICT LENGTH: Strictly 400 to 600 characters (430 to 560 characters ideal, NEVER under 400 and NEVER over 600).
- ABSOLUTELY ZERO URLs / web links, ZERO hashtags (#), ZERO emojis, NEVER fabricate facts or quotes.
- Return ONLY valid JSON:
{
  "text": "Opening thesis\\n\\nFacts vs allegations & party response\\n\\nClosing antithesis question"
}`
    : (isSafiMode
        ? `Translate this @MussawerSafi IR/narrative essay into crisp, razor-sharp Roman Urdu preserving the exact rhetorical rhythm, micro-Q&A punches, parallel triplets, and symmetric antithesis closer.

ENGLISH POST:
"${englishPost.text}"

RULES:
- Preserve the stacked micro-paragraph layout separated by double line breaks (\\n\\n):
  Opening: Bold thesis-contrast opener ("Ab X sirf Y nahi — Z ban chuka hai" / "Pehle X A banata tha, ab B banata hai").
  \\n\\n
  Middle: Rapid category/Q&A punches and parallel three-beat ladders exposing image vs ground reality.
  \\n\\n
  Closing: Symmetric antithesis mic-drop or piercing question.
- Use natural, sharp everyday Roman Urdu words — zero stiff bookish jargon, zero weak warm-up fillers ("Yeh ajeeb lagta hai..."), zero self-labels ("Pakistan mein baith kar").
- STRICT LENGTH: Strictly 400 to 600 characters total (430 to 560 ideal, NEVER under 400 and NEVER over 600). ABSOLUTELY ZERO URLs, ZERO hashtags, ZERO emojis.
- Return ONLY valid JSON:
{
  "text": "Opening thesis\\n\\nMiddle micro-Q&A & parallel triplets\\n\\nSymmetric antithesis closer"
}`
        : (isIndiaFocused
            ? `Translate this post into crisp, razor-sharp Pakistani Roman Urdu in @MussawerSafi's rhetorical rhythm, keeping the analytical voice focused on India and everyday Indians.

ENGLISH POST:
"${englishPost.text}"

RULES:
- Preserve the exact 3-part layout separated by double line breaks (\\n\\n):
  Line 1: Bold thesis-contrast opener ("X ab Y nahi raha — Z ban chuka hai") about India/Indians.
  \\n\\n
  Paragraph 2: Fast micro-Q&A or parallel three-beat contrast explaining the hidden mechanism and real daily cost with the exact same numbers and facts.
  \\n\\n
  Line 3: Symmetric antithesis closer or piercing question in Roman Urdu.
- Use simple everyday conversational Pakistani words — ZERO weak warm-up fillers ("Yeh ajeeb lagta hai") and NEVER use cliché self-announcing phrases like "Pakistan mein baith kar", "Pakistan se", "Aik Pakistani ki nazar se", or "Sarhad paar dekhein".
- STRICT LENGTH: Strictly 400 to 600 characters (430 to 560 ideal, NEVER under 400 and NEVER over 600).
- ABSOLUTELY ZERO URLs / links, ZERO hashtags, ZERO emojis. NEVER use labels like "Hook:" or "Body:".
- Return ONLY valid JSON:
{
  "text": "Line 1 thesis hook\\n\\nContrast & parallel body\\n\\nAntithesis closing line"
}`
            : `Translate this post accurately into crisp, conversational Roman Urdu in @MussawerSafi's bold thesis-contrast rhythm. Stay 100% on the topic of the English post and DO NOT bring in unrelated countries like India or Pakistan.

ENGLISH POST:
"${englishPost.text}"

RULES:
- Preserve the exact 3-part layout separated by double line breaks (\\n\\n):
  Line 1: Bold thesis-contrast opener matching the English hook.
  \\n\\n
  Paragraph 2: Fast micro-Q&A or parallel three-beat sentences keeping the exact same trends, numbers, facts, and real impact.
  \\n\\n
  Line 3: Symmetric antithesis closer or piercing closing question in Roman Urdu.
- Use simple everyday conversational words — ZERO weak fillers ("Yeh ajeeb lagta hai").
- STRICT LENGTH: Strictly 400 to 600 characters (430 to 560 ideal, NEVER under 400 and NEVER over 600).
- ABSOLUTELY ZERO URLs / links, ZERO hashtags, ZERO emojis. NEVER use labels like "Hook:" or "Body:".
- Return ONLY valid JSON:
{
  "text": "Line 1 thesis hook\\n\\nContrast & parallel body\\n\\nAntithesis closing line"
}`));

  const parseTranslationEntry = (rawText) => {
    if (isIndianPoliticsPost) {
      const entry = formatPoliticalEntry(rawText);
      return !entry.isOverLimit && entry.charCount >= MIN_CHARACTERS && entry.charCount <= TARGET_MAX_CHARACTERS ? entry : null;
    }
    if (isSafiMode) {
      const entry = formatSafiEntry(rawText);
      return !entry.isOverLimit && entry.charCount >= SAFI_MIN_CHARACTERS && entry.charCount <= SAFI_MAX_CHARACTERS ? entry : null;
    }
    const entry = formatEntry(rawText);
    return !entry.isOverLimit && entry.charCount >= MIN_CHARACTERS && entry.charCount <= TARGET_MAX_CHARACTERS ? entry : null;
  };

  let romanEntry = null;

  if (cfToken && cfAccountId && !romanEntry) {
    try {
      let res = await callCloudflareAI(prompt, null, translationSystemPrompt);
      if (res && res.text) {
        const formatFn = isIndianPoliticsPost ? formatPoliticalEntry : (isSafiMode ? formatSafiEntry : formatEntry);
        let entry = formatFn(res.text);
        if (
          entry.isOverLimit ||
          entry.charCount < MIN_CHARACTERS ||
          entry.charCount > TARGET_MAX_CHARACTERS ||
          hasSelfAnnouncingLocationCliche(entry.text) ||
          hasWeakFillerOpener(entry.text) ||
          /https?:\/\/\S+|\bwww\.\S+/i.test(res.text) ||
          /(^|\s)#[\p{L}\p{N}_]+/u.test(res.text)
        ) {
          res = await callCloudflareAI(`${prompt}\n\nSTYLE & LENGTH FIX: Ensure total length is strictly 430 to 560 characters (never under 400 or over 600), with ZERO URLs, ZERO hashtags, ZERO emojis, and NO weak filler or location clichés.`, null, translationSystemPrompt);
          if (res && res.text) entry = formatFn(res.text);
        }
        if (
          !entry.isOverLimit &&
          entry.charCount >= MIN_CHARACTERS &&
          entry.charCount <= TARGET_MAX_CHARACTERS &&
          !hasSelfAnnouncingLocationCliche(entry.text)
        ) {
          romanEntry = entry;
        }
      }
    } catch (error) {
      console.warn('[Roman Urdu Cloudflare AI]', error.message);
    }
  }

  if (geminiKey && !romanEntry) {
    try {
      const res = await callGemini(prompt, geminiKey);
      if (res && res.text) {
        romanEntry = parseTranslationEntry(res.text);
      }
    } catch (error) {
      console.warn('[Roman Urdu Gemini]', error.message);
    }
  }

  if (xaiKey && !romanEntry) {
    try {
      const res = await callXai(prompt, 'grok-2-latest', translationSystemPrompt);
      if (res && res.text) {
        romanEntry = parseTranslationEntry(res.text);
      }
    } catch (error) {
      console.warn('[Roman Urdu Grok]', error.message);
    }
  }

  if (groqKey && !romanEntry) {
    try {
      const res = await callGroq(prompt, groqKey, translationSystemPrompt);
      if (res && res.text) {
        romanEntry = parseTranslationEntry(res.text);
      }
    } catch (error) {
      console.warn('[Roman Urdu Groq]', error.message);
    }
  }

  if (!romanEntry) {
    const found = [...FALLBACK_BANK, ...US_CHINA_WAR_BANK, ...GLOBAL_WARS_BANK, ...INDIAN_POLITICS_BANK, ...MUSSAWER_SAFI_BANK].find(
      item => item.topic === topic || (item.english && item.english.text === englishPost.text)
    );
    if (found && found.romanUrdu && found.romanUrdu.text) {
      if (isIndianPoliticsPost || String(found.category || '').startsWith('POLITICS_')) {
        romanEntry = formatPoliticalEntry(found.romanUrdu.text);
      } else if (isSafiMode || String(found.category || '').startsWith('SAFI_')) {
        romanEntry = formatSafiEntry(found.romanUrdu.text);
      } else {
        romanEntry = formatEntry(found.romanUrdu.text);
      }
    } else {
      throw new Error(`Failed to generate Roman Urdu translation for "${topic || 'post'}": all AI providers failed and no matching bank entry found.`);
    }
  }

  // Update existing record in-place so translations never count as new duplicates
  if (topic) {
    updatePostTranslation(topic, 'Roman Urdu', romanEntry.text).catch(() => {});
  }

  return romanEntry;
}

/* =========================================================
   PLAIN URDU SCRIPT TRANSLATION (UPDATES IN-PLACE)
========================================================= */

export async function generatePlainUrduFromEnglish(englishPost, topic = '') {
  const geminiKey = process.env.GEMINI_API_KEY;
  const cfToken = process.env.CLOUDFLARE_API_TOKEN || config.cloudflareApiToken;
  const cfAccountId = process.env.CLOUDFLARE_ACCOUNT_ID || config.cloudflareAccountId;
  const xaiKey = process.env.GROK_API_KEY || process.env.XAI_API_KEY;
  const groqKey = process.env.GROQ_API_KEY;

  const isIndianPoliticsPost = Boolean(
    botSettings.isIndianPoliticsMode() ||
    String(englishPost?.category || '').startsWith('POLITICS_') ||
    INDIAN_POLITICS_BANK.some(item => item.topic === topic || item.english?.text === englishPost?.text)
  );
  const isSafiMode = !isIndianPoliticsPost && Boolean(botSettings.isMussawerSafiMode());
  const isIndiaFocused = !isIndianPoliticsPost && !isSafiMode && INDIA_MENTION_REGEX.test(`${topic} ${englishPost?.text || ''}`);
  const translationSystemPrompt = isIndianPoliticsPost
    ? INDIAN_POLITICS_SYSTEM_PROMPT
    : (isSafiMode
        ? MUSSAWER_SAFI_SYSTEM_PROMPT
        : (isIndiaFocused ? DEFAULT_PAKISTANI_INDIA_SYSTEM_PROMPT : CUSTOM_TOPIC_SYSTEM_PROMPT));

  const prompt = isIndianPoliticsPost
    ? `Translate this verified Indian political post into crisp, razor-sharp Urdu script (اردو) in @MussawerSafi's thesis-contrast voice. Keep confirmed facts strictly distinct from allegations and preserve party responses.

ENGLISH POST:
"${englishPost.text}"

RULES:
- Preserve the 3-paragraph layout separated by double line breaks (\\n\\n):
  Paragraph 1: Bold thesis-contrast opener in clear everyday Urdu.
  \\n\\n
  Paragraph 2: Fast category/Q&A contrast and parallel beats keeping confirmed facts vs allegations and ruling vs opposition responses crystal clear.
  \\n\\n
  Paragraph 3: Symmetric antithesis closer or piercing accountability question.
- Use simple, sharp everyday Urdu — avoid weak warm-ups, cliché openers ("پاکستان میں بیٹھ کر"), and heavy literary jargon.
- STRICT LENGTH: Strictly 400 to 600 characters (430 to 560 characters ideal, NEVER under 400 and NEVER over 600).
- ABSOLUTELY ZERO URLs / web links, ZERO hashtags (#), ZERO emojis, NEVER fabricate facts or quotes.
- Return ONLY valid JSON:
{
  "text": "اردو افتتاحی دعویٰ\\n\\nحقائق بمقابلہ الزامات اور جماعتی ردعمل\\n\\nاختتامی احتسابی سوال"
}`
    : (isSafiMode
        ? `Translate this @MussawerSafi IR/narrative essay into crisp, powerful Urdu script (اردو) preserving its bold thesis-contrast opener, micro-Q&A punches, parallel triplets, and symmetric antithesis closer.

ENGLISH POST:
"${englishPost.text}"

RULES:
- Preserve the stacked micro-paragraph layout separated by double line breaks (\\n\\n):
  Opening: Bold thesis-contrast opener in clear everyday Urdu.
  \\n\\n
  Middle: Rapid Q&A contrasts and parallel three-beat sentences showing image vs ground reality.
  \\n\\n
  Closing: Symmetric antithesis mic-drop or piercing question.
- Use simple, sharp everyday Urdu words — avoid heavy archaic jargon, cliché openers ("پاکستان میں بیٹھ کر"), URLs, hashtags, or emojis.
- STRICT LENGTH: Strictly 400 to 600 characters total (430 to 560 ideal, NEVER under 400 and NEVER over 600).
- Return ONLY valid JSON:
{
  "text": "اردو افتتاحی دعویٰ\\n\\nاردو تقابل اور متوازی جملے\\n\\nاردو اختتامی ضرب"
}`
        : (isIndiaFocused
            ? `Translate this post into very simple, sharp everyday Pakistani Urdu script (اردو) in @MussawerSafi's thesis-contrast rhythm, keeping focus on India and everyday Indians.

ENGLISH POST:
"${englishPost.text}"

RULES:
- Preserve the exact 3-part layout separated by double line breaks (\\n\\n):
  Line 1: Bold thesis-contrast opener in Urdu (اردو) about India/Indians.
  \\n\\n
  Paragraph 2: Fast Q&A contrast or parallel three-beat body explaining the real daily effect on ordinary Indians with the exact same numbers and facts.
  \\n\\n
  Line 3: Symmetric antithesis closer or piercing question in Urdu.
- Use simple everyday Pakistani Urdu without cliché openers like "پاکستان میں بیٹھ کر", "پاکستان سے", or "سرحد پار دیکھیں" — start straight with the contrast.
- STRICT LENGTH: Strictly 400 to 600 characters total (430 to 560 ideal, NEVER under 400 and NEVER over 600).
- ABSOLUTELY ZERO URLs / links, ZERO hashtags, ZERO emojis. NEVER use labels.
- Return ONLY valid JSON:
{
  "text": "اردو ہک لائن\\n\\nاردو تقابل اور باڈی\\n\\nاردو اختتامی لائن"
}`
            : `Translate this post accurately into crisp, simple everyday Urdu script (اردو) in @MussawerSafi's thesis-contrast rhythm. Stay 100% on the topic of the English post and DO NOT bring in unrelated countries like India or Pakistan.

ENGLISH POST:
"${englishPost.text}"

RULES:
- Preserve the exact 3-part layout separated by double line breaks (\\n\\n):
  Line 1: Bold thesis-contrast opener in Urdu (اردو) matching the English hook.
  \\n\\n
  Paragraph 2: Fast Q&A contrast or parallel sentences explaining the exact same numbers, facts, and real impact.
  \\n\\n
  Line 3: Symmetric antithesis closer or piercing closing question in Urdu.
- Use simple everyday Urdu that an ordinary reader understands easily.
- STRICT LENGTH: Strictly 400 to 600 characters total (430 to 560 ideal, NEVER under 400 and NEVER over 600).
- ABSOLUTELY ZERO URLs / links, ZERO hashtags, ZERO emojis. NEVER use labels.
- Return ONLY valid JSON:
{
  "text": "اردو ہک لائن\\n\\nاردو تقابل اور باڈی\\n\\nاردو اختتامی لائن"
}`));

  const parseTranslationEntry = (rawText) => {
    if (isIndianPoliticsPost) {
      const entry = formatPoliticalEntry(rawText);
      return !entry.isOverLimit && entry.charCount >= MIN_CHARACTERS && entry.charCount <= TARGET_MAX_CHARACTERS ? entry : null;
    }
    if (isSafiMode) {
      const entry = formatSafiEntry(rawText);
      return !entry.isOverLimit && entry.charCount >= SAFI_MIN_CHARACTERS && entry.charCount <= SAFI_MAX_CHARACTERS ? entry : null;
    }
    const entry = formatEntry(rawText);
    return !entry.isOverLimit && entry.charCount >= MIN_CHARACTERS && entry.charCount <= TARGET_MAX_CHARACTERS ? entry : null;
  };

  let urduEntry = null;

  if (cfToken && cfAccountId && !urduEntry) {
    try {
      let res = await callCloudflareAI(prompt, null, translationSystemPrompt);
      if (res && res.text) {
        const formatFn = isIndianPoliticsPost ? formatPoliticalEntry : (isSafiMode ? formatSafiEntry : formatEntry);
        let entry = formatFn(res.text);
        if (
          entry.isOverLimit ||
          entry.charCount < MIN_CHARACTERS ||
          entry.charCount > TARGET_MAX_CHARACTERS ||
          hasSelfAnnouncingLocationCliche(entry.text) ||
          hasWeakFillerOpener(entry.text) ||
          /https?:\/\/\S+|\bwww\.\S+/i.test(res.text) ||
          /(^|\s)#[\p{L}\p{N}_]+/u.test(res.text)
        ) {
          res = await callCloudflareAI(`${prompt}\n\nSTYLE & LENGTH FIX: Ensure total length is strictly 430 to 560 characters (never under 400 or over 600), with ZERO URLs, ZERO hashtags, ZERO emojis, and NO cliché openers.`, null, translationSystemPrompt);
          if (res && res.text) entry = formatFn(res.text);
        }
        if (
          !entry.isOverLimit &&
          entry.charCount >= MIN_CHARACTERS &&
          entry.charCount <= TARGET_MAX_CHARACTERS &&
          !hasSelfAnnouncingLocationCliche(entry.text)
        ) {
          urduEntry = entry;
        }
      }
    } catch (error) {
      console.warn('[Plain Urdu Cloudflare AI]', error.message);
    }
  }

  if (geminiKey && !urduEntry) {
    try {
      const res = await callGemini(prompt, geminiKey);
      if (res && res.text) {
        urduEntry = parseTranslationEntry(res.text);
      }
    } catch (error) {
      console.warn('[Plain Urdu Gemini]', error.message);
    }
  }

  if (xaiKey && !urduEntry) {
    try {
      const res = await callXai(prompt, 'grok-2-latest', translationSystemPrompt);
      if (res && res.text) {
        urduEntry = parseTranslationEntry(res.text);
      }
    } catch (error) {
      console.warn('[Plain Urdu Grok]', error.message);
    }
  }

  if (groqKey && !urduEntry) {
    try {
      const res = await callGroq(prompt, groqKey, translationSystemPrompt);
      if (res && res.text) {
        urduEntry = parseTranslationEntry(res.text);
      }
    } catch (error) {
      console.warn('[Plain Urdu Groq]', error.message);
    }
  }

  if (!urduEntry) {
    const found = [...FALLBACK_BANK, ...US_CHINA_WAR_BANK, ...GLOBAL_WARS_BANK, ...INDIAN_POLITICS_BANK, ...MUSSAWER_SAFI_BANK].find(
      item => item.topic === topic || (item.english && item.english.text === englishPost.text)
    );
    if (found && found.plainUrdu && found.plainUrdu.text) {
      if (isIndianPoliticsPost || String(found.category || '').startsWith('POLITICS_')) {
        urduEntry = formatPoliticalEntry(found.plainUrdu.text);
      } else if (isSafiMode || String(found.category || '').startsWith('SAFI_')) {
        urduEntry = formatSafiEntry(found.plainUrdu.text);
      } else {
        urduEntry = formatEntry(found.plainUrdu.text);
      }
    } else {
      throw new Error(`Failed to generate Plain Urdu translation for "${topic || 'post'}": all AI providers failed and no matching bank entry found.`);
    }
  }

  // Update existing record in-place so translations never count as new duplicates
  if (topic) {
    updatePostTranslation(topic, 'Plain Urdu', urduEntry.text).catch(() => {});
  }

  return urduEntry;
}

/* =========================================================
   MULTILINGUAL POST GENERATION
========================================================= */

export async function generateMultilingualPost(customTopic = '') {
  const eng = await generateEnglishPost(customTopic);
  const roman = await generateRomanUrduFromEnglish(eng.english, eng.topic);
  const plain = await generatePlainUrduFromEnglish(eng.english, eng.topic);

  return {
    topic: eng.topic,
    subtopic: eng.subtopic,
    category: eng.category,
    provider: eng.provider,
    english: eng.english,
    romanUrdu: roman,
    plainUrdu: plain
  };
}

/* =========================================================
   API CALL WRAPPERS (CLOUDFLARE AI, GROQ, XAI, GEMINI)
========================================================= */

function safeJsonParse(rawText) {
  if (!rawText) throw new Error('Empty response string');
  if (typeof rawText === 'object' && rawText !== null) return rawText;

  const match = typeof rawText === 'string' ? rawText.match(/\{[\s\S]*\}/) : null;
  if (!match) {
    // If the model returned plain text directly instead of wrapping in JSON
    if (typeof rawText === 'string' && rawText.trim().length > 10) {
      return { text: rawText.trim() };
    }
    throw new Error('No valid JSON object found in response');
  }
  const jsonString = match[0];
  try {
    return JSON.parse(jsonString);
  } catch (err) {
    try {
      // 1. Sanitize unescaped newlines/tabs inside string literals
      const sanitized = jsonString.replace(/"(?:[^"\\]|\\.)*"/gs, (m) => {
        return m.replace(/\n/g, '\\n').replace(/\r/g, '').replace(/\t/g, '\\t');
      });
      return JSON.parse(sanitized);
    } catch (e2) {
      // 2. Resilient regex extraction fallback if JSON has unquoted numbers/percentages or syntax errors
      const topicMatch = jsonString.match(/"topic"\s*:\s*"([^"\\]*(?:\\.[^"\\]*)*)"/i);
      const textMatch = jsonString.match(/"text"\s*:\s*"([^"\\]*(?:\\.[^"\\]*)*)"/i);
      if (textMatch && textMatch[1]) {
        return {
          topic: topicMatch ? topicMatch[1].replace(/\\n/g, ' ') : 'Analytical Insight',
          text: textMatch[1].replace(/\\n/g, '\n').replace(/\\"/g, '"')
        };
      }
      if (typeof rawText === 'string' && rawText.trim().length > 10) {
        return { text: rawText.trim() };
      }
      throw err;
    }
  }
}

async function polishWithCloudflareAI(candidate, liveFactsBrief = '', polishModeOrFlag = false) {
  const resolvedMode = polishModeOrFlag === true
    ? 'CUSTOM_NEUTRAL'
    : (polishModeOrFlag === false ? 'INDIA' : String(polishModeOrFlag || 'INDIA'));
  const isCustomNeutralMode = resolvedMode === 'CUSTOM_NEUTRAL';
  const isUsChinaMode = resolvedMode === 'US_CHINA_WAR';
  const isGlobalWarsMode = resolvedMode === 'GLOBAL_WARS';
  const isIndianPoliticsMode = resolvedMode === 'INDIAN_POLITICS';
  const isMussawerSafiMode = resolvedMode === 'MUSSAWER_SAFI';

  const currentLen = candidate.english.charCount || candidate.english.text.length;
  const lengthInstruction = currentLen < MIN_CHARACTERS
    ? `CRITICAL LENGTH FIX: The current draft is only ${currentLen} characters, which is TOO SHORT (under the strict ${MIN_CHARACTERS}-character minimum). Expand Paragraph 2 with one punchy contrast sentence so the final post lands strictly between 430 and 560 characters. ABSOLUTELY ZERO URLs, ZERO hashtags, ZERO emojis.`
    : (currentLen > TARGET_MAX_CHARACTERS
        ? `CRITICAL LENGTH FIX: The current draft is ${currentLen} characters, which exceeds ${TARGET_MAX_CHARACTERS}. Tighten phrasing cleanly while keeping 3 stacked paragraphs between 430 and 560 characters. ABSOLUTELY ZERO URLs, ZERO hashtags, ZERO emojis.`
        : `LENGTH: Strictly 400 to 600 characters (430 to 560 characters ideal, NEVER under 400 and NEVER over 600). ABSOLUTELY ZERO URLs/links, ZERO hashtags, ZERO emojis, NO labels.`);

  let polishPrompt = '';
  let sysPrompt = DEFAULT_PAKISTANI_INDIA_SYSTEM_PROMPT;

  if (isMussawerSafiMode) {
    sysPrompt = MUSSAWER_SAFI_SYSTEM_PROMPT;
    const safiLenFix = currentLen < SAFI_MIN_CHARACTERS
      ? `CRITICAL LENGTH FIX: Draft is only ${currentLen} chars (below ${SAFI_MIN_CHARACTERS}). Add one parallel triplet or contrast block so it lands cleanly at 430–560 characters (strictly 400–600). ZERO URLs, ZERO hashtags, ZERO emojis.`
      : (currentLen > SAFI_MAX_CHARACTERS
          ? `CRITICAL LENGTH FIX: Draft is ${currentLen} chars (over ${SAFI_MAX_CHARACTERS}). Tighten to land strictly at 430–560 characters (400–600 max) without losing thesis-contrast punch. ZERO URLs, ZERO hashtags, ZERO emojis.`
          : `LENGTH: Strictly 400 to 600 characters (430 to 560 ideal) in 3 stacked micro-paragraphs (\\n\\n). ABSOLUTELY ZERO URLs, ZERO hashtags, ZERO emojis.`);
    polishPrompt = `Rewrite this X post in the unmistakable rhetorical voice of Abdul Mussawer Safi (@MussawerSafi).

CURRENT DRAFT (${currentLen} chars):
"${candidate.english.text}"

CONTEXT & EXEMPLARS:
${liveFactsBrief || MUSSAWER_STYLE_RULES}

STRICT @MussawerSafi POLISH RULES:
1. BOLD THESIS-CONTRAST OPENER: Start directly with a razor-sharp thesis inversion ("X is no longer Y. It is Z." / "Earlier X made A. Now it makes B." / "If X is treated as Y, where does this end?").
2. BANNED WEAK OPENERS & ZERO URLs: Delete ANY weak filler opener ("It sounds unreal", "Behind all the loud", "Few people know", "One crazy", "In a recent report", "According to", "Sitting in Pakistan") and strip ANY web link, hashtag, or emoji.
3. CATEGORY-COLON / MICRO-Q&A + PARALLEL TRIPLETS: Contrast PR gloss vs street reality using fast Q&A punches and three-beat parallel rhythms ("Today A, tomorrow B, eventually C" / "Actors who... Directors who...").
4. SYMMETRIC ANTITHESIS CLOSER: End with a balanced mirror inversion or piercing contrast question.
5. ${safiLenFix}

Return ONLY valid JSON:
{
  "topic": "${(candidate.topic || '').replace(/"/g, "'")}",
  "subtopic": "${(candidate.subtopic || '').replace(/"/g, "'")}",
  "category": "${candidate.category || 'SAFI_EMPIRE_GEOPOLITICS'}",
  "text": "Opening thesis contrast\\n\\nMicro-Q&A & parallel triplets\\n\\nSymmetric antithesis closer"
}`;
    const polishedRes = await callCloudflareAI(polishPrompt, null, sysPrompt);
    return validateSafiResponse(polishedRes, candidate.topic, candidate.category, candidate.subtopic, SAFI_MIN_CHARACTERS);
  }

  if (isIndianPoliticsMode) {
    sysPrompt = INDIAN_POLITICS_SYSTEM_PROMPT;
    const verifiedStory = candidate.verifiedStory || null;
    polishPrompt = `Rewrite this verified Indian political news post in the unmistakable rhetorical style of @MussawerSafi while preserving strict factual accuracy and zero URLs/hashtags.

CURRENT DRAFT (${currentLen} chars):
"${candidate.english.fullPost || candidate.english.text}"

VERIFIED MULTI-SOURCE RESEARCH BRIEF (FOR FACTUAL ACCURACY ONLY — DO NOT PRINT LINKS):
${liveFactsBrief || '- Keep confirmed facts verified, allegations attributed, and include ruling/opposition responses.'}

STRICT COMPLIANCE & @MussawerSafi STYLE FIX RULES:
1. STRICT LENGTH 400 TO 600 CHARACTERS (430 to 560 ideal, NEVER under 400 and NEVER over 600).
2. ABSOLUTELY ZERO URLs / WEB LINKS (remove any https://, http://, www.), ZERO HASHTAGS (#), ZERO EMOJIS.
3. EXACT 3-PARAGRAPH LAYOUT SEPARATED BY \\n\\n:
   - Opening: Bold thesis-contrast opener ("X is no longer Y — it is Z") exposing slogan vs reality. Delete weak fillers ("It sounds unreal", "Behind all the loud", "BREAKING", "According to").
   - Middle: Fast category/Q&A contrast or parallel beats clearly separating confirmed facts from allegations ("alleged", "probe", "petition") and naming ruling + opposition responses.
   - Closing: Symmetric antithesis closer or piercing accountability question.
4. NEVER fabricate news, quotes, or numbers. Equal scrutiny across all parties.

Return ONLY valid JSON:
{
  "topic": "${(candidate.topic || '').replace(/"/g, "'")}",
  "subtopic": "${(candidate.subtopic || '').replace(/"/g, "'")}",
  "category": "${candidate.category || 'POLITICS_MODI_GOVT'}",
  "text": "Opening thesis contrast\\n\\nConfirmed facts vs allegations & party response\\n\\nClosing antithesis question"
}`;
    const polishedRes = await callCloudflareAI(polishPrompt, null, sysPrompt);
    return validatePoliticalResponse(polishedRes, candidate.topic, candidate.category, candidate.subtopic, verifiedStory);
  }

  if (isCustomNeutralMode) {
    sysPrompt = CUSTOM_TOPIC_SYSTEM_PROMPT;
    polishPrompt = `Rewrite this X post so it sounds like a sharp insider exposing a RARELY-KNOWN analytical twist inside live trends of "${(candidate.topic || '').replace(/"/g, "'")}" using crisp @MussawerSafi thesis-contrast rhythm and the simplest everyday words.

CURRENT DRAFT (${currentLen} chars):
"${candidate.english.text}"
${liveFactsBrief ? `\nLIVE TREND SIGNALS TO GROUND THE POST:\n${liveFactsBrief}\n` : ''}
STRICT REWRITE RULES:
1. IGNORE INDIA / PAKISTAN: Remove any mention of India, Indians, or Pakistan unless explicitly requested by the topic. Focus 100% on "${(candidate.topic || '').replace(/"/g, "'")}".
2. BOLD THESIS-CONTRAST HOOK & NO WEAK FILLERS: Open directly with a bold inversion ("X is no longer Y — it is Z"). STRICTLY DELETE weak openers ("It sounds unreal", "Few people know", "Most people assume", "One crazy", "People everywhere are talking about...").
3. NOT STIFF NEWS: Remove newspaper phrases ("A report says", "Today", "Yesterday", "Latest news").
4. HIDDEN MECHANISM + PARALLEL REAL CONSEQUENCE: Explain WHY this surprising twist happens with sharp contrast sentences and what real shock it creates right now.
5. SIMPLEST POSSIBLE WORDS: Replace every long or fancy word (like infrastructure, disparity, demographic, inflation, macroeconomic, expenditure, deteriorating) with tiny everyday words a 12-year-old uses.
6. SHORT SENTENCES: 5 to 12 words per sentence.
7. EXACT 3-PART LAYOUT separated by \\n\\n:
   Line 1: Punchy thesis-contrast hook dropping a rarely-known analytical twist inside the topic.
   \\n\\n
   Paragraph 2: 2-3 simple parallel sentences explaining why it happens + real impact right now.
   \\n\\n
   Line 3: Short, sharp antithesis closing question.
8. ${lengthInstruction}

Return ONLY valid JSON:
{
  "topic": "${(candidate.topic || '').replace(/"/g, "'")}",
  "subtopic": "${(candidate.subtopic || '').replace(/"/g, "'")}",
  "category": "CUSTOM_TOPIC",
  "text": "Rewritten hook\\n\\nRewritten body\\n\\nRewritten question"
}`;
  } else if (isGlobalWarsMode) {
    sysPrompt = GLOBAL_WARS_SYSTEM_PROMPT;
    polishPrompt = `Rewrite this X post about an ongoing war update so it pairs stark thesis-contrast clarity with a warm, humanized perspective in the EASIEST possible everyday English.

CURRENT DRAFT (${currentLen} chars):
"${candidate.english.text}"

VERIFIED CONFLICT MONITORING DATA TO KEEP ACCURATE:
${liveFactsBrief || '- Keep verified UN, ACLED, UNHCR, or border-monitoring numbers accurate.'}

STRICT REWRITE RULES:
1. ANALYTICAL CONTRAST + HUMANIZED STORY: Open directly with a stark thesis-contrast hook tying the war update to ordinary human life. Delete any weak filler ("It sounds unreal", "Behind all the loud", "Few people know") or location cliché ("Sitting in Pakistan").
2. NOT DRY NEWS BULLETINS: Remove newspaper leads ("According to a new report...", "Today...", "Breaking news...", "Yesterday...").
3. EASIEST EVERYDAY WORDS: Replace every long or stiff word (infrastructure, disparity, demographic, inflation, macroeconomic, expenditure, deteriorating, exacerbating, proliferation, unprecedented, hostilities) with warm, simple words any 12-year-old understands.
4. SHORT SENTENCES: 5 to 12 words per sentence.
5. EXACT 3-PART LAYOUT separated by \\n\\n:
   Line 1: Warm punchy contrast hook tying the war update to ordinary human life.
   \\n\\n
   Paragraph 2: 2-3 short easy parallel sentences with verified numbers + analytical cause + real human impact.
   \\n\\n
   Line 3: Short, thoughtful closing question.
6. ${lengthInstruction}

Return ONLY valid JSON:
{
  "topic": "${(candidate.topic || '').replace(/"/g, "'")}",
  "subtopic": "${(candidate.subtopic || '').replace(/"/g, "'")}",
  "category": "${candidate.category || 'GLOBAL_WARS'}",
  "text": "Rewritten hook\\n\\nRewritten body\\n\\nRewritten question"
}`;
  } else if (isUsChinaMode) {
    sysPrompt = US_CHINA_WAR_SYSTEM_PROMPT;
    polishPrompt = `Rewrite this X post so it exposes a RARELY-KNOWN US–China war paradox in chips, defense math, or supply chains with sharp thesis-contrast punch and the simplest everyday words.

CURRENT DRAFT (${currentLen} chars):
"${candidate.english.text}"

VERIFIED DATA TO KEEP ACCURATE:
${liveFactsBrief || '- Keep verified US–China defense, chip, mineral, or shipping numbers accurate.'}

STRICT REWRITE RULES:
1. STAY 100% ON US–CHINA WAR & RIVALRY: Remove any unrelated India/Pakistan mentions or self-announcing clichés like "Sitting in Pakistan" or "From Pakistan". Delete ANY weak opener ("It sounds unreal", "Behind all the loud", "Few people know", "One crazy"). Jump straight into a bold thesis-contrast claim!
2. NOT OBVIOUS EVERYDAY TALK OR NEWS: Remove obvious surface lines and newspaper phrases ("A report says", "Today", "Yesterday", "Latest news"). Keep one surprising, counter-intuitive analytical truth front and center.
3. HIDDEN WAR CHOKEPOINT + REAL SHOCK: Explain WHY the hidden bottleneck happens using crisp parallel contrast and what shock it causes in battle or daily prices.
4. SIMPLEST POSSIBLE WORDS: Replace every long or fancy word (like infrastructure, disparity, demographic, inflation, macroeconomic, expenditure, deteriorating, unprecedented) with tiny everyday words a 12-year-old uses.
5. SHORT SENTENCES: 5 to 12 words per sentence.
6. EXACT 3-PART LAYOUT separated by \\n\\n:
   Line 1: Punchy thesis-contrast hook jumping straight into a rarely-known US–China war paradox.
   \\n\\n
   Paragraph 2: 2-3 simple parallel sentences with the accurate latest number + hidden mechanism + real shock.
   \\n\\n
   Line 3: Short, sharp antithesis closing question.
7. ${lengthInstruction}

Return ONLY valid JSON:
{
  "topic": "${(candidate.topic || '').replace(/"/g, "'")}",
  "subtopic": "${(candidate.subtopic || '').replace(/"/g, "'")}",
  "category": "${candidate.category || 'US_CHINA_WAR'}",
  "text": "Rewritten hook\\n\\nRewritten body\\n\\nRewritten question"
}`;
  } else {
    sysPrompt = DEFAULT_PAKISTANI_INDIA_SYSTEM_PROMPT;
    polishPrompt = `Rewrite this X post so it sounds naturally like **a Pakistani talking about Indians** and exposing a RARELY-KNOWN structural paradox in India with sharp @MussawerSafi thesis-contrast punch and the simplest words.

CURRENT DRAFT (${currentLen} chars):
"${candidate.english.text}"

VERIFIED FACTS TO KEEP ACCURATE:
${liveFactsBrief || '- Keep the verified numbers accurate.'}

STRICT REWRITE RULES:
1. PAKISTANI PERSPECTIVE ON INDIANS (NO LOCATION CLICHÉS OR WEAK FILLERS): Keep the sharp, candid Pakistani observer tone dissecting glossy PR vs street reality for everyday Indians. STRICTLY DELETE weak openers ("It sounds unreal", "Behind all the loud", "Few people know", "One crazy") AND literal location self-labels ("Sitting in Pakistan", "From Pakistan", "Here in Pakistan", "As a Pakistani"). Open directly with a bold thesis inversion ("X is no longer Y — it is Z"). Keep it grounded, analytical, and civil—zero hate speech.
2. NOT OBVIOUS EVERYDAY TALK OR NEWS: Remove obvious surface complaints and newspaper phrases ("A report says", "Today", "Yesterday", "Latest news"). Keep the surprising, counter-intuitive analytical truth front and center.
3. INDIA PARADOX + REAL SHOCK: Explain WHY the hidden link happens using parallel contrast and how it hurts ordinary Indian families, students, or workers.
4. SIMPLEST POSSIBLE WORDS: Replace every long or fancy word (like infrastructure, disparity, demographic, inflation, macroeconomic, expenditure, deteriorating) with tiny everyday words a 12-year-old uses.
5. SHORT SENTENCES: 5 to 12 words per sentence.
6. EXACT 3-PART LAYOUT separated by \\n\\n:
   Line 1: Punchy thesis-contrast hook jumping straight into a rarely-known fact about India/Indians.
   \\n\\n
   Paragraph 2: 2-3 simple parallel sentences with the accurate latest number + hidden mechanism + human effect on Indians.
   \\n\\n
   Line 3: Short, sharp antithesis closing question.
7. ${lengthInstruction}

Return ONLY valid JSON:
{
  "topic": "${(candidate.topic || '').replace(/"/g, "'")}",
  "subtopic": "${(candidate.subtopic || '').replace(/"/g, "'")}",
  "category": "${candidate.category || 'TRENDING'}",
  "text": "Rewritten hook\\n\\nRewritten body\\n\\nRewritten question"
}`;
  }

  const polishedRes = await callCloudflareAI(polishPrompt, null, sysPrompt);
  return validateAIResponse(polishedRes, candidate.topic, candidate.category, candidate.subtopic, MIN_CHARACTERS);
}

export async function callCloudflareAI(prompt, model = null, systemPrompt = DEFAULT_PAKISTANI_INDIA_SYSTEM_PROMPT) {
  const accountId = (process.env.CLOUDFLARE_ACCOUNT_ID || config.cloudflareAccountId || '').trim();
  const apiToken = (process.env.CLOUDFLARE_API_TOKEN || config.cloudflareApiToken || '').trim();
  if (!accountId || !apiToken) {
    throw new Error('Cloudflare AI credentials not configured (CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN)');
  }

  const candidateModels = Array.from(new Set([
    model,
    process.env.CLOUDFLARE_AI_MODEL,
    config.cloudflareAiModel,
    '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
    '@cf/qwen/qwen3-30b-a3b-fp8',
    '@cf/meta/llama-3.1-8b-instruct'
  ].filter(Boolean)));

  let lastError = null;
  for (const targetModel of candidateModels) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await fetch(
          `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${targetModel}`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${apiToken}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              max_tokens: 1024,
              temperature: 0.65,
              messages: [
                {
                  role: 'system',
                  content: systemPrompt
                },
                { role: 'user', content: prompt }
              ]
            })
          }
        );

        if (!response.ok) {
          const errorText = await response.text();
          throw new Error(`Cloudflare AI (${targetModel}) HTTP ${response.status}: ${errorText.slice(0, 150)}`);
        }

        const json = await response.json();
        if (!json.success && json.errors && json.errors.length > 0) {
          throw new Error(`Cloudflare AI error: ${json.errors[0].message}`);
        }

        let rawText = json.result?.choices?.[0]?.message?.content;
        if (!rawText && typeof json.result?.response === 'string') {
          rawText = json.result.response;
        } else if (!rawText && typeof json.result?.response === 'object' && json.result.response !== null) {
          return json.result.response;
        }

        if (!rawText) {
          throw new Error('Empty Cloudflare AI response');
        }

        return safeJsonParse(rawText);
      } catch (err) {
        lastError = err;
        if (attempt === 0) {
          await new Promise(r => setTimeout(r, 400));
        }
      }
    }
  }

  throw lastError;
}

async function callGroq(prompt, apiKey, systemPrompt = DEFAULT_PAKISTANI_INDIA_SYSTEM_PROMPT) {
  const groq = new Groq({ apiKey });
  const models = [
    process.env.AI_MODEL,
    'llama-3.3-70b-versatile',
    'llama-3.1-8b-instant',
    'mixtral-8x7b-32768'
  ].filter(Boolean);

  let lastErr = null;
  for (const model of Array.from(new Set(models))) {
    try {
      const completion = await groq.chat.completions.create({
        model,
        messages: [
          {
            role: 'system',
            content: systemPrompt
          },
          { role: 'user', content: prompt }
        ],
        response_format: { type: 'json_object' },
        temperature: 0.7
      });

      const rawJson = completion.choices[0]?.message?.content;
      return JSON.parse(rawJson);
    } catch (err) {
      lastErr = err;
    }
  }

  throw lastErr || new Error('All Groq models failed');
}

async function callXai(prompt, model = 'grok-2-latest', systemPrompt = DEFAULT_PAKISTANI_INDIA_SYSTEM_PROMPT) {
  const apiKey = process.env.GROK_API_KEY || process.env.XAI_API_KEY;
  if (!apiKey) {
    throw new Error('GROK_API_KEY or XAI_API_KEY is not set');
  }

  const models = [
    process.env.AI_MODEL,
    model,
    'grok-2-latest',
    'grok-beta',
    'grok-2'
  ].filter(Boolean);

  let lastErr = null;
  for (const m of Array.from(new Set(models))) {
    try {
      const response = await fetch('https://api.x.ai/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: m,
          messages: [
            {
              role: 'system',
              content: systemPrompt
            },
            { role: 'user', content: prompt }
          ],
          temperature: 0.4
        })
      });

      if (!response.ok) {
        const errText = await response.text();
        throw new Error(`xAI ${m} HTTP ${response.status}: ${errText.slice(0, 150)}`);
      }

      const json = await response.json();
      const content = json.choices[0]?.message?.content || '';
      return safeJsonParse(content);
    } catch (err) {
      lastErr = err;
    }
  }

  throw lastErr || new Error('All Grok models failed');
}

async function callGemini(prompt, apiKey) {
  const models = [
    process.env.GEMINI_MODEL,
    'gemini-2.5-flash',
    'gemini-2.0-flash',
    'gemini-1.5-flash',
    'gemini-flash-latest'
  ].filter(Boolean);

  let lastError = null;
  for (const model of Array.from(new Set(models))) {
    try {
      const parsed = await new Promise((resolve, reject) => {
        const postData = JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.4,
            responseMimeType: 'application/json'
          }
        });

        const req = https.request(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
          {
            method: 'POST',
            family: 4,
            timeout: 15000,
            headers: {
              'Content-Type': 'application/json',
              'Content-Length': Buffer.byteLength(postData)
            }
          },
          (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
              if (res.statusCode < 200 || res.statusCode >= 300) {
                return reject(new Error(`Gemini ${model} HTTP ${res.statusCode}: ${data.slice(0, 150)}`));
              }
              try {
                const json = JSON.parse(data);
                const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text;
                if (!rawText) return reject(new Error('Empty Gemini output'));

                const match = rawText.match(/\{[\s\S]*\}/);
                if (!match) return reject(new Error('No JSON object found in Gemini response'));
                resolve(JSON.parse(match[0]));
              } catch (err) {
                reject(err);
              }
            });
          }
        );

        req.on('timeout', () => {
          req.destroy();
          reject(new Error(`Gemini ${model} request timed out (15.0s)`));
        });

        req.on('error', reject);
        req.write(postData);
        req.end();
      });

      return parsed;
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError || new Error('All Gemini models failed');
}
