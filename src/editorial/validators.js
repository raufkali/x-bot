/**
 * Editorial Validation Suite
 *
 * Implements:
 * 1. Topic Lock & Alignment Validator
 * 2. Statistical Accuracy & Relevance Validator
 * 3. Multi-Level Novelty & Duplicate Validator (exact, paragraph-level, headline,
 *    30-day event cooldown, hook/conclusion/pattern/stat repetition, embedding cosine)
 * 4. Source Reference Validator (no fabricated URLs)
 * 5. 100-Point Quality Review Rubric (configurable threshold, default 85)
 * 6. Urdu & Roman Urdu Translation Accuracy Validator
 */

import {
  BANNED_OPENING_PHRASES,
  BANNED_CONCLUSION_PHRASES,
  GENERIC_FILLER_PHRASES,
  SENSATIONALISM_PATTERNS,
  EDITORIAL_LENGTH_BOUNDS
} from './categories.js';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'into', 'over', 'after', 'amid',
  'under', 'about', 'while', 'where', 'when', 'what', 'which', 'their', 'there', 'these',
  'those', 'have', 'has', 'had', 'were', 'was', 'are', 'been', 'being', 'will', 'would',
  'could', 'should', 'does', 'did', 'done', 'not', 'but', 'than', 'then', 'also', 'more',
  'most', 'many', 'much', 'very', 'some', 'such', 'only', 'just', 'still', 'even', 'both',
  'between', 'across', 'through', 'against', 'without', 'within', 'because', 'before',
  'since', 'during', 'india', 'indian', 'indians', 'country', 'nation', 'people', 'says',
  'said', 'report', 'reports', 'show', 'shows', 'data', 'new', 'year', 'years', 'one', 'two'
]);

// Known legacy injected statistics that must NEVER appear unless explicitly in researchPacket.relevantStatistics or confirmedFacts
const KNOWN_LEGACY_MACRO_STATS = [
  { pattern: /\b43\.9\s*%/i, label: '43.9% out-of-pocket health spending', allowedCategories: ['HEALTHCARE_ENVIRONMENT'] },
  { pattern: /\b71\.6\s*%/i, label: '71.6% vulnerable employment', allowedCategories: ['ECONOMY_FINANCE'] },
  { pattern: /\b41\.6\s*%/i, label: '41.6% agricultural employment', allowedCategories: ['HEALTHCARE_ENVIRONMENT', 'ECONOMY_FINANCE'] },
  { pattern: /\b90\.4\s*%/i, label: '90.4% agricultural freshwater withdrawal', allowedCategories: ['HEALTHCARE_ENVIRONMENT'] },
  { pattern: /\b34(?:\.\d)?\s*%\b(?=[^.\n]{0,50}(?:interest|debt|revenue|tax))/i, label: '34% interest share of central revenue', allowedCategories: ['ECONOMY_FINANCE', 'POLITICS_GOVERNANCE'] },
  { pattern: /\b4\.1\s*%\b(?=[^.\n]{0,45}(?:education|gdp|school))/i, label: '4.1% education expenditure of GDP', allowedCategories: ['EDUCATION_YOUTH'] }
];

// Known distorted interpretations of World Bank indicators
const INDICATOR_DISTORTION_PATTERNS = [
  {
    re: /\b90(?:\.4)?\s*%[^.\n]{0,90}\b(strictly\s+for\s+export|exported\s+crops?\s+only|shipped\s+abroad|drinking\s+water|tap\s+water|household\s+water)\b/i,
    reason: 'Distorts ER.H2O.FWAG.ZS (total agricultural freshwater withdrawals, not exclusively exported crops or household drinking water)'
  },
  {
    re: /\b71\.6\s*%[^.\n]{0,90}\b(without\s+written\s+contracts|unemployed|jobless)\b/i,
    reason: 'Distorts SL.EMP.VULN.ZS (vulnerable employment means own-account and contributing family workers, not unemployment)'
  },
  {
    re: /\b34(?:\.\d)?\s*%[^.\n]{0,90}\b(only\s+tax|solely\s+tax|central\s+tax\s+money\s+eaten)\b/i,
    reason: 'Distorts GC.XPN.INTP.RV.ZS (share of total central government revenue, not exclusively tax revenue)'
  }
];

export function tokenizeContentWords(text = '') {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length > 2 && !STOP_WORDS.has(w));
}

export function extractParagraphs(text = '') {
  return String(text || '')
    .split(/\n\s*\n+/)
    .map(p => p.trim())
    .filter(p => p.length > 15);
}

export function extractOpeningAndConclusion(text = '') {
  const clean = String(text || '').trim();
  const paragraphs = extractParagraphs(clean);
  const sentences = clean.split(/(?<=[.!?])\s+/).map(s => s.trim()).filter(Boolean);
  const openingHook = sentences[0] || paragraphs[0] || clean.slice(0, 140);
  const conclusion = sentences.length > 1 ? sentences[sentences.length - 1] : (paragraphs[paragraphs.length - 1] || '');
  const mainBody = paragraphs.length >= 3
    ? paragraphs.slice(1, -1).join('\n\n')
    : (paragraphs.length === 2 ? paragraphs[1] : clean);
  return { openingHook, mainBody, conclusion, paragraphs };
}

