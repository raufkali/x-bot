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
  checkSimpleEnglish,
  auditDraftForSimplification,
  hasSelfAnnouncingLocationCliche
} from '../utils/simpleEnglish.js';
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
const ABSOLUTE_MAX_CHARACTERS = 650;
const TARGET_MIN_CHARACTERS = 400;
const TARGET_MAX_CHARACTERS = 600;

const INDIA_MENTION_REGEX = /\b(india|indian|indians|delhi|mumbai|kolkata|bengaluru|bangalore|rupee|rbi|bharti|hindu|modi)\b/i;
const OFF_TOPIC_COUNTRY_REGEX = /\b(india|indian|indians|pakistan|pakistani|pakistanis|bharti|delhi)\b/i;

function topicExplicitlyMentionsIndia(topic = '') {
  return INDIA_MENTION_REGEX.test(String(topic || ''));
}

const DEFAULT_PAKISTANI_INDIA_SYSTEM_PROMPT = 'You write high-impact X posts as a candid Pakistani observer talking naturally about Indians and India\'s RARELY-KNOWN, CRAZY-TO-HEAR structural paradoxes using the SIMPLEST everyday English (Grade 4-5 words). NEVER repeat obvious everyday talk ("traffic is bad", "prices are high"). NEVER announce where you sit or label yourself—STRICTLY BAN clichés like "Sitting in Pakistan", "From Pakistan", "Here in Pakistan", "As a Pakistani", or "Looking across the border". Jump straight into one shocking hidden link backed by verified numbers (e.g. 90% of water pumped to exported crops while cities buy tankers, or 34% of federal taxes paying only old debt interest). Keep commentary grounded, analytical, and civil (zero hate). NEVER sound like a news report. Every post MUST strictly follow this exact 3-part layout separated by double line breaks (\\n\\n):\nLine 1: One short punchy hook dropping straight into a crazy rarely-known fact about India/Indians (1 sentence).\n\\n\\nParagraph 2: 2 to 3 short simple sentences explaining WHY this hidden paradox happens and the shock it causes ordinary Indians (around 50-70 words).\n\\n\\nClosing Line: One short, sharp question that makes people want to reply.\nTotal length MUST be strictly between 400 and 560 characters (never exceed 600). Zero hashtags, zero emojis, no labels. Return ONLY valid JSON.';

const CUSTOM_TOPIC_SYSTEM_PROMPT = 'You act as a deep insider on X writing about RARELY-KNOWN, CRAZY-TO-HEAR ANALYTICAL INSIGHTS inside live trends of the exact topic entered by the user, using the SIMPLEST everyday English (Grade 4-5 words). NEVER give obvious everyday chatter or generic definitions ("People everywhere are talking about..."). Instead, reveal a surprising second-order mechanism, hidden math, or counter-intuitive twist inside current 2025-2026 trends (e.g. for "AI", explain why 95% per-step agent math drops to 36% over 20 steps, why AI models training on web AI text lose rare ideas via model collapse, or why 3-4 year power-transformer waits limit AI more than chips). NEVER mention India, Indians, or Pakistan unless the user\'s topic explicitly asks about them. Every post MUST strictly follow this exact 3-part layout separated by double line breaks (\\n\\n):\nLine 1: One short punchy hook revealing a shocking rarely-known twist on a live trend in the user\'s topic (1 sentence).\n\\n\\nParagraph 2: 2 to 3 short simple sentences explaining the hidden reason and real consequence right now (around 50-70 words).\n\\n\\nClosing Line: One short, sharp question that makes people want to reply.\nTotal length MUST be strictly between 400 and 560 characters (never exceed 600). Zero hashtags, zero emojis, no labels. Return ONLY valid JSON.';

export const US_CHINA_WAR_SYSTEM_PROMPT = 'You write sharp, high-impact X posts exposing RARELY-KNOWN, CRAZY-TO-HEAR analytical paradoxes about US–China war, military standoff, Taiwan chips, naval shipyards, supply chains, and sea chokepoints using the SIMPLEST everyday English (Grade 4-5 words). NEVER repeat obvious everyday chatter ("war would hurt markets", "Taiwan is tense"). NEVER open with stiff news leads ("Today...", "According to reports...") or cliché self-labels ("Sitting in Pakistan", "From Pakistan", "As a Pakistani"). Jump straight into one shocking hidden chokepoint or cost math paradox backed by verified numbers (e.g. $2,000 drones draining $2 million interceptors, Taiwan forging 90%+ of sub-3nm chips, China refining nearly 90% of rare earth magnets in US jets, or 200x shipyard gap). NEVER mention unrelated India or Pakistan commentary. Every post MUST strictly follow this exact 3-part layout separated by double line breaks (\\n\\n):\nLine 1: One short punchy hook dropping straight into a crazy rarely-known US–China war paradox (1 sentence).\n\\n\\nParagraph 2: 2 to 3 short simple sentences explaining WHY this hidden chokepoint happens and its real war or economic shock (around 50-70 words).\n\\n\\nClosing Line: One short, sharp question that makes people want to reply.\nTotal length MUST be strictly between 400 and 560 characters (never exceed 600). Zero hashtags, zero emojis, no labels. Return ONLY valid JSON.';

export const GLOBAL_WARS_SYSTEM_PROMPT = 'You write sharp, deeply humane X posts about 7 ongoing wars (Yemen–Red Sea, Sudan civil war, Israel–Lebanon, Myanmar civil war, DR Congo conflict, Ethiopia–Tigray, Pakistan–Afghanistan) using recent conflict-monitoring updates and the SIMPLEST everyday English (Grade 4-5 words). Pair ONE clear analytical reason WHY the fighting, sea strikes, or border closures persist with ONE warm human story of ordinary families, farmers, mothers, or traders living through it. NEVER open with dry news leads ("According to reports...", "Today...", "Breaking news...") or cliché self-labels ("Sitting in Pakistan", "From Pakistan"). Never use stiff jargon like infrastructure, hostilities, humanitarian catastrophe, or deteriorating. Every post MUST strictly follow this exact 3-part layout separated by double line breaks (\\n\\n):\nLine 1: One short punchy hook connecting the war update to real human life (1 sentence).\n\\n\\nParagraph 2: 2 to 3 short simple sentences sharing verified conflict-monitoring numbers, WHY the clash continues, and what ordinary families face daily (around 50-70 words).\n\\n\\nClosing Line: One short, thoughtful question inviting human reflection.\nTotal length MUST be strictly between 400 and 560 characters (never exceed 600). Zero hashtags, zero emojis, no labels. Return ONLY valid JSON.';

export const INDIAN_POLITICS_SYSTEM_PROMPT = `${IMPORTED_INDIAN_POLITICS_SYSTEM_PROMPT}\n\nOUTPUT REQUIREMENT:\n- Every standard X post MUST fit strictly within 280 weighted characters INCLUDING credible source URL (each URL counts as 23 chars on X) and 1-2 relevant trending hashtags.\n- Avoid unnecessary emojis (zero emojis).\n- Return ONLY valid JSON.`;

/* =========================================================
   TEXT FORMATTING AND VALIDATION
========================================================= */

/**
 * Splits text into sentences cleanly without splitting on decimal numbers (e.g. 1.5 or 8.7)
 */
