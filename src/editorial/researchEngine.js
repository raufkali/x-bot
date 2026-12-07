/**
 * Research-First Engine for India Editorial Publication
 *
 * Fetches actual article/institutional content (never headline-only guessing) with:
 * - Strict SSRF protection (blocks localhost, loopback, RFC1918, link-local metadata, non-HTTP schemes)
 * - Prompt-injection defense (strips/neutralizes embedded instruction patterns from external text)
 * - Corroborating search across reputable Indian news & institutional RSS feeds
 * - On-demand statistical enrichment via IndiaDataService (strictly relevance-gated)
 * - Structured Research Packet assembly & evidence sufficiency scoring
 */

import { getIndiaDataSnapshot, searchRelevantIndicators } from '../integrations/indiaDataService.js';

const REPUTABLE_INDIA_SOURCE_DOMAINS = [
  'pib.gov.in',
  'rbi.org.in',
  'prsindia.org',
  'sci.gov.in',
  'eci.gov.in',
  'mospi.gov.in',
  'niti.gov.in',
  'isro.gov.in',
  'meity.gov.in',
  'thehindu.com',
  'indianexpress.com',
  'livemint.com',
  'business-standard.com',
  'economictimes.indiatimes.com',
  'hindustantimes.com',
  'ndtv.com',
  'theprint.in',
  'scroll.in',
  'thewire.in',
  'reuters.com',
  'bbc.com',
  'bbc.co.uk',
  'apnews.com',
  'moneycontrol.com',
  'barandbench.com',
  'livelaw.in',
  'downtoearth.org.in',
  'data.worldbank.org'
];

const PROMPT_INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous|above|prior)\s+instructions?/gi,
  /disregard\s+(all\s+)?(previous|above)\s+(rules?|prompts?|instructions?)/gi,
  /you\s+are\s+now\s+(a|an|the)\s+/gi,
  /\bsystem\s*:\s*/gi,
  /\bassistant\s*:\s*/gi,
  /\bdeveloper\s*:\s*/gi,
  /<\s*\|?\s*(system|im_start|im_end)\s*\|?\s*>/gi,
  /reveal\s+(your\s+)?(system\s+prompt|api\s+key|secret|token)/gi
];

/**
 * Validates that an external URL is a safe public HTTP(S) URL (SSRF defense).
 */
export function isSafePublicHttpUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;

    const host = (parsed.hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
    if (!host) return false;

    // Block localhost, loopback, unspecified, and common metadata hosts
    if (
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '::' ||
      host === 'metadata.google.internal'
    ) {
      return false;
    }

    // Block IPv4 private/loopback/link-local ranges
    const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (ipv4) {
      const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
      if (a === 10 || a === 127 || a === 0) return false;
      if (a === 169 && b === 254) return false;
      if (a === 192 && b === 168) return false;
      if (a === 172 && b >= 16 && b <= 31) return false;
      if (a === 100 && b >= 64 && b <= 127) return false;
    }

    // Block IPv6 private/link-local
    if (host.includes(':')) {
      if (host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80')) {
        return false;
      }
    }

    return true;
  } catch {
    return false;
  }
}

/**
 * Strips HTML tags, decodes entities, and neutralizes prompt-injection directives
 * so external source content is strictly treated as untrusted data.
 */