export function jaccardSimilarity(tokensA, tokensB) {
  const setA = tokensA instanceof Set ? tokensA : new Set(tokensA);
  const setB = tokensB instanceof Set ? tokensB : new Set(tokensB);
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const t of setA) {
    if (setB.has(t)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union > 0 ? intersection / union : 0;
}

export function bagOfWordsCosine(textA = '', textB = '') {
  const tokensA = tokenizeContentWords(textA);
  const tokensB = tokenizeContentWords(textB);
  if (tokensA.length === 0 || tokensB.length === 0) return 0;

  const freqA = new Map();
  const freqB = new Map();
  for (const t of tokensA) freqA.set(t, (freqA.get(t) || 0) + 1);
  for (const t of tokensB) freqB.set(t, (freqB.get(t) || 0) + 1);

  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (const [k, v] of freqA.entries()) {
    magA += v * v;
    if (freqB.has(k)) dot += v * freqB.get(k);
  }
  for (const v of freqB.values()) magB += v * v;

  if (magA === 0 || magB === 0) return 0;
  return dot / (Math.sqrt(magA) * Math.sqrt(magB));
}

export function vectorCosineSimilarity(vecA, vecB) {
  if (!Array.isArray(vecA) || !Array.isArray(vecB) || vecA.length === 0 || vecA.length !== vecB.length) {
    return null;
  }
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < vecA.length; i++) {
    dot += vecA[i] * vecB[i];
    magA += vecA[i] * vecA[i];
    magB += vecB[i] * vecB[i];
  }
  if (magA === 0 || magB === 0) return 0;
  return dot / (Math.sqrt(magA) * Math.sqrt(magB));
}

/**
 * 1. Topic Lock & Alignment Validator
 * Ensures the generated draft genuinely explains the locked topic and does not drift
 * onto an unrelated issue (e.g., 44 lakh green jobs -> clerk jobs; highway tolls -> farm water).
 */
export function validateTopicLock(draftText = '', lockedTopic = '', researchPacket = {}) {
  const cleanDraft = String(draftText || '').trim();
  const cleanTopic = String(lockedTopic || researchPacket.selectedTopic || '').trim();
  const issues = [];

  if (!cleanDraft || !cleanTopic) {
    return { valid: false, score: 0, matchedTokens: [], matchedEntities: [], overlapRatio: 0, issues: ['Missing draft text or locked topic'] };
  }

  const topicTokens = Array.from(new Set(tokenizeContentWords(cleanTopic)));
  const draftLower = cleanDraft.toLowerCase();
  const draftTokenSet = new Set(tokenizeContentWords(cleanDraft));

  // Prefix stem match (>= 4 chars) to handle plurals/tenses (e.g. toll/tolls, job/jobs, educate/education)
  const matchedTokens = topicTokens.filter(tok => {
    if (draftTokenSet.has(tok) || draftLower.includes(tok)) return true;
    if (tok.length >= 5) {
      const stem = tok.slice(0, Math.max(4, tok.length - 2));
      for (const dt of draftTokenSet) {
        if (dt.startsWith(stem)) return true;
      }
    }
    return false;
  });

  // Also check named entities from research packet
  const packetEntities = Array.isArray(researchPacket.entities) ? researchPacket.entities : [];
  const matchedEntities = packetEntities.filter(ent => draftLower.includes(String(ent).toLowerCase()));

  // Check distinctive numbers in the locked topic (e.g., "44 lakh", "10", "2026", "1991")
  const topicNumbers = Array.from(new Set(cleanTopic.match(/\b\d+(?:\.\d+)?\b/g) || []));
  const matchedNumbers = topicNumbers.filter(n => draftLower.includes(n));

  const overlapRatio = topicTokens.length > 0 ? matchedTokens.length / topicTokens.length : 0;

  // Detect explicit off-topic drift domains when topic has nothing to do with them
  const driftChecks = [
    {
      topicAbsentRe: /\b(clerk|clerical|ssc|sarkari|peon)\b/i,
      draftPresentRe: /\b(clerk\s+lines?|government\s+clerk|peon\s+posts?)\b/i,
      reason: 'Draft drifted onto government clerk jobs unrelated to the locked topic'
    },
    {
      topicAbsentRe: /\b(water|groundwater|irrigation|paddy|farming|farmer|crop|agriculture|aquifer)\b/i,
      draftPresentRe: /\b(90\.4%|paddy\s+wells|agricultural\s+freshwater|exported\s+rice\s+and\s+sugar|farmers?\s+pump\s+groundwater)\b/i,
      reason: 'Draft drifted onto agricultural water / farming unrelated to the locked topic'
    },
    {
      topicAbsentRe: /\b(hospital|health|medical|clinic|doctor|pharma|ayushman|disease)\b/i,
      draftPresentRe: /\b(43\.9%|hospital\s+bills\s+from\s+pocket|out-of-pocket\s+health)\b/i,
      reason: 'Draft drifted onto healthcare out-of-pocket statistics unrelated to the locked topic'
    }
  ];

  for (const check of driftChecks) {
    if (!check.topicAbsentRe.test(cleanTopic) && check.draftPresentRe.test(cleanDraft)) {
      issues.push(check.reason);
    }
  }

  const minRequiredMatches = topicTokens.length >= 4 ? 2 : 1;
  if (matchedTokens.length < minRequiredMatches && matchedEntities.length === 0) {
    issues.push(`Low topic alignment: matched only ${matchedTokens.length}/${topicTokens.length} topic keywords`);
  }
  if (overlapRatio < 0.22 && matchedEntities.length === 0) {
    issues.push(`Topic overlap too low (${Math.round(overlapRatio * 100)}%) — possible topic drift`);
  }

  // Score out of 20
  let score = Math.round(Math.min(1, overlapRatio * 1.9) * 14);
  if (matchedEntities.length > 0) score += Math.min(4, matchedEntities.length * 2);
  if (topicNumbers.length === 0 || matchedNumbers.length > 0) score += 2;
  if (issues.length > 0) score = Math.min(score, 8);

  return {
    valid: issues.length === 0 && score >= 12,
    score: Math.max(0, Math.min(20, score)),
    matchedTokens,
    matchedEntities,
    overlapRatio,
    issues
  };
}