export function splitSentences(text) {
  if (!text || typeof text !== 'string') return [];
  const matches = text.match(/(?:[^\.!\?۔؟]|\b\d+\.\d+\b)+[\.!\?۔؟]+(?:\s+|$)|.+$/gu);
  return matches ? matches.map(s => s.trim()).filter(Boolean) : [text.trim()];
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

  // 1. Remove hashtags and strip common internal AI labels at the start of lines
  let clean = text
    .replace(/#[\p{L}\p{N}_]+/gu, '')
    .replace(/^[ \t]*(?:Hook|Line 1|Paragraph 1|Part 1|Opening hook|Intro)\s*:\s*/gim, '')
    .replace(/^[ \t]*(?:Body|Paragraph 2|Part 2|Analytical body|Real body)\s*:\s*/gim, '')
    .replace(/^[ \t]*(?:Conclusion|Line 3|Paragraph 3|Part 3|Closing line|Takeaway|Question)\s*:\s*/gim, '')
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
 * Formats an INDIAN_POLITICS post strictly for X standard length (<= 280 weighted chars):
 * - Strips synthetic labels and emojis (no unnecessary emojis)
 * - Preserves credible HTTPS source URL and 1-2 trending hashtags
 * - Condenses prose cleanly if needed so weighted length (23 chars per URL) stays <= 280
 */
export function formatPoliticalEntry(rawText = '', fallbackSourceUrl = '', fallbackHashtags = '#IndianPolitics') {
  let clean = String(rawText || '')
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/^[ \t]*(?:Hook|Line 1|Paragraph 1|Part 1|Opening hook|Intro|Tweet|Post|Source|Link|Body|Conclusion)\s*:\s*/gim, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const urlMatches = clean.match(/https?:\/\/[^\s<>"{}|\\^`[\]]+/gi) || [];
  let sourceUrl = '';
  for (const candidateUrl of urlMatches) {
    const cleaned = cleanSourceUrl(candidateUrl);
    if (cleaned) {
      sourceUrl = cleaned;
      break;
    }
  }
  if (!sourceUrl && fallbackSourceUrl) {
    sourceUrl = cleanSourceUrl(fallbackSourceUrl);
  }

  // Extract up to 2 unique hashtags
  const rawTags = clean.match(/#[\p{L}\p{N}_]+/gu) || [];
  const tagSet = new Set();
  for (const tag of rawTags) {
    tagSet.add(tag);
    if (tagSet.size >= 2) break;
  }
  if (tagSet.size === 0 && fallbackHashtags) {
    for (const tag of String(fallbackHashtags).match(/#[\p{L}\p{N}_]+/gu) || []) {
      tagSet.add(tag);
      if (tagSet.size >= 2) break;
    }
  }
  const tagsList = Array.from(tagSet);

  // Strip all URLs and hashtags from body text so we can assemble cleanly inside <= 280 limit
  let body = clean
    .replace(/https?:\/\/[^\s<>"{}|\\^`[\]]+/gi, ' ')
    .replace(/#[\p{L}\p{N}_]+/gu, ' ')
    .replace(/\s+\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([.,!?;:])/g, '$1')
    .trim();

  const buildCandidatePost = (bText, tags, url) => {
    const tailParts = [url, ...tags].filter(Boolean);
    const tail = tailParts.join(' ').trim();
    return tail ? `${bText} ${tail}`.trim() : bText;
  };

  let hashtagStr = tagsList.join(' ');
  let assembled = buildCandidatePost(body, tagsList, sourceUrl);
  let count = calculateXCharacterCount(assembled, { maxChars: 280 });

  // First try keeping 1 hashtag if 2 hashtags push past 280
  if (count.isOverLimit && tagsList.length > 1) {
    const singleTag = [tagsList[0]];
    const shorter = buildCandidatePost(body, singleTag, sourceUrl);
    const shorterCount = calculateXCharacterCount(shorter, { maxChars: 280 });
    if (!shorterCount.isOverLimit || shorterCount.weightedCount < count.weightedCount) {
      hashtagStr = singleTag[0];
      assembled = shorter;
      count = shorterCount;
    }
  }

  // Next, condense body at sentence or word boundary if still > 280 weighted chars
  if (count.isOverLimit) {
    const activeTags = hashtagStr ? hashtagStr.split(/\s+/).filter(Boolean) : [];
    const sentences = splitSentences(body);
    if (sentences.length > 1) {
      while (sentences.length > 1) {
        const dropped = sentences.slice(0, -1).join(' ').trim();
        const trial = buildCandidatePost(dropped, activeTags, sourceUrl);
        const trialCount = calculateXCharacterCount(trial, { maxChars: 280 });
        if (!trialCount.isOverLimit) {
          body = dropped;
          assembled = trial;
          count = trialCount;
          break;
        }
        sentences.pop();
      }
    }

    if (count.isOverLimit) {
      const words = body.split(/\s+/).filter(Boolean);
      while (words.length > 8) {
        words.pop();
        const candidateBody = `${words.join(' ').replace(/[,:;—-]+$/, '')}.`;
        const trial = buildCandidatePost(candidateBody, activeTags, sourceUrl);
        const trialCount = calculateXCharacterCount(trial, { maxChars: 280 });
        if (!trialCount.isOverLimit) {
          body = candidateBody;
          assembled = trial;
          count = trialCount;
          break;
        }
      }
    }
  }

  return {
    text: assembled,
    hashtags: hashtagStr,
    sourceUrl,
    fullPost: assembled,
    charCount: count.charCount,
    weightedCount: count.weightedCount,
    maxChars: 280,
    isStandard280: true,
    isOverLimit: count.isOverLimit,
    isValidLength: count.charCount >= 60 && !count.isOverLimit
  };
}

function validatePoliticalResponse(res, chosenTopic, chosenCategory = 'POLITICS_MODI_GOVT', chosenSubtopic = '', verifiedStory = null) {
  if (!res || typeof res !== 'object') {
    throw new Error('Invalid AI political response object');
  }
  const rawText = typeof res.text === 'string' ? res.text.trim() : '';
  if (!rawText || rawText.length < 40) {
    throw new Error('AI returned empty or overly short political post');
  }

  const fallbackUrl = verifiedStory?.primarySourceUrl || '';
  const fallbackTags = verifiedStory?.hashtags || '#IndianPolitics';
  const entry = formatPoliticalEntry(rawText, fallbackUrl, fallbackTags);

  const audit = auditPoliticalDraft(entry.fullPost, {
    expectedSourceUrl: entry.sourceUrl || fallbackUrl
  });
  if (!audit.compliant) {
    throw new Error(`Political post compliance check failed: ${audit.reasons.join(', ')}`);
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
    primarySourceUrl: entry.sourceUrl,
    verifiedSources: verifiedStory?.verifiedSources || [],
    credibleSourceCount: verifiedStory?.credibleSourceCount || 2,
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
2. NATURAL VOICE — ZERO LOCATION CLICHÉS: Keep a candid Pakistani observer's perspective naturally in your direct, grounded tone about everyday Indians behind India's loud headlines, but NEVER announce yourself with cliché openers like "Sitting in Pakistan...", "From Pakistan...", "Here in Pakistan...", "As a Pakistani...", or "Looking across the border...". Jump STRAIGHT into the shocking fact or paradox. Keep it analytical and respectful—never abusive.
3. DO NOT SOUND LIKE NEWS: Never write "A new report says", "Today", "Yesterday", "PM X opened", or headline summaries.
4. USE THE SIMPLEST POSSIBLE WORDS: Explain this mind-blowing analytical truth like you are telling a 12-year-old friend. Short words, short sentences (5-12 words). Zero heavy academic jargon.
5. USE ACCURATE LATEST DATA: Anchor the middle paragraph in 1 or 2 exact numbers from the Verified Latest India Data above.
6. END WITH A SHARP QUESTION: Make people stop and reply with their own view.

STRICT POST STRUCTURE (3 parts, separated by double line breaks \\n\\n):
Line 1: One punchy sentence dropping straight into a crazy rarely-known India paradox (no news intro, no "Sitting in Pakistan" opener)
\\n\\n
Paragraph 2: 2-3 short, very simple sentences with accurate latest numbers explaining WHY this happens AND its real shock on everyday Indians (around 50-70 words)
\\n\\n
Line 3: One short, thought-provoking question about India/Indians

LENGTH: Strictly 400+ characters (420 to 560 characters ideal). NEVER under 400 and NEVER exceed 600.
ZERO hashtags. ZERO emojis. NO labels like "Hook:" or "Body:".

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
YOUR MISSION: Write a sharp, scroll-stopping X post about this fresh daily trend, sharing ONE **rarely-known, counter-intuitive insight or hidden real-world effect**:
1. NEVER write obvious surface talk or stiff newspaper leads ("According to reports...", "Today...", "People are talking about...").
2. Reveal WHY this trend is happening underneath the surface and how it affects real people, jobs, prices, or builders right now.
3. USE THE SIMPLEST POSSIBLE WORDS: Short words, crisp 5-12 word sentences that a 12-year-old understands immediately.
4. DO NOT drag unrelated countries (like India or Pakistan) into the post unless the trend topic itself is specifically about them.
5. END WITH A SHARP QUESTION that invites replies.

STRICT POST STRUCTURE (3 parts, separated by double line breaks \\n\\n):
Line 1: One short punchy hook revealing a surprising twist in "${trendTopic.replace(/"/g, "'")}"
\\n\\n
Paragraph 2: 2-3 short simple sentences explaining the hidden cause and real everyday impact (around 50-70 words)
\\n\\n
Line 3: One short, thought-provoking closing question

LENGTH: Strictly 400+ characters (420 to 560 characters ideal). NEVER under 400 and NEVER exceed 600.
ZERO hashtags. ZERO emojis. NO labels like "Hook:" or "Body:".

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

YOUR MISSION: Write the BEST possible X post exposing a **RARELY-KNOWN, CRAZY-TO-HEAR structural paradox or war chokepoint** inside US–China war & rivalry:
1. NOT EVERYDAY SURFACE TALK: Skip obvious lines everyone repeats ("war hurts trade", "Taiwan is tense"). Expose a surprising second-order math gap, factory bottleneck, or supply trap most readers never knew (e.g., $2 million missiles vs $2,000 attack drones, Taiwan holding 90%+ of sub-3nm chips, China refining ~90% of magnets inside US missiles, or 75%+ antibiotic chemicals made in China).
2. NATURAL ANALYTICAL VOICE — ZERO CLICHÉS OR UNRELATED COUNTRIES: Jump STRAIGHT into the shocking war paradox. NEVER use "Sitting in Pakistan", "From Pakistan", or mention India/Pakistan off-topic. Keep analysis grounded and civil—never cheering violence.
3. DO NOT SOUND LIKE NEWS: Never write "A new report says", "Today", "Yesterday", "Breaking news", or Pentagon press release summaries.
4. USE THE SIMPLEST POSSIBLE WORDS: Explain this mind-blowing war truth like you are telling a 12-year-old friend. Short words, short sentences (5-12 words). Zero heavy jargon.
5. USE ACCURATE LATEST DATA: Anchor Paragraph 2 in 1 or 2 exact numbers from the Verified Data above.
6. END WITH A SHARP QUESTION: Make people stop and reply with their view.

STRICT POST STRUCTURE (3 parts, separated by double line breaks \\n\\n):
Line 1: One punchy sentence dropping straight into a crazy rarely-known US–China war paradox (no news intro, no self-labels)
\\n\\n
Paragraph 2: 2-3 short, very simple sentences with accurate verified numbers explaining WHY this happens AND its real shock in war or everyday life (around 50-70 words)
\\n\\n
Line 3: One short, thought-provoking question about US–China war math or supply risks

LENGTH: Strictly 400+ characters (420 to 560 characters ideal). NEVER under 400 and NEVER exceed 600.
ZERO hashtags. ZERO emojis. NO labels like "Hook:" or "Body:".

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

YOUR MISSION: Write a compelling X post sharing BOTH a clear analytical update AND a deeply humanized perspective in the EASIEST English:
1. ANALYTICAL + HUMANIZED BALANCE: Show WHY the fighting, blockade, or border shutdown continues (leverage, supply routes, militias, fragile truces) AND zoom in on ordinary mothers, farmers, shopkeepers, drivers, or children paying the price.
2. NO DRY NEWS CLICHÉS OR SELF-LABELS: NEVER start with "Today", "According to a new report", "Breaking news", or self-labels like "Sitting in Pakistan" or "From Pakistan". Jump straight into the conflict truth and human reality.
3. EASIEST EVERYDAY ENGLISH: Short 5–12 word sentences. Zero heavy jargon (no infrastructure, disparity, deteriorating, exacerbating, humanitarian catastrophe, or hostilities). Speak clearly and warmly.
4. GROUNDED IN MONITORING NUMBERS: Anchor Paragraph 2 with 1 or 2 exact figures from the Conflict Monitoring Data above.
5. STAY STRICTLY ON THIS WAR: Do NOT drag unrelated countries or off-topic politics into the story.
6. END WITH A SHORT HUMAN QUESTION that invites thoughtful replies.

STRICT POST STRUCTURE (3 parts, separated by double line breaks \\n\\n):
Line 1: One punchy, warm sentence linking the recent conflict update to everyday human life
\\n\\n
Paragraph 2: 2-3 short easy sentences explaining WHY the conflict persists + verified monitoring number + how ordinary families live through it (around 50-70 words)
\\n\\n
Line 3: One short, thought-provoking closing question

LENGTH: Strictly 400+ characters (420 to 560 characters ideal). NEVER under 400 and NEVER exceed 600.
ZERO hashtags. ZERO emojis. NO labels like "Hook:" or "Body:".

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
  hashtagsHint = '#IndianPolitics',
  beatCategory = 'POLITICS_MODI_GOVT'
) {
  const avoidStr = avoidList.length > 0 ? avoidList.slice(0, 20).join('\n• ') : 'None';

  return `${INDIAN_POLITICS_RULES}

# X_BOT — INDIAN POLITICAL NEWS ENGINE (MULTI-SOURCE VERIFIED)

STORY / TOPIC: "${trendTopic}"
BEAT CATEGORY: ${beatCategory}
${trendContext ? `CONTEXT: ${trendContext}` : ''}

MULTI-SOURCE RESEARCH BRIEF (STRICTLY GROUND EVERY CLAIM IN THESE VERIFIED FACTS):
${researchBrief || '- Verify via multiple credible outlets before writing.'}

POST CREATION INSTRUCTIONS:
1. Write ONE engaging, natural, human-like standard X post with a compelling opening line (no misleading clickbait).
2. Clearly distinguish confirmed facts from allegations or disputed claims.
3. Include the response/stance of the politician or political party involved and apply equal scrutiny regardless of party.
4. Highlight any inconsistency between political promises/statements and documented actions where supported by the verified record.
5. Ask a thoughtful accountability question where natural.
6. STRICT LENGTH RULE: Total weighted post length MUST stay within 280 characters on X, INCLUDING the credible source URL (URL = 23 weighted chars on X) and 1-2 trending hashtags (e.g. ${hashtagsHint}). Aim for ~175-225 prose characters + source URL + 1-2 hashtags so the whole post stays under 280 weighted chars.
7. Include the credible source link verbatim inside "text".
8. ZERO unnecessary emojis. ZERO personal attacks. NEVER fabricate news, numbers, or quotes.

PREVIOUSLY COVERED TOPICS TO AVOID (DO NOT DUPLICATE):
• ${avoidStr}

Return ONLY valid JSON:
{
  "topic": "Concise verified political headline",
  "subtopic": "Core policy, response, or accountability tension",
  "category": "${beatCategory}",
  "text": "Concise non-partisan political post <= 280 weighted X chars including https://source-link and #Hashtag"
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
- NOT a stiff news bulletin — share it like an eye-opening conversation with a smart friend on X.
- Use the SIMPLEST possible words — short sentences (5-12 words), everyday English, zero academic jargon.

STRICT POST STRUCTURE (3 parts, separated by double line breaks \\n\\n):
Line 1: One short, scroll-stopping hook sentence revealing a surprising or rarely-known analytical twist inside current "${userTopic}" trends
\\n\\n
Paragraph 2: 2-3 simple sentences explaining the hidden cause behind it and the unexpected impact right now (around 50-70 words)
\\n\\n
Line 3: A sharp closing question that makes people rethink "${userTopic}"

LENGTH: Strictly 400+ characters (420 to 560 characters ideal). NEVER under 400 and NEVER exceed 600.
ZERO hashtags. ZERO emojis.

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
      text: 'It sounds unreal until you check the numbers: India sends over 90% of its fresh water to crops while big cities run dry.\n\nWorld Bank figures show 90.4% of fresh water goes straight to rice and sugar crops pumped with free farm power. That leaves under 10% for every home, school, and shop, forcing millions of ordinary Indians to wait in line for pricey private water trucks.\n\nWhy drain underground water for crop exports while city Indians still buy water by the tank?'
    },
    romanUrdu: { text: 'Sun kar yaqeen nahi aata magar haqeeqat yeh hai ke India apna 90% se zyada taaza pani faslon ko deta hai aur baray shehar phir bhi pyasay rehtay hain.\n\nWorld Bank ke mutabiq 90.4% pani chawal aur gannay ki faslon mein muft bijli se lag jata hai. Gharon aur shehron ke liye 10% se kam bachta hai, jis se aam Bharti tanker ka mehnga pani khareednay par majboor hain.\n\nApnay shehron ko pyasa rakh kar itna pani baramad ki faslon par kyon bahaya jata hai?' },
    plainUrdu: { text: 'سن کر یقین نہیں آتا مگر حقیقت یہ ہے کہ بھارت اپنا نوے فیصد سے زیادہ تازہ پانی کھیتوں کو دیتا ہے اور بڑے شہر پھر بھی پیاسے رہتے ہیں۔\n\nورلڈ بینک کے مطابق نوے اعشاریہ چار فیصد تازہ پانی مفت بجلی سے چاول اور گنے کی فصلوں میں لگ جاتا ہے۔ گھروں اور شہروں کے لیے دس فیصد سے کم بچتا ہے، جس سے عام بھارتی شہری ٹینکر کا مہنگا پانی خریدنے پر مجبور ہیں۔\n\nاپنے شہریوں کو ٹینکروں پر لگا کر اتنا زیرِ زمین پانی برآمدی فصلوں میں کیوں بہایا جاتا ہے؟' }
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
      text: 'Few people know a staggering budget secret in India: 34% of central tax money pays only interest on old loans.\n\nWorld Bank data shows bond lenders take over a third of federal taxes before a single rupee reaches teachers, nurses, or trains. Ordinary Indians still pay heavy taxes on milk, fuel, and soap every day while public wards stay packed.\n\nHow fast could daily Indian life change if one-third of taxes did not vanish to old debt?'
    },
    romanUrdu: { text: 'Bahut kam log India ke budget ka yeh hairat angez raaz jantay hain ke markazi tax ka 34% hissa sirf puranay qarz ke sood mein jata hai.\n\nWorld Bank ke mutabiq school, hospital ya train par aik rupiya kharch honay se pehlay aik tihai tax qarz dene walay le jatay hain. Aam Bharti doodh, tail aur sabun par roz bhari tax de kar bhi bheed bharay clinic dekhtay hain.\n\nAgar aik tihai tax puranay sood mein na jata toh aam Bharti zindagi kitni behtar hoti?' },
    plainUrdu: { text: 'بہت کم لوگ بھارت کے بجٹ کا یہ حیران کن راز جانتے ہیں کہ مرکزی ٹیکس کا چونتیس فیصد حصہ صرف پرانے سرکاری قرضوں کے سود میں چلا جاتا ہے۔\n\nورلڈ بینک کے مطابق اسکول، نرس یا ٹرین پر ایک روپیہ خرچ ہونے سے پہلے ہی ایک تہائی ٹیکس قرض خواہ لے جاتے ہیں۔ عام بھارتی شہری دودھ، تیل اور صابن پر بھاری روزمرہ ٹیکس دے کر بھی بھیڑ بھرے سرکاری کلینک دیکھتے ہیں۔\n\nاگر اتنا بڑا ٹیکس پرانے سود کی نذر نہ ہوتا تو عام بھارتی زندگی کتنی بہتر ہوتی؟' }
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
      text: 'Behind all the loud software hype in India, almost nobody mentions that 72% of Indian workers hold zero written contracts.\n\nWorld Bank 2025 numbers put 71.6% of working Indians in fragile daily jobs with no sick pay, no pension, and no layoff notice. One broken delivery bike or sudden fever cuts family money off overnight.\n\nWhy do shiny India boom stories skip the seven in ten everyday workers who lack basic job safety?'
    },
    romanUrdu: { text: 'India ki chamakdar tech surkhiyon ke peechay yeh baat koi nahi batata ke 72% Bharti mazdooron ke paas pakka contract tak nahi hai.\n\nWorld Bank 2025 ke mutabiq 71.6% kaam karnay walay Bharti bina bemari ki chhutti aur bina pension ke rozana rozgar par hain. Aik bukhar ya bike kharab honay par ghar ki kamai foran ruk jati hai.\n\nBari taraqqi ki kahaniyan un saat mein se das aam Bharti logon ko kyon bhool jati hain?' },
    plainUrdu: { text: 'بھارت کی چمکدار ٹیک سرخیوں کے پیچھے یہ حقیقت کوئی نہیں بتاتا کہ بہتر فیصد بھارتی محنت کشوں کے پاس تحریری معاہدہ تک نہیں ہے۔\n\nورلڈ بینک کی دو ہزار پچیس کی فہرست کے مطابق اکہتر اعشاریہ چھ فیصد بھارتی کارکن بیماری کی چھٹی اور پنشن کے بغیر غیر محفوظ کام کرتے ہیں۔ ایک بخار یا بائیک خراب ہونے پر گھر کی آمدنی فوراً رک جاتی ہے۔\n\nبڑی ترقی کی کہانیاں ان دس میں سے سات عام بھارتی کارکنوں کا حال کیوں چھپا لیتی ہیں؟' }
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
      text: 'One crazy food paradox in India blows people away: over 35% of young Indian kids grow stunted while grain exports boom.\n\nWorld Bank data shows more than one in three Indian children under five stay too short for their age from weak protein diets and dirty water. Early hunger hurts brain growth and cuts lifetime pay for millions of workers.\n\nHow can a giant grain exporter still leave one in three little kids short on daily food?'
    },
    romanUrdu: { text: 'India ka yeh hairat angez tazad sun kar har koi chonk jata hai ke baray anaaj exports ke bawajood 35% se zyada chhotay bachay kamzor hain.\n\nWorld Bank ke mutabiq teen mein se aik Bharti bacha khalis ghiza aur saaf pani ki kami se qad mein peechay reh jata hai. Bachpan ki bhook un ke mustaqbil ki kamai kam karti hai.\n\nDunya ko anaaj bechnay wala mulk apnay hi teen mein se aik bachay ko poori ghiza kyon nahi de pata?' },
    plainUrdu: { text: 'بھارت کا یہ حیران کن تضاد سن کر ہر کوئی چونک جاتا ہے کہ اناج برآمد کرنے کے باوجود پانچ سال سے کم عمر پینتیس فیصد سے زیادہ بچے کمزور نشوونما کا شکار ہیں۔\n\nورلڈ بینک کے مطابق تین میں سے ایک بھارتی بچہ متوازن غذا اور صاف پانی نہ ملنے سے عمر کے حساب سے چھوٹا رہ جاتا ہے۔ بچپن کی یہ کمی ان کی مستقبل کی کمائی گھٹا دیتی ہے۔\n\nدنیا کو اناج بیچنے والا ملک اپنے ہی تین میں سے ایک معصوم بچے کو پوری غذا کیوں نہیں دے پاتا؟' }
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
      text: 'Behind shiny medical tourism ads, India actually has only 1.6 hospital beds for every 1,000 people.\n\nWorld Bank figures show packed public wards push ordinary Indians to pay nearly 44% of all medical costs from their own pockets. One sudden surgery forces working parents to pawn home gold or borrow costly app loans just to pay private clinics.\n\nWhat good is booming private healthcare when one sickness still breaks ordinary Indian savers?'
    },
    romanUrdu: { text: 'Mehnge hospital ishteharon ke peechay India ki asli tasveer yeh hai ke har hazar logon par sirf 1.6 sarkari bistar mojood hain.\n\nWorld Bank ke mutabiq ward bharay honay ki wajah se aam Bharti ilaj ke taqreeban 44% paise apni jaib se detay hain. Aik achanak operation par waldain ko ghar ka sona girvi rakhna ya mehnga app qarz lena parta hai.\n\nAisi private chamak ka kya faida jab aik bimari aam Bharti gharon ki bachat mita de?' },
    plainUrdu: { text: 'مہنگے اسپتال اشتہاروں کے پیچھے بھارت کی اصل تصویر یہ ہے کہ ہر ایک ہزار شہریوں کے لیے صرف ایک اعشاریہ چھ بستر موجود ہیں۔\n\nورلڈ بینک کے مطابق سرکاری وارڈ بھرے ہونے کے باعث عام بھارتی علاج کے تقریباً چوالیس فیصد اخراجات خود اپنی جیب سے ادا کرتے ہیں۔ ایک اچانک آپریشن پر والدین کو گھر کا سونا بیچنا یا مہنگا قرض لینا پڑتا ہے۔\n\nایسے نجی اسپتالوں کی چمک کا کیا فائدہ جب ایک بیماری عام بھارتی گھر کی پوری بچت مٹا دے؟' }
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
      text: 'Loud solar headlines hide a shocking power truth inside India: coal still supplies 72.3% of all Indian electricity.\n\nWorld Bank numbers explain why winter smog around Delhi climbs up to 15 times over safe world limits. Heavy coal smoke shuts schools for weeks, cuts outdoor wages, and makes everyday Indian families spend tight paychecks on lung medicine.\n\nCan clean energy ads ever fix Indian city lungs while three-fourths of power stays on coal?'
    },
    romanUrdu: { text: 'Solar bijli ki bari surkhiyan yeh sach chhupa leti hain ke India mein aaj bhi 72.3% bijli koelay se banti hai.\n\nWorld Bank ke aadad batatay hain ke Delhi aur aas paas ki hawa mehfooz had se 15 guna zyada gandi kyon hoti hai. Koelay ka dhuwan school band karwata hai, mazdoori rokta hai aur logon ki kamai dawai par lagwa deta hai.\n\nJab teen chauthai bijli koelay par chalay toh sirf hara ishtehar shehron ki hawa kaisay saaf karega?' },
    plainUrdu: { text: 'سولر بجلی کی بڑی سرخیاں یہ حیرت انگیز سچ چھپا لیتی ہیں کہ بھارت میں آج بھی بہتر اعشاریہ تین فیصد بجلی کوئلے سے بنتی ہے۔\n\nورلڈ بینک کے اعداد بتاتے ہیں کہ دہلی اور آس پاس کی فضا محفوظ حد سے پندرہ گنا زیادہ آلودہ کیوں رہتی ہے۔ کوئلے کا دھواں اسکول بند کرواتا ہے، دیہاڑی روکتا ہے اور عام بھارتیوں کی کمائی پھیپھڑوں کی دوائی پر خرچ کرواتا ہے۔\n\nجب تین چوتھائی بجلی کوئلے پر چل رہی ہو تو صرف سبز اشتہار شہروں کی فضا کیسے صاف کریں گے؟' }
  }
];

export const CURATED_STORY_TOPICS = FALLBACK_BANK;


/* =========================================================
   DYNAMIC FALLBACK ENGINE — ENGAGEMENT TRENDING VERSION
========================================================= */

const INDIA_EXTENDED_TREND_BANK = [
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
      text: 'Behind shiny ten-minute grocery apps in India hides a rough pay trap almost nobody checks closely.\n\nDelivery riders pay for their own fuel, phone data, traffic fines, and bike repairs while rushing dangerous city roads for a few rupees per bag. One sudden slip in rain or fever cuts earnings down to zero with zero sick leave or medical help.\n\nIs saving ten minutes on snack delivery worth pushing young Indian workers into unpaid road risk?'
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
      text: 'Two-minute loan apps on Indian phones look easy on payday, yet millions end up stuck paying far more than they borrowed.\n\nAfter tiny hidden charges and sharp late fines pile up, one small medical bill turns into five app loans chasing one flat salary. When young Indians fall behind by a few days, rude recovery callers start ringing relatives and coworkers.\n\nWhy are millions of working Indians turning to costly phone apps just to reach month end?'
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
      text: 'A quiet money drain hits millions of Indian homes every year: parents spend life savings on test coaching hubs for tiny odds.\n\nStudents leave home at age sixteen to memorize formulas twelve hours a day because regular schools fail basic prep and steady jobs stay scarce. Even when fewer than one in a hundred win seats, coaching chains still cash massive fees from every hopeful family.\n\nWhy must young Indians risk total family debt just for a fair shot at one decent college seat?'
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
      text: 'A silent drain worries planners inside India: thousands of trained doctors, coders, and rich savers hand back Indian passports each year.\n\nFamilies cite dirty city air, crowded clinics, rough taxes, and endless office delays after studying hard in local state colleges. India pays taxes to educate bright young kids, yet foreign economies collect their best working years.\n\nHow long can fast growth slogans ignore why so many educated Indians build their future abroad?'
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
      text: 'Fresh tech graduates moving to big Indian cities hit a cold math shock: entry pay barely moved in fifteen years while flat rent doubled.\n\nLandlords in tech towns ask huge cash deposits up front before handing over keys to tiny rooms near crowded offices. After paying rent, train fares, and rising grocery bills, young Indian engineers save almost nothing at month end.\n\nHow do big IT bosses expect fresh graduates to build stable lives when starting pay stands frozen?'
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
      text: 'Rich headlines boast rising tax collections inside India, yet few look closely at who pays every rupee on daily groceries.\n\nEvery pack of soap, curd, bike petrol, or kid notebook carries heavy sales taxes that charge a daily wage worker the exact same rate as a rich tycoon. Because poor Indian families spend nearly all they earn on basic goods, indirect tax bites their wallets hardest.\n\nWhy rely so heavily on daily food and soap taxes instead of taxing huge idle wealth cleanly?'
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
      text: 'Big new highways win shiny TV praise across India, yet one strong hour of rain still turns major city crossings into muddy lakes.\n\nDrivers pay steep toll gates every few miles while neighborhood storm drains sit choked and rural village clinics remain cut off during monsoon weeks. Fixing basic drains and village school roads lacks flashy cameras, so local streets stay ignored.\n\nWhat good are grand multi-lane roads if regular Indians still wade through knee-deep drain water?'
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
      text: 'A heartbreaking line forms outside government offices across India whenever a few basic clerk or peon seats open up.\n\nTens of thousands of young Indians holding engineering and master degrees stand for hours hoping to win one modest lifetime paycheck. Private colleges kept selling expensive paper degrees even while local factories failed to create real steady work.\n\nHow many wasted youth years does it take before leaders admit paper degrees cannot replace real jobs?'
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
      text: 'Every winter turns northern India into a giant gas chamber while leaders trade blame and ordinary kids breathe dirty grey haze.\n\nCash-strapped farmers burn dry rice straw because hiring heavy clearing machines costs money and planting seasons leave only ten tight days. Mixed with truck diesel and factory smoke, poison air shuts schools and sends elderly Indians coughing to clinics.\n\nWhy leave poor farmers stuck burning fields every year instead of paying fast straw pickup?'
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
      text: 'Fast economic buzz hides a quiet danger inside ordinary Indian homes: net family cash savings sank to multi-decade lows.\n\nWhen monthly salaries fail to match rising milk prices, private school tuition, and sudden clinic costs, working families quiet down and borrow against home jewelry. More shiny loans on bank sheets do not mean families feel richer when spare cash stays near zero.\n\nCan a country truly brag about big growth while regular Indian households drain savings just to cope?'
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

  // If all 16 curated India banks were used, synthesize an India-focused post directly from today's preferredTrend
  if (preferredTrend && preferredTrend.topic) {
    const cleanTopic = String(preferredTrend.topic).replace(/[.!?]+$/, '').trim();
    const shortLabel = cleanTopic.length > 74 ? `${cleanTopic.slice(0, 71)}...` : cleanTopic;
    const contextHint = String(preferredTrend.context || '').replace(/\s+/g, ' ').trim();
    const bodySentence = contextHint && contextHint.length >= 45
      ? contextHint.slice(0, 195).replace(/[.!?]+$/, '')
      : `Behind headline buzz in India, rising everyday bills and weak public support push ordinary workers into tighter financial trouble`;
    const synthesizedText = `${shortLabel} keeps squeezing everyday Indian families far harder than loud headlines admit.\n\n${bodySentence}. When basic costs jump faster than wages, small shop owners and working Indian households cut savings and borrow just to manage daily life.\n\nHow long can India spotlight big numbers while regular families carry this hidden daily cost?`;
    const entry = formatEntry(synthesizedText);
    if (entry.charCount >= 380 && entry.charCount <= 600) {
      const meta = extractPostMetadata({
        topic: cleanTopic,
        subtopic: shortLabel,
        genreId: preferredTrend.category || category || 'TRENDING',
        category: preferredTrend.category || category || 'TRENDING',
        text: entry.text
      });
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
    const cleanTopic = String(preferredTrend.topic).replace(/[.!?]+$/, '').trim();
    const shortLabel = cleanTopic.length > 74 ? `${cleanTopic.slice(0, 71)}...` : cleanTopic;
    const contextHint = String(preferredTrend.context || '').replace(/\s+/g, ' ').trim();
    const bodySentence = contextHint && contextHint.length >= 45
      ? contextHint.slice(0, 195).replace(/[.!?]+$/, '')
      : `Behind noisy headlines in Washington and Beijing, tight factory bottlenecks and sea supply lanes decide how long weapons and power lines hold up`;
    const synthesizedText = `${shortLabel} shows a hidden shock inside US–China war math that almost nobody talks about.\n\n${bodySentence}. When supply lines snap in a Pacific standoff, missing chips, rare metals, and energy parts hit prices and factories worldwide fast.\n\nWhich silent supply link in US–China war planning do you think breaks first?`;
    const entry = formatEntry(synthesizedText);
    if (entry.charCount >= 380 && entry.charCount <= 600) {
      const meta = extractPostMetadata({
        topic: cleanTopic,
        subtopic: shortLabel,
        genreId: preferredTrend.category || 'US_CHINA_WAR',
        category: preferredTrend.category || 'US_CHINA_WAR',
        text: entry.text
      });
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
   INDIAN POLITICS MULTI-SOURCE VERIFIED BANK (280-CHAR X STANDARD)
========================================================= */

const POLITICAL_URDU_TRANSLATIONS = {
  pol_modi_govt_jobs_budget: {
    romanUrdu: 'Markazi internship scheme mein baray rozgar hadaf rakhay gaye magar Phase 1 mein shirkat kam rahi. Wazeeron ne marhalawar tausee kaha, jabke opposition ne khali sarkari asamiyon par sawal uthaye. https://www.thehindu.com/news/national/ #IndianPolitics',
    plainUrdu: 'مرکزی انٹرنشپ اسکیم میں بڑے روزگار اہداف رکھے گئے مگر پہلے مرحلے میں شرکت کم رہی۔ وزرا نے مرحلہ وار توسیع کہا جبکہ اپوزیشن نے خالی سرکاری اسامیوں پر سوال اٹھائے۔ https://www.thehindu.com/news/national/ #IndianPolitics'
  },
  pol_bjp_welfare_promise_check: {
    romanUrdu: 'BJP mukhalif muftiyoon par tanqeed karti rahi magar riyasati budgets mein naqd schemes par kharch barha hai. Party ne GST aamdani ka hawala diya; auditors ne ahtiyat kaha. Kya maali usool sab par lagu honge? https://indianexpress.com/section/political-pulse/ #BJP',
    plainUrdu: 'بی جے پی مخالف فلاحی اعلانات پر تنقید کرتی رہی مگر ریاستی بجٹ میں نقد اسکیموں کا خرچ بڑھا ہے۔ پارٹی نے جی ایس ٹی آمدنی کا حوالہ دیا، ماہرین نے احتیاط کا کہا۔ https://indianexpress.com/section/political-pulse/ #BJP'
  },
  pol_congress_rahul_caste_promise: {
    romanUrdu: 'Rahul Gandhi qaumi caste census ka mutalba kar rahe hain jabke Congress ki apni Karnataka riyasat mein report par ikhtilaf raha. Congress ne tasdeeq kaha, BJP ne siyasi shor kaha. https://www.deccanherald.com/india #Congress',
    plainUrdu: 'راہل گاندھی قومی ذات پات مردم شماری کا مطالبہ کر رہے ہیں جبکہ کانگریس کی اپنی کرناٹک حکومت میں رپورٹ پر اختلاف رہا۔ کانگریس نے جانچ کہا، بی جے پی نے سیاسی نعرہ کہا۔ https://www.deccanherald.com/india #Congress'
  },
  pol_aap_opposition_governance: {
    romanUrdu: 'Delhi shikast ke baad AAP Punjab mein muft bijli gina rahi hai jabke auditors qarz barhnay par fikarmand hain. AAP pichli hukumat ko zimmedar kehti hai; BJP aur Congress ne hisab manga. https://www.hindustantimes.com/india-news/ #AAP',
    plainUrdu: 'دہلی شکست کے بعد عام آدمی پارٹی پنجاب میں مفت بجلی گنا رہی ہے جبکہ آڈٹ میں قرض بڑھنے کی نشاندہی ہوئی۔ آپ نے پرانا قرض وجہ بتائی؛ بی جے پی اور کانگریس نے جواب مانگا۔ https://www.hindustantimes.com/india-news/ #AAP'
  },
  pol_scandals_probes_agency_scrutiny: {
    romanUrdu: 'Parliament aadad ke mutabiq ED muqadmat barhay magar saza ki sharah kam rahi. Opposition ne intiqami karwai ka ilzam lagaya; BJP ne adalti nigrani mein zabti ka zikr kiya. https://www.livelaw.in/ #IndianPolitics',
    plainUrdu: 'پارلیمانی اعداد و شمار کے مطابق ای ڈی مقدمات بڑھے مگر حتمی سزا کی شرح کم رہی۔ اپوزیشن نے انتخابی کارروائی کا الزام لگایا؛ بی جے پی نے عدالتی نگرانی کا حوالہ دیا۔ https://www.livelaw.in/ #IndianPolitics'
  },
  pol_parliament_legislation_scrutiny: {
    romanUrdu: 'PRS record ke mutabiq kam baray qanoon committee ko bhejay gaye aur walkouts barhay. Opposition ne jaldbazi ka ilzam lagaya; hukumat ne karwai rokne ko zimmedar kaha. Nuksan kis ka hai? https://prsindia.org/parliamenttrack #Parliament',
    plainUrdu: 'پی آر ایس ریکارڈ کے مطابق کم بل پارلیمانی کمیٹیوں کو بھیجے گئے اور ہنگامے بڑھے۔ اپوزیشن نے جلدبازی کا الزام لگایا؛ حکومت نے ایوان میں تعطل کو ذمہ دار ٹھہرایا۔ https://prsindia.org/parliamenttrack #Parliament'
  },
  pol_elections_eci_voter_rolls: {
    romanUrdu: 'Voter fehriston par nazar-e-sani ke khilaf adalti darkhwasten aayeen. Opposition ne ghalat ikhraj ka ilzam lagaya; ECI ne qanooni notice aur party agents ki tasdeeq ka hawala diya. https://www.eci.gov.in/ #IndianElections',
    plainUrdu: 'ووٹر فہرستوں پر نظرِ ثانی کے خلاف عدالتی درخواستیں دائر ہوئیں۔ اپوزیشن نے یکطرفہ اخراج کا الزام لگایا؛ الیکشن کمیشن نے قانونی نوٹس اور بوتھ ایجنٹس کی تصدیق کا کہا۔ https://www.eci.gov.in/ #IndianElections'
  },
  pol_rights_minorities_bail_demolitions: {
    romanUrdu: 'Supreme Court ne bina qanooni notice ghar giranay par sakht pabandi lagayi. Huqooq tanzeemon ne aqliyaton ko nishana bananay ka ilzam lagaya; riyasaton ne qanoon kaha. Kya ahalikar amal karenge? https://www.bbc.com/news/world/asia/india #RuleOfLaw',
    plainUrdu: 'سپریم کورٹ نے بغیر قانونی نوٹس گھروں کی مسماری پر پابندی لگا دی۔ انسانی حقوق گروپوں نے اقلیتوں کو نشانہ بنانے کا الزام لگایا؛ ریاستوں نے بلدیاتی قانون کہا۔ https://www.bbc.com/news/world/asia/india #RuleOfLaw'
  },
  pol_foreign_policy_india_pakistan: {
    romanUrdu: 'India-Pakistan safarati taluqat jammay huay hain aur New Delhi ne muzakrat ko sarhadi security se joray rakha hai. Mahireen dabao aur ilaqai tijarat ke nuqsanat par behas kar rahe hain. https://www.reuters.com/world/india/ #ForeignPolicy',
    plainUrdu: 'بھارت پاکستان سفارتی روابط جمود کا شکار ہیں اور نئی دہلی نے مذاکرات کو سرحدی سیکیورٹی سے مشروط رکھا ہے۔ ماہرین علاقائی تجارت و استحکام کے اثرات پر بحث کر رہے ہیں۔ https://www.reuters.com/world/india/ #ForeignPolicy'
  },
  pol_public_reaction_tax_inflation: {
    romanUrdu: 'Income tax mein chhoot par tankhwah-dar khush huay magar rozmarra GST par behas barh gayi. Wizarat ne mehangai mein kami kaha; opposition ne asan GST maanga. Kya yeh tawazun durust hai? https://www.livemint.com/politics #IndianPolitics',
    plainUrdu: 'انکم ٹیکس رعایت پر تنخواہ دار طبقے نے اطمینان دکھایا مگر روزمرہ اشیا پر جی ایس ٹی پر بحث تیز ہے۔ وزارت نے مہنگائی میں کمی کہا؛ اپوزیشن نے سادہ جی ایس ٹی مانگا۔ https://www.livemint.com/politics #IndianPolitics'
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
  hashtags: story.hashtags,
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
    const englishEntry = formatPoliticalEntry(item.english.text, item.primarySourceUrl, item.hashtags);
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
      romanUrdu: item.romanUrdu ? formatPoliticalEntry(item.romanUrdu.text, item.primarySourceUrl, item.hashtags) : null,
      plainUrdu: item.plainUrdu ? formatPoliticalEntry(item.plainUrdu.text, item.primarySourceUrl, item.hashtags) : null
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

    const audit = auditPoliticalDraft(item.english.text, { expectedSourceUrl: item.primarySourceUrl });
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

  // If caller picked a verified live RSS story with URL, synthesize a compliant 280-char fallback post referencing its verified multi-source brief
  if (
    preferredTrend &&
    preferredTrend.isVerified &&
    preferredTrend.primarySourceUrl &&
    preferredTrend.credibleSourceCount >= 2 &&
    !preferredTrend.storyId?.startsWith('pol_')
  ) {
    const beatTag = '#IndianPolitics';
    const rawTitle = String(preferredTrend.topic || '').replace(/[.!?]+$/, '').trim();
    const shortHeadline = rawTitle.length > 130 ? `${rawTitle.slice(0, 127)}...` : rawTitle;
    const sourcesCount = preferredTrend.credibleSourceCount || 2;
    const candidateCopy = `${shortHeadline}. Confirmed across ${sourcesCount} credible news outlets with differing party claims under review. What accountability comes next? ${preferredTrend.primarySourceUrl} ${beatTag}`;
    const entry = formatPoliticalEntry(candidateCopy, preferredTrend.primarySourceUrl, beatTag);
    const audit = auditPoliticalDraft(entry.fullPost, { expectedSourceUrl: preferredTrend.primarySourceUrl });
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
        primarySourceUrl: preferredTrend.primarySourceUrl,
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
  const cleanTopic = String(userTopic || 'your topic').replace(/\s+/g, ' ').trim();
  const shortLabel = cleanTopic.length > 68 ? `${cleanTopic.slice(0, 65)}...` : cleanTopic;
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
    const headline = String(trendItem.title || '').replace(/[.!?]+$/, '').trim();
    const shortHeadline = headline.length > 96 ? `${headline.slice(0, 93)}...` : headline;
    selectedSubtopic = shortHeadline || `Hidden bottleneck inside ${shortLabel}`;
    selectedText = [
      `Most people miss the strange hidden twist behind ${shortLabel} right now: ${shortHeadline}.`,
      `Digging past surface headlines shows how fast second-order costs and bottlenecks inside ${shortLabel} flip old winners into laggards. When one piece gets ten times cheaper or faster, the scarce bottleneck shifts somewhere nobody priced in a year ago.`,
      `Where do you think the hidden bottleneck inside ${shortLabel} moves next as this trend accelerates?`
    ].join('\n\n');
  } else {
    // 3. Offline arbitrary custom topic: second-order analytical paradoxes (not generic chatter)
    const hooks = [
      `A weird economic paradox inside ${shortLabel}: making one piece far cheaper often doubles spending on the bottleneck next door.`,
      `Most outsiders watch the noisy surface of ${shortLabel}, missing the silent second-order trap flipping winners upside down.`,
      `A crazy pattern keeps repeating inside ${shortLabel}: early benchmarks look linear until a hidden limit snaps back hard.`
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
    : (isIndianPoliticsModeDefault
        ? 'INDIAN_POLITICS'
        : (isGlobalWarsModeDefault ? 'GLOBAL_WARS' : (isUsChinaModeDefault ? 'US_CHINA_WAR' : 'TRENDING')));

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
            isIndianPoliticsModeDefault
              ? 'PM Modi internship scheme rollout vs actual youth uptake and industry demand'
              : (isGlobalWarsModeDefault
                  ? 'Sudan Army and RSF fighting turned the nation farm belt into empty hunger camps'
                  : (isUsChinaModeDefault
                      ? 'One tiny island makes over 90% of advanced chips inside US jets and AI tools'
                      : 'Young Indians finish college and still cannot find steady jobs'))
          );
          break;
        }
      }
      if (!pickedTrend && !chosenTopic) {
        chosenTopic = isIndianPoliticsModeDefault
          ? 'PM Modi internship scheme rollout vs actual youth uptake and industry demand'
          : (isGlobalWarsModeDefault
              ? 'Sudan Army and RSF fighting turned the nation farm belt into empty hunger camps'
              : (isUsChinaModeDefault
                  ? 'One tiny island makes over 90% of advanced chips inside US jets and AI tools'
                  : 'Global tech and economic shifts reshaping everyday work'));
      }
    }

    lastChosenTopic = chosenTopic;
    lastPickedTrend = pickedTrend;

    try {
      const isIndianPoliticsTrend = !isForcedCustom && (
        isIndianPoliticsModeDefault ||
        pickedTrend?.isIndianPoliticsTopic === true ||
        String(pickedTrend?.category || '').startsWith('POLITICS_')
      );
      const isGlobalWarsTrend = !isForcedCustom && !isIndianPoliticsTrend && (
        isGlobalWarsModeDefault ||
        pickedTrend?.isGlobalWarsTopic === true ||
        String(pickedTrend?.category || '').startsWith('WAR_') ||
        pickedTrend?.category === 'GLOBAL_WARS_DATA'
      );
      const isUsChinaTrend = !isForcedCustom && !isIndianPoliticsTrend && !isGlobalWarsTrend && (
        isUsChinaModeDefault ||
        pickedTrend?.isUsChinaWarTopic === true ||
        String(pickedTrend?.category || '').startsWith('US_CHINA_')
      );
      const isIndiaTrend = isForcedCustom
        ? !isForcedNeutralMode
        : (!isIndianPoliticsTrend && !isUsChinaTrend && !isGlobalWarsTrend && Boolean(
            pickedTrend?.isIndiaTopic === true ||
            topicExplicitlyMentionsIndia(chosenTopic) ||
            String(pickedTrend?.source || '').includes('india')
          ));
      const isNeutralMode = isForcedCustom ? isForcedNeutralMode : (!isIndiaTrend && !isUsChinaTrend && !isGlobalWarsTrend && !isIndianPoliticsTrend);

      let liveFactsBrief = '';
      let customTrendItems = forcedTrendItems;
      let liveTrendsBrief = forcedTrendsBrief;

      if (isIndianPoliticsTrend && chosenTopic) {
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
      const disallowUnrelatedIndiaPakistan = !isIndianPoliticsTrend && (isNeutralMode || isUsChinaTrend || (isGlobalWarsTrend && !isPakAfghanWarTopic));
      const disallowUnrelatedIndiaOnly = isGlobalWarsTrend && isPakAfghanWarTopic;

      const hasOffTopicCountryDrift = (text = '') =>
        (disallowUnrelatedIndiaPakistan && OFF_TOPIC_COUNTRY_REGEX.test(text)) ||
        (disallowUnrelatedIndiaOnly && INDIA_MENTION_REGEX.test(text));

      let candidate = null;
      let providerName = '';

      /* ---------------- TIER 1. CLOUDFLARE WORKERS AI (PRIMARY + 2-PASS POLISH/EXPAND) ---------------- */
      if (cfToken && cfAccountId && !candidate) {
        try {
          const modeDesc = isIndianPoliticsTrend
            ? 'verified Indian politics report'
            : (isGlobalWarsTrend
                ? 'ongoing global war update'
                : (isUsChinaTrend
                    ? 'US–China war trend'
                    : (isNeutralMode ? (isForcedCustom ? 'custom topic trends' : 'daily global trend') : 'India reality trend')));
          console.log(`[Cloudflare AI] Generating post for ${modeDesc}: "${chosenTopic}"...`);
          const res = await callWithSimplify(callCloudflareAI, prompt, null, activeSystemPrompt);

          if (isIndianPoliticsTrend) {
            const rawPolitical = typeof res?.text === 'string' ? res.text.trim() : '';
            const expectedUrl = pickedTrend?.primarySourceUrl || '';
            const rawAudit = auditPoliticalDraft(rawPolitical, {
              expectedSourceUrl: expectedUrl
            });
            const provisionalEntry = formatPoliticalEntry(
              rawPolitical,
              expectedUrl,
              pickedTrend?.hashtags || '#IndianPolitics'
            );
            const polAudit = auditPoliticalDraft(provisionalEntry.fullPost, {
              expectedSourceUrl: expectedUrl || provisionalEntry.sourceUrl
            });
            let validated = null;
            if (!rawAudit.compliant || !polAudit.compliant || provisionalEntry.isOverLimit) {
              const triggerReasons = Array.from(new Set([...rawAudit.reasons, ...polAudit.reasons]));
              console.log(`[Cloudflare AI] Political compliance pass 2 triggered (${triggerReasons.join(', ')})...`);
              const draftWrapper = {
                topic: chosenTopic,
                subtopic: pickedTrend?.context || chosenTopic,
                category: pickedTrend?.category || 'POLITICS_MODI_GOVT',
                english: {
                  ...provisionalEntry,
                  fullPost: rawPolitical || provisionalEntry.fullPost,
                  weightedCount: rawAudit.metrics?.weightedCount || provisionalEntry.weightedCount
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
            candidate = validated;
            providerName = 'Cloudflare Workers AI (Indian Politics Multi-Source + Compliance)';
            console.log(`[Cloudflare AI] ✓ Success! (${candidate.english.weightedCount}/280 X chars)`);
          } else {
            let validated = validateAIResponse(res, chosenTopic, chosenCategory, '', 120);

            const audit = auditDraftForSimplification(validated.english.text);
            const offTopicCountryDrift = hasOffTopicCountryDrift(validated.english.text);
            if (audit.needsPolish || validated.english.charCount < MIN_CHARACTERS || offTopicCountryDrift) {
              console.log(`[Cloudflare AI] Pass 2 polish triggered (${[...audit.reasons, ...(offTopicCountryDrift ? ['off_topic_country_mention'] : [])].join(', ')})...`);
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

            if (validated.english.charCount < MIN_CHARACTERS) {
              throw new Error(`Cloudflare AI post still under ${MIN_CHARACTERS} chars (${validated.english.charCount} chars)`);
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
          const validated = isIndianPoliticsTrend
            ? validatePoliticalResponse(res, chosenTopic, pickedTrend?.category || 'POLITICS_MODI_GOVT', '', pickedTrend)
            : validateAIResponse(res, chosenTopic, chosenCategory, '');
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
          const validated = isIndianPoliticsTrend
            ? validatePoliticalResponse(res, chosenTopic, pickedTrend?.category || 'POLITICS_MODI_GOVT', '', pickedTrend)
            : validateAIResponse(res, chosenTopic, chosenCategory, '');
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
          const validated = isIndianPoliticsTrend
            ? validatePoliticalResponse(res, chosenTopic, pickedTrend?.category || 'POLITICS_MODI_GOVT', '', pickedTrend)
            : validateAIResponse(res, chosenTopic, chosenCategory, '');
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

      /* ---------------- TIER 5. FALLBACK (CUSTOM / INDIAN POLITICS / GLOBAL WARS / US-CHINA WAR / INDIA BANK) ---------------- */
      if (!candidate) {
        const fallback = isForcedNeutralMode
          ? buildCustomTopicFallback(chosenTopic, attempt, customTrendItems)
          : (isIndianPoliticsModeDefault && !isForcedCustom
              ? generateIndianPoliticsFallback(chosenCategory, '', cleanExcluded, avoidList, pickedTrend)
              : (isGlobalWarsModeDefault && !isForcedCustom
                  ? generateGlobalWarsFallback(chosenCategory, '', cleanExcluded, avoidList, pickedTrend)
                  : (isUsChinaModeDefault && !isForcedCustom
                      ? generateUsChinaWarFallback(chosenCategory, '', cleanExcluded, avoidList, pickedTrend)
                      : generateDynamicFallback(chosenCategory, '', cleanExcluded, avoidList, pickedTrend))));
        if (fallback) {
          candidate = fallback;
          providerName = isForcedNeutralMode
            ? 'Custom Topic Fallback'
            : (isIndianPoliticsModeDefault && !isForcedCustom
                ? 'Indian Politics Verified Multi-Source Bank'
                : (isGlobalWarsModeDefault && !isForcedCustom
                    ? 'Global Wars Conflict Monitor Bank'
                    : (isUsChinaModeDefault && !isForcedCustom ? 'US–China War Fallback Bank' : 'Engagement Fallback Bank')));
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
    : (isIndianPoliticsModeDefault && !isForcedCustom
        ? generateIndianPoliticsFallback(chosenCategory, '', cleanExcluded, avoidList, lastPickedTrend)
        : (isGlobalWarsModeDefault && !isForcedCustom
            ? generateGlobalWarsFallback(chosenCategory, '', cleanExcluded, avoidList, lastPickedTrend)
            : (isUsChinaModeDefault && !isForcedCustom
                ? generateUsChinaWarFallback(chosenCategory, '', cleanExcluded, avoidList, lastPickedTrend)
                : generateDynamicFallback(chosenCategory, '', cleanExcluded, avoidList, lastPickedTrend))));
  if (guaranteedFallback) {
    console.log(`[Pipeline] Retries exhausted. Serving guaranteed fresh fallback: "${guaranteedFallback.topic}"`);
    return {
      ...guaranteedFallback,
      provider: isForcedNeutralMode
        ? 'Custom Topic Fallback'
        : (isIndianPoliticsModeDefault && !isForcedCustom
            ? 'Indian Politics Verified Multi-Source Bank'
            : (isGlobalWarsModeDefault && !isForcedCustom
                ? 'Global Wars Conflict Monitor Bank'
                : (isUsChinaModeDefault && !isForcedCustom ? 'US–China War Fallback Bank' : 'Engagement Fallback Bank')))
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

  const isPoliticalStandard280 = Boolean(englishPost?.isStandard280 || englishPost?.maxChars === 280 || englishPost?.sourceUrl);
  const isIndiaFocused = !isPoliticalStandard280 && INDIA_MENTION_REGEX.test(`${topic} ${englishPost?.text || ''}`);
  const translationSystemPrompt = isPoliticalStandard280
    ? INDIAN_POLITICS_SYSTEM_PROMPT
    : (isIndiaFocused ? DEFAULT_PAKISTANI_INDIA_SYSTEM_PROMPT : CUSTOM_TOPIC_SYSTEM_PROMPT);

  const prompt = isPoliticalStandard280
    ? `Translate this verified Indian political X post into concise, accurate, non-partisan Roman Urdu while staying STRICTLY within 280 weighted X characters INCLUDING the exact source URL and hashtag.

ENGLISH POST:
"${englishPost.text}"

RULES:
- Keep confirmed facts clearly distinct from allegations.
- Preserve responses from the politicians/parties involved.
- Include this credible source URL verbatim: ${englishPost.sourceUrl || ''}
- Include 1 relevant hashtag (e.g. ${englishPost.hashtags || '#IndianPolitics'}).
- Total length MUST stay <= 280 weighted X characters (URL = 23 chars on X).
- ZERO unnecessary emojis. NEVER fabricate quotes or facts.
- Return ONLY valid JSON:
{
  "text": "Concise Roman Urdu post <= 280 weighted chars including source URL and hashtag"
}`
    : (isIndiaFocused
        ? `Translate this post into natural, everyday Pakistani Roman Urdu, keeping the voice of a Pakistani talking about Indians and everyday life in India.

ENGLISH POST:
"${englishPost.text}"

RULES:
- Preserve the exact 3-part layout separated by double line breaks (\\n\\n):
  Line 1: A single punchy hook line in Pakistani Roman Urdu talking about India/Indians.
  \\n\\n
  Paragraph 2: The real body in Pakistani Roman Urdu explaining the downside and effect on ordinary Indians with the exact same numbers and facts.
  \\n\\n
  Line 3: A short concluding takeaway or closing question in Roman Urdu.
- Use simple everyday conversational Pakistani words that anyone understands easily.
- Keep the exact same numbers, facts, and the final question intact.
- NEVER use cliché self-announcing phrases like "Pakistan mein baith kar", "Pakistan se", "Aik Pakistani ki nazar se", or "Sarhad paar dekhein" — speak straight into the topic.
- Every sentence must be short and easy to understand.
- STRICT MINIMUM LENGTH: Must be 400+ characters (420 to 580 characters total, NEVER under 400 and NEVER over 600).
- ZERO hashtags, ZERO emojis. NEVER use labels like "Hook:" or "Body:".
- Return ONLY valid JSON:
{
  "text": "Line 1 hook\\n\\nBody paragraph\\n\\nConclusion line"
}`
        : `Translate this post accurately into natural, conversational Roman Urdu. Stay 100% on the topic of the English post and DO NOT bring in unrelated countries like India or Pakistan.

ENGLISH POST:
"${englishPost.text}"

RULES:
- Preserve the exact 3-part layout separated by double line breaks (\\n\\n):
  Line 1: A single punchy hook line in Roman Urdu matching the English hook.
  \\n\\n
  Paragraph 2: The real body in Roman Urdu explaining the same trends, facts, and impact.
  \\n\\n
  Line 3: A short concluding takeaway or closing question in Roman Urdu.
- Use simple everyday conversational words that anyone understands easily.
- Keep the exact same numbers, facts, and the final question intact.
- Every sentence must be short and easy to understand.
- STRICT MINIMUM LENGTH: Must be 400+ characters (420 to 580 characters total, NEVER under 400 and NEVER over 600).
- ZERO hashtags, ZERO emojis. NEVER use labels like "Hook:" or "Body:".
- Return ONLY valid JSON:
{
  "text": "Line 1 hook\\n\\nBody paragraph\\n\\nConclusion line"
}`);

  const parseTranslationEntry = (rawText) => {
    if (isPoliticalStandard280) {
      const entry = formatPoliticalEntry(rawText, englishPost?.sourceUrl || '', englishPost?.hashtags || '#IndianPolitics');
      return !entry.isOverLimit && entry.charCount >= 60 ? entry : null;
    }
    const entry = formatEntry(rawText);
    return !entry.isOverLimit && entry.charCount >= MIN_CHARACTERS ? entry : null;
  };

  let romanEntry = null;

  if (cfToken && cfAccountId && !romanEntry) {
    try {
      let res = await callCloudflareAI(prompt, null, translationSystemPrompt);
      if (res && res.text) {
        if (isPoliticalStandard280) {
          romanEntry = parseTranslationEntry(res.text);
        } else {
          let entry = formatEntry(res.text);
          if (!entry.isOverLimit && ((entry.charCount >= 120 && entry.charCount < MIN_CHARACTERS) || hasSelfAnnouncingLocationCliche(entry.text))) {
            res = await callCloudflareAI(`${prompt}\n\nLENGTH FIX: Your last Roman Urdu draft was ${entry.charCount} characters or used a banned location opener. Ensure total length is strictly 420 to 580 characters (400+ required) and remove any cliché location opener like "Pakistan mein baith kar" or "Pakistan se".`, null, translationSystemPrompt);
            if (res && res.text) entry = formatEntry(res.text);
          }
          if (!entry.isOverLimit && entry.charCount >= MIN_CHARACTERS && !hasSelfAnnouncingLocationCliche(entry.text)) romanEntry = entry;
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
    const found = [...FALLBACK_BANK, ...US_CHINA_WAR_BANK, ...GLOBAL_WARS_BANK, ...INDIAN_POLITICS_BANK].find(
      item => item.topic === topic || (item.english && item.english.text === englishPost.text)
    );
    if (found && found.romanUrdu && found.romanUrdu.text) {
      romanEntry = isPoliticalStandard280 || found.primarySourceUrl
        ? formatPoliticalEntry(found.romanUrdu.text, found.primarySourceUrl || englishPost?.sourceUrl || '', found.hashtags || '#IndianPolitics')
        : formatEntry(found.romanUrdu.text);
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

  const isPoliticalStandard280 = Boolean(englishPost?.isStandard280 || englishPost?.maxChars === 280 || englishPost?.sourceUrl);
  const isIndiaFocused = !isPoliticalStandard280 && INDIA_MENTION_REGEX.test(`${topic} ${englishPost?.text || ''}`);
  const translationSystemPrompt = isPoliticalStandard280
    ? INDIAN_POLITICS_SYSTEM_PROMPT
    : (isIndiaFocused ? DEFAULT_PAKISTANI_INDIA_SYSTEM_PROMPT : CUSTOM_TOPIC_SYSTEM_PROMPT);

  const prompt = isPoliticalStandard280
    ? `Translate this verified Indian political X post into concise, accurate, non-partisan Urdu script (اردو) while staying STRICTLY within 280 weighted X characters INCLUDING the exact source URL and hashtag.

ENGLISH POST:
"${englishPost.text}"

RULES:
- Keep confirmed facts clearly distinct from allegations.
- Preserve responses from the politicians/parties involved.
- Include this credible source URL verbatim: ${englishPost.sourceUrl || ''}
- Include 1 relevant hashtag (e.g. ${englishPost.hashtags || '#IndianPolitics'}).
- Total length MUST stay <= 280 weighted X characters (URL = 23 chars on X).
- ZERO unnecessary emojis. NEVER fabricate quotes or facts.
- Return ONLY valid JSON:
{
  "text": "Concise Urdu script post <= 280 weighted chars including source URL and hashtag"
}`
    : (isIndiaFocused
        ? `Translate this post into very simple everyday Pakistani Urdu script (اردو), keeping the voice of a Pakistani talking about Indians and India's real issues.

ENGLISH POST:
"${englishPost.text}"

RULES:
- Preserve the exact 3-part layout separated by double line breaks (\\n\\n):
  Line 1: A single punchy hook line in Urdu (اردو) from a Pakistani observer's view about India/Indians.
  \\n\\n
  Paragraph 2: The real body in Urdu explaining the downside and everyday effect on ordinary Indians with the exact same numbers and facts.
  \\n\\n
  Line 3: A short concluding takeaway or closing question in Urdu.
- Use simple everyday Pakistani Urdu that an ordinary reader or shopkeeper understands easily.
- Avoid heavy bookish words or complicated literary terms.
- Keep the exact same numbers, facts, and the final question intact.
- NEVER use cliché openers like "پاکستان میں بیٹھ کر", "پاکستان سے", or "سرحد پار دیکھیں" — start straight with the fact.
- Every sentence must be short and easy to understand.
- STRICT MINIMUM LENGTH: Must be 400+ characters (420 to 580 characters total, NEVER under 400 and NEVER over 600).
- ZERO hashtags, ZERO emojis. NEVER use labels.
- Return ONLY valid JSON:
{
  "text": "اردو ہک لائن\\n\\nاردو باڈی پیراگراف\\n\\nاردو اختتامی لائن"
}`
        : `Translate this post accurately into simple everyday Urdu script (اردو). Stay 100% on the topic of the English post and DO NOT bring in unrelated countries like India or Pakistan.

ENGLISH POST:
"${englishPost.text}"

RULES:
- Preserve the exact 3-part layout separated by double line breaks (\\n\\n):
  Line 1: A single punchy hook line in Urdu (اردو) matching the English hook.
  \\n\\n
  Paragraph 2: The real body in Urdu explaining the same trends, facts, and impact.
  \\n\\n
  Line 3: A short concluding takeaway or closing question in Urdu.
- Use simple everyday Urdu that an ordinary reader understands easily.
- Avoid heavy bookish words or complicated literary terms.
- Keep the exact same numbers, facts, and the final question intact.
- Every sentence must be short and easy to understand.
- STRICT MINIMUM LENGTH: Must be 400+ characters (420 to 580 characters total, NEVER under 400 and NEVER over 600).
- ZERO hashtags, ZERO emojis. NEVER use labels.
- Return ONLY valid JSON:
{
  "text": "اردو ہک لائن\\n\\nاردو باڈی پیراگراف\\n\\nاردو اختتامی لائن"
}`);

  const parseTranslationEntry = (rawText) => {
    if (isPoliticalStandard280) {
      const entry = formatPoliticalEntry(rawText, englishPost?.sourceUrl || '', englishPost?.hashtags || '#IndianPolitics');
      return !entry.isOverLimit && entry.charCount >= 50 ? entry : null;
    }
    const entry = formatEntry(rawText);
    return !entry.isOverLimit && entry.charCount >= MIN_CHARACTERS ? entry : null;
  };

  let urduEntry = null;

  if (cfToken && cfAccountId && !urduEntry) {
    try {
      let res = await callCloudflareAI(prompt, null, translationSystemPrompt);
      if (res && res.text) {
        if (isPoliticalStandard280) {
          urduEntry = parseTranslationEntry(res.text);
        } else {
          let entry = formatEntry(res.text);
          if (!entry.isOverLimit && ((entry.charCount >= 120 && entry.charCount < MIN_CHARACTERS) || hasSelfAnnouncingLocationCliche(entry.text))) {
            res = await callCloudflareAI(`${prompt}\n\nLENGTH FIX: Your last Urdu draft was ${entry.charCount} characters or used a banned location opener. Ensure total length is strictly 420 to 580 characters (400+ required) and remove any cliché location opener like "پاکستان میں بیٹھ کر" or "پاکستان سے".`, null, translationSystemPrompt);
            if (res && res.text) entry = formatEntry(res.text);
          }
          if (!entry.isOverLimit && entry.charCount >= MIN_CHARACTERS && !hasSelfAnnouncingLocationCliche(entry.text)) urduEntry = entry;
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
    const found = [...FALLBACK_BANK, ...US_CHINA_WAR_BANK, ...GLOBAL_WARS_BANK, ...INDIAN_POLITICS_BANK].find(
      item => item.topic === topic || (item.english && item.english.text === englishPost.text)
    );
    if (found && found.plainUrdu && found.plainUrdu.text) {
      urduEntry = isPoliticalStandard280 || found.primarySourceUrl
        ? formatPoliticalEntry(found.plainUrdu.text, found.primarySourceUrl || englishPost?.sourceUrl || '', found.hashtags || '#IndianPolitics')
        : formatEntry(found.plainUrdu.text);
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

  const currentLen = candidate.english.charCount || candidate.english.text.length;
  const lengthInstruction = currentLen < MIN_CHARACTERS
    ? `CRITICAL LENGTH FIX: The current draft is only ${currentLen} characters, which is TOO SHORT (under the strict ${MIN_CHARACTERS}-character minimum). Expand Paragraph 2 by adding one clear everyday effect sentence in simple words so the final post is strictly between 420 and 560 characters.`
    : `LENGTH: Strictly 400+ characters (420 to 560 characters ideal, NEVER under 400 and NEVER over 600). ZERO hashtags, ZERO emojis, NO labels.`;

  let polishPrompt = '';
  let sysPrompt = DEFAULT_PAKISTANI_INDIA_SYSTEM_PROMPT;

  if (isIndianPoliticsMode) {
    sysPrompt = INDIAN_POLITICS_SYSTEM_PROMPT;
    const verifiedStory = candidate.verifiedStory || null;
    const expectedUrl = verifiedStory?.primarySourceUrl || candidate.english?.sourceUrl || '';
    const currentWeighted = candidate.english?.weightedCount || calculateXCharacterCount(candidate.english?.fullPost || candidate.english?.text || '', { maxChars: 280 }).weightedCount;
    polishPrompt = `Rewrite and tighten this Indian political X post so it strictly obeys every AI Political News Bot rule.

CURRENT DRAFT (${currentWeighted} weighted X chars):
"${candidate.english.fullPost || candidate.english.text}"

VERIFIED MULTI-SOURCE RESEARCH BRIEF:
${liveFactsBrief || '- Keep facts verified and include the credible source link.'}

STRICT COMPLIANCE FIX RULES:
1. MAX LENGTH 280 X WEIGHTED CHARACTERS INCLUDING LINK & HASHTAGS (each URL counts as 23 weighted chars on X). Keep prose ~175-220 chars so total weighted count is strictly <= 280!
2. INCLUDE CREDIBLE SOURCE URL VERBATIM: ${expectedUrl}
3. INCLUDE 1-2 RELEVANT TRENDING HASHTAGS (e.g. ${verifiedStory?.hashtags || '#IndianPolitics'}).
4. ZERO UNNECESSARY EMOJIS, ZERO CLICKBAIT, ZERO PERSONAL ATTACKS, ZERO FABRICATED FACTS OR QUOTES.
5. DISTINGUISH ALLEGATIONS FROM CONFIRMED FACTS ("alleged", "probe", "court review", etc.) AND INCLUDE PARTY/POLITICIAN RESPONSE.

Return ONLY valid JSON:
{
  "topic": "${(candidate.topic || '').replace(/"/g, "'")}",
  "subtopic": "${(candidate.subtopic || '').replace(/"/g, "'")}",
  "category": "${candidate.category || 'POLITICS_MODI_GOVT'}",
  "text": "Tightened compliant political post <= 280 weighted chars including ${expectedUrl} and #Hashtag"
}`;
    const polishedRes = await callCloudflareAI(polishPrompt, null, sysPrompt);
    return validatePoliticalResponse(polishedRes, candidate.topic, candidate.category, candidate.subtopic, verifiedStory);
  }

  if (isCustomNeutralMode) {
    sysPrompt = CUSTOM_TOPIC_SYSTEM_PROMPT;
    polishPrompt = `Rewrite this X post so it sounds like a sharp insider revealing a RARELY-KNOWN, CRAZY-TO-HEAR analytical insight inside live trends of "${(candidate.topic || '').replace(/"/g, "'")}" using the simplest everyday words.

CURRENT DRAFT (${currentLen} chars):
"${candidate.english.text}"
${liveFactsBrief ? `\nLIVE TREND SIGNALS TO GROUND THE POST:\n${liveFactsBrief}\n` : ''}
STRICT REWRITE RULES:
1. IGNORE INDIA / PAKISTAN: Remove any mention of India, Indians, or Pakistan unless explicitly requested by the topic. Focus 100% on "${(candidate.topic || '').replace(/"/g, "'")}".
2. NO OBVIOUS EVERYDAY TALK OR GENERIC FILLER: Remove vague clichés ("People everywhere are talking about...", "Tech moves fast"). Focus on ONE crazy, counter-intuitive second-order mechanism inside this topic.
3. NOT STIFF NEWS: Remove newspaper phrases ("A report says", "Today", "Yesterday", "Latest news").
4. HIDDEN MECHANISM + REAL CONSEQUENCE: Explain WHY this surprising twist happens and what real shock it creates right now.
5. SIMPLEST POSSIBLE WORDS: Replace every long or fancy word (like infrastructure, disparity, demographic, inflation, macroeconomic, expenditure, deteriorating) with tiny everyday words a 12-year-old uses.
6. SHORT SENTENCES: 5 to 12 words per sentence.
7. EXACT 3-PART LAYOUT separated by \\n\\n:
   Line 1: Punchy hook dropping a crazy rarely-known analytical twist inside the topic.
   \\n\\n
   Paragraph 2: 2-3 simple sentences explaining why it happens + real impact right now.
   \\n\\n
   Line 3: Short, sharp closing question.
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
    polishPrompt = `Rewrite this X post about an ongoing war update so it combines sharp analysis with a warm, humanized perspective in the EASIEST possible everyday English.

CURRENT DRAFT (${currentLen} chars):
"${candidate.english.text}"

VERIFIED CONFLICT MONITORING DATA TO KEEP ACCURATE:
${liveFactsBrief || '- Keep verified UN, ACLED, UNHCR, or border-monitoring numbers accurate.'}

STRICT REWRITE RULES:
1. ANALYTICAL + HUMANIZED STORY: Explain BOTH why the war update/blockade keeps going AND show real human families, farmers, mothers, or travelers caught on the ground. Remove any cliché openers like "Sitting in Pakistan" or "From Pakistan".
2. NOT DRY NEWS BULLETINS: Remove newspaper leads ("According to a new report...", "Today...", "Breaking news...", "Yesterday...").
3. EASIEST EVERYDAY WORDS: Replace every long or stiff word (infrastructure, disparity, demographic, inflation, macroeconomic, expenditure, deteriorating, exacerbating, proliferation, unprecedented, hostilities) with warm, simple words any 12-year-old understands.
4. SHORT SENTENCES: 5 to 12 words per sentence.
5. EXACT 3-PART LAYOUT separated by \\n\\n:
   Line 1: Warm punchy hook tying the war update to ordinary human life.
   \\n\\n
   Paragraph 2: 2-3 short easy sentences with verified numbers + analytical cause + real human impact.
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
    polishPrompt = `Rewrite this X post so it exposes a RARELY-KNOWN, CRAZY-TO-HEAR analytical paradox about US–China war, chips, defense math, or supply chains using the simplest everyday words.

CURRENT DRAFT (${currentLen} chars):
"${candidate.english.text}"

VERIFIED DATA TO KEEP ACCURATE:
${liveFactsBrief || '- Keep verified US–China defense, chip, mineral, or shipping numbers accurate.'}

STRICT REWRITE RULES:
1. STAY 100% ON US–CHINA WAR & RIVALRY: Remove any unrelated India/Pakistan mentions or self-announcing clichés like "Sitting in Pakistan" or "From Pakistan". Jump straight into the shocking fact!
2. NOT OBVIOUS EVERYDAY TALK OR NEWS: Remove obvious surface lines and newspaper phrases ("A report says", "Today", "Yesterday", "Latest news"). Keep one surprising, counter-intuitive analytical truth front and center.
3. HIDDEN WAR CHOKEPOINT + REAL SHOCK: Explain WHY the hidden bottleneck happens and what shock it causes in battle or daily prices.
4. SIMPLEST POSSIBLE WORDS: Replace every long or fancy word (like infrastructure, disparity, demographic, inflation, macroeconomic, expenditure, deteriorating, unprecedented) with tiny everyday words a 12-year-old uses.
5. SHORT SENTENCES: 5 to 12 words per sentence.
6. EXACT 3-PART LAYOUT separated by \\n\\n:
   Line 1: Punchy hook sentence jumping straight into a crazy rarely-known US–China war paradox.
   \\n\\n
   Paragraph 2: 2-3 simple sentences with the accurate latest number + hidden mechanism + real shock.
   \\n\\n
   Line 3: Short, sharp closing question.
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
    polishPrompt = `Rewrite this X post so it sounds naturally like **a Pakistani talking about Indians** and revealing a RARELY-KNOWN, CRAZY-TO-HEAR analytical paradox in India, using the simplest words.

CURRENT DRAFT (${currentLen} chars):
"${candidate.english.text}"

VERIFIED FACTS TO KEEP ACCURATE:
${liveFactsBrief || '- Keep the verified numbers accurate.'}

STRICT REWRITE RULES:
1. PAKISTANI PERSPECTIVE ON INDIANS (NO LOCATION CLICHÉS): Keep the sharp, candid Pakistani observer tone talking naturally about how this hidden paradox hits everyday Indians, AND STRICTLY REMOVE any literal cliché self-label like "Sitting in Pakistan", "From Pakistan", "Here in Pakistan", "As a Pakistani", or "Looking across the border". Jump straight into the shocking fact! Keep it grounded, analytical, and civil—zero hate speech.
2. NOT OBVIOUS EVERYDAY TALK OR NEWS: Remove obvious surface complaints and newspaper phrases ("A report says", "Today", "Yesterday", "Latest news"). Keep the surprising, counter-intuitive analytical truth front and center.
3. INDIA PARADOX + REAL SHOCK: Explain WHY the hidden link happens and how it hurts ordinary Indian families, students, or workers.
4. SIMPLEST POSSIBLE WORDS: Replace every long or fancy word (like infrastructure, disparity, demographic, inflation, macroeconomic, expenditure, deteriorating) with tiny everyday words a 12-year-old uses.
5. SHORT SENTENCES: 5 to 12 words per sentence.
6. EXACT 3-PART LAYOUT separated by \\n\\n:
   Line 1: Punchy hook sentence jumping straight into a crazy rarely-known fact about India/Indians (never "Sitting in Pakistan").
   \\n\\n
   Paragraph 2: 2-3 simple sentences with the accurate latest number + hidden mechanism + human effect on Indians.
   \\n\\n
   Line 3: Short, sharp closing question.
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