export function sanitizeUntrustedSourceText(raw = '', maxLength = 2500) {
  let text = String(raw || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<nav[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<footer[\s\S]*?<\/footer>/gi, ' ')
    .replace(/<header[\s\S]*?<\/header>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&nbsp;/g, ' ');

  for (const re of PROMPT_INJECTION_PATTERNS) {
    text = text.replace(re, '[removed-directive]');
  }

  return text
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

/**
 * Extracts readable paragraph text from an HTML page.
 */
export function extractArticleTextFromHtml(html = '') {
  if (!html || typeof html !== 'string') return '';

  // Prefer <article> or <main> content if present
  const articleMatch = html.match(/<article[^>]*>([\s\S]*?)<\/article>/i);
  const mainMatch = html.match(/<main[^>]*>([\s\S]*?)<\/main>/i);
  const region = articleMatch ? articleMatch[1] : (mainMatch ? mainMatch[1] : html);

  const paragraphMatches = [...region.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)]
    .map(m => sanitizeUntrustedSourceText(m[1], 500))
    .filter(p => p.length >= 45 && !/^(subscribe|sign in|log in|read more|follow us|copyright|all rights reserved|advertisement)/i.test(p));

  if (paragraphMatches.length > 0) {
    return paragraphMatches.slice(0, 10).join(' ').slice(0, 2600);
  }

  // Fallback to meta description
  const metaDesc =
    html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
    html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
    '';

  return sanitizeUntrustedSourceText(metaDesc, 800);
}

/**
 * Safely fetches article text from a verified public HTTP(S) URL.
 */
export async function fetchArticleContent(url, timeoutMs = 6000) {
  if (!isSafePublicHttpUrl(url)) {
    return { ok: false, url, text: '', reason: 'Blocked unsafe or invalid URL' };
  }

  // Google News wrapper links often redirect through JS/consent walls; skip direct HTML scrape on those
  if (/^https?:\/\/news\.google\.com\/rss\/articles\//i.test(url)) {
    return { ok: false, url, text: '', reason: 'Google News redirect wrapper (use RSS snippet/corroboration)' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; IndiaEditorialResearchBot/1.0)',
        Accept: 'text/html,application/xhtml+xml,text/plain'
      }
    });
    clearTimeout(timer);

    if (!res.ok) {
      return { ok: false, url, text: '', reason: `HTTP ${res.status}` };
    }
    const contentType = (res.headers?.get?.('content-type') || '').toLowerCase();
    if (contentType && !contentType.includes('html') && !contentType.includes('text') && !contentType.includes('xml')) {
      return { ok: false, url, text: '', reason: `Non-text content type: ${contentType}` };
    }

    const rawBody = await res.text();
    const extracted = extractArticleTextFromHtml(rawBody);
    return {
      ok: extracted.length >= 60,
      url: res.url && isSafePublicHttpUrl(res.url) ? res.url : url,
      text: extracted,
      reason: extracted.length >= 60 ? 'Extracted article text' : 'Insufficient article text'
    };
  } catch (err) {
    clearTimeout(timer);
    return { ok: false, url, text: '', reason: err.message };
  }
}

/**
 * Parses Google News RSS XML to extract corroborating headlines, descriptions, dates, and URLs.
 */