/**
 * 2. Statistical Accuracy & Relevance Validator
 * Prevents unrelated stats (e.g., 43.9% healthcare in an air purifier or highway toll post)
 * and prevents misrepresenting official indicator definitions.
 */
export function validateStatisticsUsage(draftText = '', researchPacket = {}) {
  const cleanDraft = String(draftText || '');
  const issues = [];

  const allowedStats = Array.isArray(researchPacket.relevantStatistics) ? researchPacket.relevantStatistics : [];
  const allowedFactsBlob = [
    researchPacket.selectedTopic || '',
    researchPacket.verifiedEvent || '',
    ...(researchPacket.confirmedFacts || []),
    ...allowedStats.map(s => `${s.indicatorName || ''} ${s.value || ''} ${s.formattedValue || ''} ${s.definition || ''}`)
  ].join(' ').toLowerCase();

  // Check for distorted indicator definitions
  for (const dist of INDICATOR_DISTORTION_PATTERNS) {
    if (dist.re.test(cleanDraft)) {
      issues.push(dist.reason);
    }
  }

  // Check for ungrounded legacy World Bank stats injected into unrelated topics
  for (const legacy of KNOWN_LEGACY_MACRO_STATS) {
    if (legacy.pattern.test(cleanDraft)) {
      const numMatch = cleanDraft.match(legacy.pattern)?.[0]?.toLowerCase() || '';
      const explicitlyInResearch = allowedFactsBlob.includes(numMatch.replace(/\s+/g, '')) ||
        allowedFactsBlob.includes(numMatch);
      const isHealthcareAirPurifierEdge =
        legacy.label.includes('43.9%') &&
        /\b(air purifier|highway|toll|expressway|metro|fastag)\b/i.test(researchPacket.selectedTopic || '') &&
        !/\b(hospital|health\s*care|medical\s+bill|out-of-pocket)\b/i.test(researchPacket.selectedTopic || '');

      if (!explicitlyInResearch || isHealthcareAirPurifierEdge) {
        issues.push(`Unrelated or ungrounded macro statistic injected: ${legacy.label}`);
      }
    }
  }

  return {
    valid: issues.length === 0,
    issues
  };
}

/**
 * 3. Source Reference Validator
 * Ensures every URL in structuredDraft.sourceReferences exists in the retrieved Research Packet.
 */