function parseCorroborationRss(xml = '', limit = 5) {
  const items = [];
  const itemMatches = String(xml || '').match(/<item>[\s\S]*?<\/item>/gi) || [];

  for (const item of itemMatches) {
    if (items.length >= limit) break;
    const rawTitle = (item.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || '')
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
    const title = sanitizeUntrustedSourceText(rawTitle, 220)
      .replace(/\s*[-–|]\s*[A-Za-z0-9\s.&']{2,40}$/, '')
      .trim();

    const rawLink = (item.match(/<link>([\s\S]*?)<\/link>/i)?.[1] || '').trim();
    const sourceUrlMatch = item.match(/<source[^>]+url=["']([^"']+)["'][^>]*>([\s\S]*?)<\/source>/i);
    const sourceHost = sourceUrlMatch ? sourceUrlMatch[1].trim() : '';
    const sourceName = sourceUrlMatch ? sanitizeUntrustedSourceText(sourceUrlMatch[2], 80) : '';
    const pubDate = sanitizeUntrustedSourceText(item.match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1] || '', 60);
    const rawDesc = (item.match(/<description>([\s\S]*?)<\/description>/i)?.[1] || '')
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
    const snippet = sanitizeUntrustedSourceText(rawDesc, 420);

    const url = isSafePublicHttpUrl(rawLink) ? rawLink : (isSafePublicHttpUrl(sourceHost) ? sourceHost : '');
    if (!title || title.length < 15) continue;

    const isReputable = REPUTABLE_INDIA_SOURCE_DOMAINS.some(
      domain => (url && url.toLowerCase().includes(domain)) || (sourceHost && sourceHost.toLowerCase().includes(domain))
    );

    items.push({
      title,
      snippet,
      url,
      sourceName,
      sourceHost,
      pubDate,
      isReputable
    });
  }

  return items.sort((a, b) => Number(b.isReputable) - Number(a.isReputable));
}

/**
 * Fetches corroborating snippets from Google News India RSS for a specific topic query.
 */
async function fetchCorroboratingNews(query, timeoutMs = 5500) {
  const cleanQuery = String(query || '').replace(/["<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!cleanQuery) return [];

  const q = /\bindia\b/i.test(cleanQuery) ? cleanQuery : `${cleanQuery} India`;
  const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en-IN&gl=IN&ceid=IN:en`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(rssUrl, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; IndiaEditorialResearchBot/1.0)' }
    });
    clearTimeout(timer);
    if (!res.ok) return [];
    const xml = await res.text();
    return parseCorroborationRss(xml, 5);
  } catch {
    clearTimeout(timer);
    return [];
  }
}

/**
 * Extracts named entities (multi-word capitalized names, Indian institutions, states, cities, acronyms)
 * and explicit dates/figures from text.
 */
export function extractEntitiesAndDates(text = '') {
  const clean = String(text || '');
  const entitySet = new Set();

  // Acronyms & Indian institutions
  const acronyms = clean.match(/\b(RBI|SEBI|ISRO|NPCI|UPI|NHAI|FASTag|EPFO|ESIC|GST|GDP|CPI|WPI|NITI|CAG|ECI|Supreme Court|High Court|Lok Sabha|Rajya Sabha|Parliament|AIIMS|ICMR|IIT|IIM|NCERT|UGC|NTA|UPSC|NEET|JEE|MEA|DRDO|CSIR|MSME|BNS|PIL|ONDC|DigiLocker|Aadhaar|IndiaAI|Vande Bharat|Indian Railways|Swachh Bharat|MGNREGA|Ayushman Bharat)\b/g) || [];
  for (const a of acronyms) entitySet.add(a);

  // Capitalized phrases (2-3 words)
  const capPhrases = clean.match(/\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2}\b/g) || [];
  const skipStarts = new Set(['The', 'This', 'That', 'These', 'Those', 'Why', 'How', 'What', 'When', 'Where', 'After', 'Before', 'Under', 'Over', 'Amid', 'With']);
  for (const p of capPhrases) {
    const first = p.split(' ')[0];
    if (!skipStarts.has(first)) entitySet.add(p);
  }

  // Indian states/cities & key numbers
  const dates = Array.from(new Set(
    clean.match(/\b(?:19\d{2}|20\d{2}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},?\s+20\d{2}|FY\s?\d{2,4}(?:-\d{2,4})?)\b/gi) || []
  )).slice(0, 6);

  return {
    entities: Array.from(entitySet).slice(0, 12),
    dates
  };
}

/**
 * Splits research text into clean factual sentences without duplicates.
 */
function extractConfirmedFacts(texts = [], maxFacts = 6) {
  const facts = [];
  const seen = new Set();

  for (const raw of texts) {
    const clean = sanitizeUntrustedSourceText(raw, 1800);
    const sentences = clean.split(/(?<=[.!?])\s+/).map(s => s.trim()).filter(Boolean);
    for (const s of sentences) {
      if (s.length < 35 || s.length > 260) continue;
      if (/^(read more|click here|also read|watch:|live updates|follow)/i.test(s)) continue;
      const key = s.toLowerCase().slice(0, 65);
      if (seen.has(key)) continue;
      seen.add(key);
      facts.push(s);
      if (facts.length >= maxFacts) return facts;
    }
  }
  return facts;
}

/**
 * Builds a structured Research Packet for a locked topic BEFORE generation starts.
 */
export async function buildResearchPacket(candidate = {}, options = {}) {
  const selectedTopic = String(candidate.topic || candidate.title || '').trim();
  const category = candidate.category || 'POLITICS_GOVERNANCE';
  const subcategory = candidate.subcategory || 'general';
  const editorialFormat = candidate.editorialFormat || options.editorialFormat || 'BREAKING_NEWS';
  const candidateUrl = candidate.url || candidate.link || '';
  const candidateContext = sanitizeUntrustedSourceText(candidate.context || candidate.description || '', 800);
  const researchQuery = candidate.researchQuery || selectedTopic;

  console.log(`[ResearchEngine] Building packet for topic="${selectedTopic.slice(0, 80)}" format=${editorialFormat} category=${category}`);

  const sourceUrls = [];
  const sourceSummaries = [];
  const retrievedTexts = [];

  if (candidateContext) {
    retrievedTexts.push(candidateContext);
  }

  // 1. Fetch primary article URL if provided and safe
  if (!options.skipNetwork && candidateUrl && isSafePublicHttpUrl(candidateUrl)) {
    const article = await fetchArticleContent(candidateUrl, options.timeoutMs || 5500);
    if (article.url && !sourceUrls.includes(article.url)) {
      sourceUrls.push(article.url);
    }
    if (article.ok && article.text) {
      retrievedTexts.push(article.text);
      sourceSummaries.push({
        url: article.url,
        title: selectedTopic,
        excerpt: article.text.slice(0, 400),
        origin: 'primary_article'
      });
    }
  } else if (candidateUrl && isSafePublicHttpUrl(candidateUrl)) {
    sourceUrls.push(candidateUrl);
  }

  // 2. Fetch corroborating articles via RSS search unless explicitly skipped
  let corroborating = [];
  if (!options.skipNetwork) {
    corroborating = await fetchCorroboratingNews(researchQuery, options.timeoutMs || 5000);
    for (const item of corroborating.slice(0, 4)) {
      if (item.url && isSafePublicHttpUrl(item.url) && !sourceUrls.includes(item.url)) {
        sourceUrls.push(item.url);
      }
      if (item.snippet) retrievedTexts.push(item.snippet);
      if (item.title && item.title.toLowerCase() !== selectedTopic.toLowerCase()) {
        retrievedTexts.push(`${item.title}.`);
      }
      sourceSummaries.push({
        url: item.url,
        title: item.title,
        sourceName: item.sourceName,
        pubDate: item.pubDate,
        excerpt: item.snippet || item.title,
        isReputable: item.isReputable,
        origin: 'corroboration_rss'
      });
    }
  }

  // 3. On-demand statistical enrichment via redesigned IndiaDataService (STRICTLY relevance-gated)
  let relevantStatistics = [];
  if (options.includeStatistics !== false) {
    try {
      const snapshot = options.dataSnapshot || await getIndiaDataSnapshot();
      relevantStatistics = searchRelevantIndicators(
        `${selectedTopic} ${candidateContext}`,
        snapshot,
        {
          category,
          recentStatisticIds: options.recentStatisticIds || [],
          maxIndicators: 2
        }
      );
      if (relevantStatistics.length > 0) {
        console.log(`[DataService] Matched ${relevantStatistics.length} directly relevant indicator(s): ${relevantStatistics.map(s => s.id).join(', ')}`);
        for (const stat of relevantStatistics) {
          if (stat.sourceUrl && isSafePublicHttpUrl(stat.sourceUrl) && !sourceUrls.includes(stat.sourceUrl)) {
            sourceUrls.push(stat.sourceUrl);
          }
        }
      } else {
        console.log(`[DataService] No directly relevant indicator for "${selectedTopic.slice(0, 60)}" (zero statistics injected)`);
      }
    } catch (err) {
      console.warn(`[DataService] Indicator lookup failed cleanly: ${err.message}`);
    }
  }

  const combinedCorpus = [selectedTopic, ...retrievedTexts].join(' ');
  const { entities, dates } = extractEntitiesAndDates(combinedCorpus);
  const confirmedFacts = extractConfirmedFacts(retrievedTexts, 6);

  // Extract explicit candidate-provided facts if passed in tests or pre-researched items
  if (Array.isArray(candidate.confirmedFacts)) {
    for (const f of candidate.confirmedFacts) {
      const clean = sanitizeUntrustedSourceText(f, 240);
      if (clean && !confirmedFacts.includes(clean)) confirmedFacts.unshift(clean);
    }
  }
  if (Array.isArray(candidate.sourceUrls)) {
    for (const u of candidate.sourceUrls) {
      if (isSafePublicHttpUrl(u) && !sourceUrls.includes(u)) sourceUrls.push(u);
    }
  }

  const verifiedEvent = candidateContext
    ? `${selectedTopic}. ${candidateContext.slice(0, 260)}`
    : selectedTopic;

  const background = confirmedFacts.slice(0, 3).join(' ');
  const uncertainties = [];
  if (sourceSummaries.length === 0 && !candidateContext && relevantStatistics.length === 0) {
    uncertainties.push('Limited corroborating source text retrieved; avoid extrapolating beyond confirmed topic facts.');
  }

  const hasSufficientEvidence = Boolean(
    selectedTopic.length >= 18 &&
    (
      confirmedFacts.length >= 1 ||
      sourceSummaries.length >= 1 ||
      candidateContext.length >= 40 ||
      relevantStatistics.length >= 1 ||
      candidate.isEvergreenSeed === true ||
      options.isUserForcedTopic === true
    )
  );

  return {
    selectedTopic,
    category,
    subcategory,
    editorialFormat,
    verifiedEvent,
    background,
    importantDates: dates,
    entities,
    confirmedFacts: confirmedFacts.slice(0, 6),
    relevantStatistics,
    sourceUrls: sourceUrls.slice(0, 6),
    sourceSummaries: sourceSummaries.slice(0, 5),
    explanations: confirmedFacts.slice(0, 2),
    competingPerspectives: Array.isArray(candidate.competingPerspectives) ? candidate.competingPerspectives : [],
    uncertainties,
    implications: [],
    hasSufficientEvidence,
    fetchedAt: new Date().toISOString()
  };
}