export function validateSourceReferences(structuredDraft = {}, researchPacket = {}) {
  const refs = [
    ...(Array.isArray(structuredDraft.sourceReferences) ? structuredDraft.sourceReferences : []),
    ...(Array.isArray(structuredDraft.sourceUrls) ? structuredDraft.sourceUrls : [])
  ];
  const bodyText = String(structuredDraft.post || structuredDraft.text || '');
  const inlineUrls = bodyText.match(/https?:\/\/[^\s)>"']+/gi) || [];
  const allCandidates = Array.from(new Set([...refs, ...inlineUrls]));

  const allowedUrls = new Set((researchPacket.sourceUrls || []).map(u => String(u).trim().toLowerCase()));
  const issues = [];

  for (const ref of allCandidates) {
    const clean = String(ref || '').trim().replace(/[.,;!?]+$/, '');
    if (/^https?:\/\//i.test(clean)) {
      if (allowedUrls.size > 0 && !allowedUrls.has(clean.toLowerCase())) {
        issues.push(`Unverified or fabricated source URL not in research packet: ${clean}`);
      } else if (allowedUrls.size === 0) {
        issues.push(`Fabricated source URL emitted with empty research URL list: ${clean}`);
      }
    }
  }

  return {
    valid: issues.length === 0,
    issues
  };
}

/**
 * 4. Multi-Level Novelty & Duplicate Validator
 */
export function validateNoveltyAndDuplicates(draftText = '', meta = {}, historyRecords = [], options = {}) {
  const cleanDraft = String(draftText || '').trim();
  const topic = String(meta.topic || '').trim();
  const eventId = String(meta.eventId || '').trim();
  const writingPattern = String(meta.writingPattern || '').trim();
  const statisticsUsed = Array.isArray(meta.statisticsUsed) ? meta.statisticsUsed : [];
  const embedding = Array.isArray(meta.semanticEmbedding) ? meta.semanticEmbedding : null;

  const paragraphThreshold = options.paragraphSimilarityThreshold ?? 0.52;
  const semanticThreshold = options.semanticSimilarityThreshold ?? 0.82;
  const eventCooldownDays = options.eventCooldownDays ?? 30;
  const nowMs = options.nowMs ?? Date.now();

  const issues = [];
  const { openingHook, conclusion, paragraphs } = extractOpeningAndConclusion(cleanDraft);
  const draftLower = cleanDraft.toLowerCase();
  const openingLower = openingHook.toLowerCase();
  const conclusionLower = conclusion.toLowerCase();

  // A. Check banned opening clichés, conclusion clichés, and generic filler
  for (const phrase of BANNED_OPENING_PHRASES) {
    if (draftLower.includes(phrase)) {
      issues.push(`Contains banned cliché phrase: "${phrase}"`);
    }
  }
  for (const phrase of BANNED_CONCLUSION_PHRASES) {
    if (conclusionLower.includes(phrase) || draftLower.includes(phrase)) {
      issues.push(`Contains banned formulaic conclusion phrase: "${phrase}"`);
    }
  }
  for (const filler of GENERIC_FILLER_PHRASES) {
    if (draftLower.includes(filler)) {
      issues.push(`Contains generic filler phrase: "${filler}"`);
    }
  }

  const draftTokens = new Set(tokenizeContentWords(cleanDraft));
  const topicTokens = new Set(tokenizeContentWords(topic));
  const openingTokens = new Set(tokenizeContentWords(openingHook));
  const conclusionTokens = new Set(tokenizeContentWords(conclusion));

  const recentRecords = Array.isArray(historyRecords) ? historyRecords : [];

  // B. Check writing pattern rotation (avoid repeating last 3)
  if (writingPattern) {
    const lastThreePatterns = recentRecords.slice(0, 3).map(r => r?.writingPattern).filter(Boolean);
    if (lastThreePatterns.includes(writingPattern)) {
      issues.push(`Writing pattern "${writingPattern}" was already used within the last 3 posts`);
    }
  }

  // C. Check statistic reuse within recent 5 posts
  if (statisticsUsed.length > 0) {
    const recentStatIds = new Set(
      recentRecords.slice(0, 5).flatMap(r => Array.isArray(r?.statisticsUsed) ? r.statisticsUsed : [])
    );
    for (const statId of statisticsUsed) {
      if (recentStatIds.has(statId)) {
        issues.push(`Statistic "${statId}" was already used recently`);
      }
    }
  }

  // D. Compare against historical records (exact, paragraph-level, headline, event cooldown, opening/conclusion, semantic)
  for (const rec of recentRecords) {
    if (!rec) continue;
    const recText = String(rec.completePost || rec.englishText || rec.postText || '').trim();
    const recTopic = String(rec.originalTopic || rec.topic || '').trim();
    const recStatus = String(rec.status || '').toUpperCase();
    const isExcluded = recStatus === 'EXCLUDED' || rec.excludedPermanently === true;
    const recTimeMs = rec.publishedAt || rec.generatedAt || rec.createdAt
      ? new Date(rec.publishedAt || rec.generatedAt || rec.createdAt).getTime()
      : 0;
    const ageDays = recTimeMs > 0 ? (nowMs - recTimeMs) / (1000 * 60 * 60 * 24) : 0;

    // 1. Exact duplicate post
    if (recText && recText.toLowerCase() === draftLower) {
      issues.push(`Exact duplicate of previously stored post (${recTopic || rec.id})`);
      break;
    }

    // 2. Permanent exclusion or 30-day event cooldown
    if (eventId && rec.eventId && rec.eventId === eventId) {
      if (isExcluded || ageDays <= eventCooldownDays) {
        issues.push(`Repeated event "${eventId}" (${isExcluded ? 'permanently excluded' : `within ${eventCooldownDays}-day cooldown`})`);
        break;
      }
    }

    // 3. Headline / topic similarity (stronger for permanently excluded topics or within cooldown)
    if (topic && recTopic) {
      const recTopicTokens = new Set(tokenizeContentWords(recTopic));
      const topicSim = jaccardSimilarity(topicTokens, recTopicTokens);
      const topicCosine = bagOfWordsCosine(topic, recTopic);
      if (isExcluded && (topicSim >= 0.45 || topicCosine >= 0.55)) {
        issues.push(`Topic matches permanently excluded item: "${recTopic}"`);
        break;
      }
      if (!isExcluded && ageDays <= eventCooldownDays && (topicSim >= 0.60 || topicCosine >= 0.68)) {
        issues.push(`Topic too similar to recent post within ${eventCooldownDays} days: "${recTopic}"`);
        break;
      }
    }

    // 4. Paragraph-level duplicate detection (catches identical template paragraphs across unrelated topics!)
    if (recText) {
      const recParagraphs = extractParagraphs(recText);
      let paragraphDupFound = false;
      for (const p of paragraphs) {
        if (p.length < 45) continue;
        const pTokens = new Set(tokenizeContentWords(p));
        if (pTokens.size < 5) continue;
        for (const rp of recParagraphs) {
          if (rp.length < 45) continue;
          if (p.toLowerCase() === rp.toLowerCase()) {
            issues.push(`Identical paragraph reused from previous post ("${recTopic.slice(0, 60)}")`);
            paragraphDupFound = true;
            break;
          }
          const rpTokens = new Set(tokenizeContentWords(rp));
          const pSim = jaccardSimilarity(pTokens, rpTokens);
          const pCos = bagOfWordsCosine(p, rp);
          if (pSim >= paragraphThreshold || pCos >= 0.68) {
            issues.push(`Near-identical paragraph (${Math.round(Math.max(pSim, pCos) * 100)}% overlap) reused from previous post ("${recTopic.slice(0, 60)}")`);
            paragraphDupFound = true;
            break;
          }
        }
        if (paragraphDupFound) break;
      }
      if (paragraphDupFound) break;
    }

    // 5. Opening hook repetition (last 10 posts)
    const recHook = String(rec.openingHook || '').trim();
    if (recHook && openingHook && recentRecords.indexOf(rec) < 10) {
      const hookSim = jaccardSimilarity(openingTokens, new Set(tokenizeContentWords(recHook)));
      if (hookSim >= 0.62) {
        issues.push(`Opening hook repeats recent phrasing from "${recTopic.slice(0, 50)}"`);
      }
    }

    // 6. Conclusion repetition (last 10 posts)
    const recConclusion = String(rec.conclusion || '').trim();
    if (recConclusion && conclusion && recentRecords.indexOf(rec) < 10) {
      const concSim = jaccardSimilarity(conclusionTokens, new Set(tokenizeContentWords(recConclusion)));
      if (concSim >= 0.65) {
        issues.push(`Conclusion repeats recent closing structure from "${recTopic.slice(0, 50)}"`);
      }
    }

    // 7. Semantic embedding cosine similarity (if available) + full-text cosine fallback
    if (embedding && Array.isArray(rec.semanticEmbedding) && rec.semanticEmbedding.length === embedding.length) {
      const cos = vectorCosineSimilarity(embedding, rec.semanticEmbedding);
      if (cos !== null && cos >= semanticThreshold) {
        issues.push(`Semantic embedding similarity too high (${cos.toFixed(2)}) with "${recTopic.slice(0, 50)}"`);
        break;
      }
    } else if (recText) {
      const fullCos = bagOfWordsCosine(cleanDraft, recText);
      const fullJac = jaccardSimilarity(draftTokens, new Set(tokenizeContentWords(recText)));
      if (fullCos >= 0.72 || fullJac >= 0.58) {
        issues.push(`Overall content too similar (${Math.round(fullCos * 100)}% cosine) to "${recTopic.slice(0, 50)}"`);
        break;
      }
    }
  }

  return {
    valid: issues.length === 0,
    issues
  };
}

/**
 * 5. 100-Point Editorial Quality Review Rubric
 *
 * Weights:
/**
 * 5. Strict Plain-Text Formatting Validator (applies identically to English, Urdu, and Roman Urdu)
 * Rejects URLs/links, Markdown syntax, emojis, headings/labels, unnecessary hashtags, and walls of text.
 */
export function validatePlainTextFormatting(text = '', options = {}) {
  const clean = String(text || '').trim();
  const issues = [];

  if (!clean) {
    return { valid: false, issues: ['Post text is empty'] };
  }

  // 1. Strictly reject URLs / links in post text (URLs are stored separately for internal verification)
  if (/https?:\/\/\S+/i.test(clean) || /\bwww\.[a-z0-9-]+\.[a-z]{2,}/i.test(clean) || /\b[a-z0-9-]+\.(?:com|org|in|gov\.in|net|co\.in)\/\S+/i.test(clean)) {
    issues.push('Post contains a URL or web link (URLs must be stored separately, not inside post text)');
  }

  // 2. Strictly reject Markdown syntax (bold, italic, inline code, links, headings, blockquotes, bullet lists)
  if (/\*\*[^*\n]+\*\*/.test(clean) || /__[^_\n]+__/.test(clean)) {
    issues.push('Post contains Markdown bold formatting');
  }
  if (/(^|[\s(])\*[^*\n]{2,}\*(?=[\s).,!?:;]|$)/.test(clean)) {
    issues.push('Post contains Markdown italic formatting');
  }
  if (/`[^`\n]+`/.test(clean) || /\[[^\]]+\]\([^)]+\)/.test(clean)) {
    issues.push('Post contains Markdown code or link syntax');
  }
  if (/^\s*#{1,6}\s+/m.test(clean) || /^\s*>\s+/m.test(clean)) {
    issues.push('Post contains Markdown heading or blockquote syntax');
  }
  if (/^\s*(?:[-*•▪▸]|\d+\.)\s+/m.test(clean)) {
    issues.push('Post contains bullet or numbered list formatting instead of natural prose paragraphs');
  }

  // 3. Strictly reject emojis / pictographs
  if (/\p{Extended_Pictographic}/u.test(clean) || /[\u2600-\u27BF]/.test(clean)) {
    issues.push('Post contains emojis (strictly plain text required)');
  }

  // 4. Strictly reject hashtags
  if (/(^|\s)#[A-Za-z0-9_\u0600-\u06FF]+/.test(clean)) {
    issues.push('Post contains hashtags (avoid hashtags in plain-text editorial posts)');
  }

  // 5. Strictly reject headings or synthetic structural labels
  if (/^\s*(?:headline|title|hook|summary|context|analysis|causes?|consequences?|impact|takeaway|conclusion|verdict|why it matters|key point|background|update|thread|breaking)\s*[:\-–]/im.test(clean)) {
    issues.push('Post contains a heading or section label (use natural plain-text paragraphs only)');
  }

  // 6. Readable paragraphs check (require >= 2 paragraphs when >= 420 chars)
  const paragraphs = extractParagraphs(clean);
  if (options.requireParagraphs !== false && clean.length >= 420 && paragraphs.length < 2) {
    issues.push('Post must be formatted into at least 2 readable paragraphs separated by blank lines');
  }

  return {
    valid: issues.length === 0,
    paragraphCount: paragraphs.length,
    issues
  };
}

/**
 * 6. Editorial Style, Depth, Anti-Rhetorical-Question, and Anti-Sensationalism Validator
 */
export function validateEditorialStyleAndDepth(postText = '', researchPacket = {}, options = {}) {
  const clean = String(postText || '').trim();
  const issues = [];
  const lower = clean.toLowerCase();

  // Check sensationalism patterns
  for (const pat of SENSATIONALISM_PATTERNS) {
    if (pat.test(clean)) {
      issues.push('Contains sensationalist language or excessive emphasis');
      break;
    }
  }

  // Check unnecessary rhetorical questions
  const questionMarks = (clean.match(/\?/g) || []).length;
  const endsWithQuestion = /\?\s*$/.test(clean);
  if (endsWithQuestion || questionMarks >= 2) {
    issues.push('Contains unnecessary rhetorical question(s); close with grounded analytical insight instead');
  } else if (questionMarks === 1 && /\b(can\s+india|will\s+india|will\s+this|is\s+this|what\s+does\s+this\s+mean|who\s+really|what\s+happens\s+next|is\s+it\s+time)\b/i.test(clean)) {
    issues.push('Contains a formulaic rhetorical question; replace with clear evidence-based analysis');
  }

  // Check false verification claims when < 3 credible sources were actually examined
  const credibleCount = Number(researchPacket?.credibleSourceCount ?? 0);
  if (credibleCount < 3 && /\b(verified\s+across\s+(?:multiple|three|several)\s+sources|independently\s+verified\s+by\s+multiple|confirmed\s+by\s+multiple\s+independent\s+sources)\b/i.test(lower)) {
    issues.push(`Claims multi-source verification when only ${credibleCount} credible source(s) were examined`);
  }

  // Depth check: ensure causal/explanatory depth AND real-world consequences (not superficial news summary)
  const hasCausalOrMechanism = /\b(because|driven by|due to|under|through|allows|requires|stemming from|caused by|results? in|leads? to|means|depends on|limits|enables|shifts?|reduces?|increases?|pressure|bottleneck|capacity|framework|reform|rule|policy|mechanism|incentive|structural)\b/i.test(clean);
  const hasConsequenceOrImpact = /\b(impact|effect|consequence|households?|citizens?|commuters?|farmers?|students?|workers?|patients?|taxpayers?|businesses?|states?|districts?|cities|courts?|banks?|consumers?|voters?|costs?|access|services?|budgets?|outcomes?|delivery|trust|growth|employment|prices?|exports?|supply|astronauts?|suppliers?|missions?|safety|standards?|industry|sector|manufacturers?|startups?|companies|firms?|jobs?|families|public|communities|passengers?|security|capability|readiness|economy|trade|investment|revenue|savings?|risks?|reliability|scale|adoption|healthcare|education|environment|climate|water|energy|power|flights?)\b/i.test(clean);

  if (!hasCausalOrMechanism) {
    issues.push('Lacks explanation of underlying causes or institutional mechanism');
  }
  if (!hasConsequenceOrImpact) {
    issues.push('Lacks real-world consequences or practical impact');
  }

  // Check AI-generated cliché patterns across full post
  for (const filler of GENERIC_FILLER_PHRASES) {
    if (lower.includes(filler)) {
      issues.push(`Contains generic or AI-style cliché phrase: "${filler}"`);
      break;
    }
  }

  return {
    valid: issues.length === 0,
    hasCausalOrMechanism,
    hasConsequenceOrImpact,
    issues
  };
}

/**
 * 7. 100-Point Editorial Quality Review Rubric (strict 500-850 chars, plain text, depth & accuracy)
 *
 * Weights:
 * - Topic alignment: 20
 * - Originality: 20
 * - Factual grounding: 20
 * - Natural flow & plain-text craft: 15
 * - Opening quality: 10
 * - Explanatory value (causes + consequences): 10
 * - Conclusion quality: 5
 */
export function scoreEditorialQuality(structuredDraft = {}, researchPacket = {}, historyRecords = [], options = {}) {
  const threshold = options.qualityThreshold ?? 85;
  const postText = String(structuredDraft.post || structuredDraft.text || '').trim();
  const lockedTopic = String(options.lockedTopic || researchPacket.selectedTopic || structuredDraft.topic || '').trim();

  const topicCheck = validateTopicLock(postText, lockedTopic, researchPacket);
  const statCheck = validateStatisticsUsage(postText, researchPacket);
  const sourceCheck = validateSourceReferences(structuredDraft, researchPacket);
  const formatCheck = validatePlainTextFormatting(postText);
  const styleDepthCheck = validateEditorialStyleAndDepth(postText, researchPacket, options);
  const noveltyCheck = validateNoveltyAndDuplicates(
    postText,
    {
      topic: lockedTopic,
      eventId: options.eventId,
      writingPattern: structuredDraft.writingPattern,
      statisticsUsed: structuredDraft.statisticsUsed,
      semanticEmbedding: options.semanticEmbedding
    },
    historyRecords,
    options
  );

  const { openingHook, conclusion, paragraphs } = extractOpeningAndConclusion(postText);
  const hardFailures = [];

  if (!topicCheck.valid) hardFailures.push(...topicCheck.issues);
  if (!statCheck.valid) hardFailures.push(...statCheck.issues);
  if (!sourceCheck.valid) hardFailures.push(...sourceCheck.issues);
  if (!formatCheck.valid) hardFailures.push(...formatCheck.issues);
  if (!styleDepthCheck.valid) hardFailures.push(...styleDepthCheck.issues);
  if (!noveltyCheck.valid) hardFailures.push(...noveltyCheck.issues);

  // Strict editorial length standard: 500 to 850 characters
  const minChars = options.minChars ?? EDITORIAL_LENGTH_BOUNDS.minChars;
  const maxChars = options.maxChars ?? EDITORIAL_LENGTH_BOUNDS.maxChars;
  if (postText.length < minChars) {
    hardFailures.push(`Post is too short (${postText.length} chars; must be ${minChars}-${maxChars} characters for substantive analysis)`);
  }
  if (postText.length > maxChars) {
    hardFailures.push(`Post is too long (${postText.length} chars; must be ${minChars}-${maxChars} characters)`);
  }

  // Ensure writing pattern name is never leaked as a header/label in the output
  if (structuredDraft.writingPattern) {
    const leakedLabelRe = new RegExp(`^\\s*(?:pattern\\s*:|${structuredDraft.writingPattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*:)`, 'im');
    if (leakedLabelRe.test(postText)) {
      hardFailures.push('Internal writing pattern label leaked into post text');
    }
  }

  // 1. Topic alignment (20)
  const topicAlignmentScore = topicCheck.score;

  // 2. Originality (20)
  let originalityScore = 20;
  if (!noveltyCheck.valid) {
    originalityScore = Math.max(0, 20 - noveltyCheck.issues.length * 8);
  }

  // 3. Factual grounding (20)
  let factualGroundingScore = 20;
  if (!statCheck.valid) factualGroundingScore -= 12;
  if (!sourceCheck.valid) factualGroundingScore -= 10;
  if (researchPacket.entities?.length > 0 && (topicCheck.matchedEntities?.length || 0) === 0 && topicCheck.matchedTokens.length < 3) {
    factualGroundingScore -= 4;
  }
  factualGroundingScore = Math.max(0, factualGroundingScore);

  // 4. Natural flow & plain-text craft (15)
  let naturalFlowScore = 15;
  const sentences = postText.split(/(?<=[.!?])\s+/).filter(Boolean);
  if (sentences.length < 3) naturalFlowScore -= 5;
  if (paragraphs.length < 2) naturalFlowScore -= 4;
  if (!formatCheck.valid) naturalFlowScore -= Math.min(8, formatCheck.issues.length * 4);
  naturalFlowScore = Math.max(0, naturalFlowScore);

  // 5. Opening quality (10)
  let openingQualityScore = 10;
  const openLower = openingHook.toLowerCase();
  if (BANNED_OPENING_PHRASES.some(p => openLower.includes(p))) {
    openingQualityScore = 2;
  } else if (openingHook.length < 30 || openingHook.length > 260) {
    openingQualityScore -= 3;
  }

  // 6. Explanatory value (10)
  let explanatoryValueScore = 10;
  if (!styleDepthCheck.hasCausalOrMechanism) explanatoryValueScore -= 5;
  if (!styleDepthCheck.hasConsequenceOrImpact) explanatoryValueScore -= 4;
  if (postText.length < minChars) explanatoryValueScore -= 3;
  explanatoryValueScore = Math.max(0, explanatoryValueScore);

  // 7. Conclusion quality (5)
  let conclusionQualityScore = 5;
  const concLower = conclusion.toLowerCase();
  if (BANNED_CONCLUSION_PHRASES.some(p => concLower.includes(p)) || /\?\s*$/.test(conclusion)) {
    conclusionQualityScore = 0;
  } else if (conclusion.length < 25) {
    conclusionQualityScore -= 2;
  }

  const totalScore =
    topicAlignmentScore +
    originalityScore +
    factualGroundingScore +
    naturalFlowScore +
    openingQualityScore +
    explanatoryValueScore +
    conclusionQualityScore;

  const passed = hardFailures.length === 0 && totalScore >= threshold;

  return {
    passed,
    totalScore,
    threshold,
    breakdown: {
      topicAlignment: topicAlignmentScore,
      originality: originalityScore,
      factualGrounding: factualGroundingScore,
      naturalFlow: naturalFlowScore,
      openingQuality: openingQualityScore,
      explanatoryValue: explanatoryValueScore,
      conclusionQuality: conclusionQualityScore
    },
    hardFailures,
    checks: {
      topicCheck,
      statCheck,
      sourceCheck,
      formatCheck,
      styleDepthCheck,
      noveltyCheck
    }
  };
}

/**
 * 8. Urdu & Roman Urdu Translation Accuracy, Depth, Formatting & Length Validator
 * Applies the exact same plain-text, 500-850 character, paragraph, and factual standards
 * consistently across English, Urdu, and Roman Urdu.
 */
export function validateTranslationAccuracy(englishText = '', translatedText = '', targetLang = 'ROMAN_URDU', options = {}) {
  const src = String(englishText || '').trim();
  const dst = String(translatedText || '').trim();
  const issues = [];

  if (!dst || dst.length < 40) {
    return { valid: false, issues: ['Translated text is empty or too short'] };
  }

  // 1. Plain-text formatting rules apply identically across Urdu and Roman Urdu
  const enforceEditorialRange = options.enforceEditorialRange ?? (src.length >= EDITORIAL_LENGTH_BOUNDS.minChars);
  const formatCheck = validatePlainTextFormatting(dst, { requireParagraphs: enforceEditorialRange });
  if (!formatCheck.valid) {
    issues.push(...formatCheck.issues);
  }

  // 2. Reject unnecessary rhetorical questions in editorial translations
  if (enforceEditorialRange && (/\?\s*$/.test(dst) || /\u061F\s*$/.test(dst))) {
    issues.push('Translation ends with an unnecessary rhetorical question instead of grounded analysis');
  }

  // 3. Script check
  const urduChars = (dst.match(/[\u0600-\u06FF]/g) || []).length;
  const latinChars = (dst.match(/[A-Za-z]/g) || []).length;
  const devanagariChars = (dst.match(/[\u0900-\u097F]/g) || []).length;

  if (targetLang === 'PLAIN_URDU') {
    if (urduChars < 30 || urduChars < latinChars) {
      issues.push('Plain Urdu translation must be written in natural Urdu script');
    }
    if (devanagariChars > 5) {
      issues.push('Plain Urdu translation contains Devanagari characters');
    }
  } else if (targetLang === 'ROMAN_URDU') {
    if (latinChars < 30 || urduChars > 10) {
      issues.push('Roman Urdu translation must use Latin script without Urdu/Arabic script');
    }
    if (devanagariChars > 5) {
      issues.push('Roman Urdu translation contains Devanagari characters');
    }
  }

  // 4. Normalize Urdu/Arabic-Indic digits (۰-۹ / ٠-٩) to ASCII digits for number comparison
  const normalizeDigits = (s) =>
    s
      .replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x06f0))
      .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660));

  const srcNormalized = normalizeDigits(src);
  const dstNormalized = normalizeDigits(dst);

  const srcNumbers = Array.from(new Set(srcNormalized.match(/\b\d+(?:[.,]\d+)?%?/g) || []));
  const dstNumbers = Array.from(new Set(dstNormalized.match(/\b\d+(?:[.,]\d+)?%?/g) || []));

  // Check that key numbers from English appear in translation
  for (const num of srcNumbers) {
    const bare = num.replace(/%$/, '');
    const present = dstNumbers.some(dn => dn === num || dn.replace(/%$/, '') === bare);
    if (!present) {
      issues.push(`Missing numerical figure "${num}" from English source`);
    }
  }

  // Check that translation did not invent ungrounded macro statistics not in English
  for (const num of dstNumbers) {
    if (num.includes('%')) {
      const bare = num.replace(/%$/, '');
      const inSrc = srcNumbers.some(sn => sn === num || sn.replace(/%$/, '') === bare);
      if (!inSrc) {
        issues.push(`Translation introduced percentage "${num}" not present in English source`);
      }
    }
  }

  // 5. Length check: enforce strict 500-850 char editorial standard when source is an editorial post
  if (enforceEditorialRange) {
    const minChars = options.minChars ?? EDITORIAL_LENGTH_BOUNDS.minChars;
    const maxChars = options.maxChars ?? EDITORIAL_LENGTH_BOUNDS.maxChars;
    if (dst.length < minChars) {
      issues.push(`Translation is too short (${dst.length} chars; must be ${minChars}-${maxChars} characters without losing depth)`);
    }
    if (dst.length > maxChars) {
      issues.push(`Translation is too long (${dst.length} chars; must stay within ${minChars}-${maxChars} characters)`);
    }
  } else {
    const ratio = dst.length / Math.max(1, src.length);
    if (ratio < 0.45) {
      issues.push(`Translation is disproportionately short (${Math.round(ratio * 100)}% of English length)`);
    }
    if (ratio > 2.2) {
      issues.push(`Translation is disproportionately long (${Math.round(ratio * 100)}% of English length)`);
    }
  }

  return {
    valid: issues.length === 0,
    issues
  };
}
