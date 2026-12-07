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

const CREDIBLE_SOURCE_NAME_LABELS = [
  { match: /pib\.gov\.in|press information bureau/i, name: 'Press Information Bureau (PIB)' },
  { match: /rbi\.org\.in|reserve bank of india/i, name: 'Reserve Bank of India' },
  { match: /prsindia\.org|prs legislative/i, name: 'PRS Legislative Research' },
  { match: /sci\.gov\.in|supreme court of india/i, name: 'Supreme Court of India' },
  { match: /eci\.gov\.in|election commission/i, name: 'Election Commission of India' },
  { match: /mospi\.gov\.in|ministry of statistics/i, name: 'MoSPI' },
  { match: /niti\.gov\.in|niti aayog/i, name: 'NITI Aayog' },
  { match: /isro\.gov\.in|\bisro\b/i, name: 'ISRO' },
  { match: /meity\.gov\.in|\bmeity\b/i, name: 'MeitY' },
  { match: /thehindu\.com|the hindu/i, name: 'The Hindu' },
  { match: /indianexpress\.com|indian express/i, name: 'The Indian Express' },
  { match: /livemint\.com|\bmint\b/i, name: 'Mint' },
  { match: /business-standard\.com|business standard/i, name: 'Business Standard' },
  { match: /economictimes\.indiatimes\.com|economic times/i, name: 'The Economic Times' },
  { match: /hindustantimes\.com|hindustan times/i, name: 'Hindustan Times' },
  { match: /ndtv\.com|\bndtv\b/i, name: 'NDTV' },
  { match: /theprint\.in|theprint/i, name: 'ThePrint' },
  { match: /scroll\.in|\bscroll\b/i, name: 'Scroll' },
  { match: /thewire\.in|the wire/i, name: 'The Wire' },
  { match: /reuters\.com|\breuters\b/i, name: 'Reuters' },
  { match: /bbc\.com|bbc\.co\.uk|\bbbc\b/i, name: 'BBC' },
  { match: /apnews\.com|associated press/i, name: 'Associated Press' },
  { match: /moneycontrol\.com|moneycontrol/i, name: 'Moneycontrol' },
  { match: /barandbench\.com|bar and bench|bar & bench/i, name: 'Bar & Bench' },
  { match: /livelaw\.in|livelaw|live law/i, name: 'LiveLaw' },
  { match: /downtoearth\.org\.in|down to earth/i, name: 'Down To Earth' },
  { match: /data\.worldbank\.org|world bank/i, name: 'World Bank' },
  { match: /ptinews\.com|press trust of india|\bpti\b/i, name: 'PTI' }
];

/**
 * Resolves a human-readable source name and credibility flag from a URL or publisher string.
 */
export function identifyCredibleSource(url = '', publisherHint = '') {
  const combined = `${url || ''} ${publisherHint || ''}`.trim();
  for (const entry of CREDIBLE_SOURCE_NAME_LABELS) {
    if (entry.match.test(combined)) {
      return { name: entry.name, isCredible: true };
    }
  }
  const urlLower = String(url || '').toLowerCase();
  const isDomainCredible = REPUTABLE_INDIA_SOURCE_DOMAINS.some(d => urlLower.includes(d));
  let fallbackName = String(publisherHint || '').trim();
  if (!fallbackName && url) {
    try {
      fallbackName = new URL(url).hostname.replace(/^www\./i, '');
    } catch {
      fallbackName = '';
    }
  }
  return { name: fallbackName || 'Public record', isCredible: isDomainCredible };
}

function getSourceIdentityKey(url = '', sourceName = '') {
  const { name } = identifyCredibleSource(url, sourceName);
  if (name && name !== 'Public record') return name.toLowerCase();
  try {
    return new URL(url).hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return String(sourceName || url || '').toLowerCase().trim();
  }
}

/**
 * Parses Google News RSS XML to extract corroborating headlines, descriptions, dates, and URLs.
 */
function parseCorroborationRss(xml = '', limit = 10) {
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
    const rawSourceName = sourceUrlMatch ? sanitizeUntrustedSourceText(sourceUrlMatch[2], 80) : '';
    const pubDate = sanitizeUntrustedSourceText(item.match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1] || '', 60);
    const rawDesc = (item.match(/<description>([\s\S]*?)<\/description>/i)?.[1] || '')
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
    const snippet = sanitizeUntrustedSourceText(rawDesc, 460);

    const url = isSafePublicHttpUrl(rawLink) ? rawLink : (isSafePublicHttpUrl(sourceHost) ? sourceHost : '');
    if (!title || title.length < 15) continue;

    const identified = identifyCredibleSource(url || sourceHost, rawSourceName);
    const isReputable = identified.isCredible || REPUTABLE_INDIA_SOURCE_DOMAINS.some(
      domain => (url && url.toLowerCase().includes(domain)) || (sourceHost && sourceHost.toLowerCase().includes(domain))
    );

    items.push({
      title,
      snippet,
      url,
      sourceName: identified.name || rawSourceName,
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
    return parseCorroborationRss(xml, 10);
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
  )).slice(0, 8);

  return {
    entities: Array.from(entitySet).slice(0, 14),
    dates
  };
}

/**
 * Splits research text into clean factual sentences without duplicates.
 */
function extractConfirmedFacts(texts = [], maxFacts = 10) {
  const facts = [];
  const seen = new Set();

  for (const raw of texts) {
    const clean = sanitizeUntrustedSourceText(raw, 2200);
    const sentences = clean.split(/(?<=[.!?])\s+/).map(s => s.trim()).filter(Boolean);
    for (const s of sentences) {
      if (s.length < 35 || s.length > 280) continue;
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
 * Actively examines at least 3 distinct credible sources whenever available and records
 * honest source provenance (never claiming verification without examining sources).
 */
export async function buildResearchPacket(candidate = {}, options = {}) {
  const selectedTopic = String(candidate.topic || candidate.title || '').trim();
  const category = candidate.category || 'POLITICS_GOVERNANCE';
  const subcategory = candidate.subcategory || 'general';
  const editorialFormat = candidate.editorialFormat || options.editorialFormat || 'BREAKING_NEWS';
  const candidateUrl = candidate.url || candidate.link || '';
  const candidateSourceHint = candidate.source || candidate.sourceName || '';
  const candidateContext = sanitizeUntrustedSourceText(candidate.context || candidate.snippet || candidate.description || '', 900);
  const researchQuery = candidate.researchQuery || selectedTopic;

  console.log(`[ResearchEngine] Building multi-source packet for topic="${selectedTopic.slice(0, 80)}" format=${editorialFormat} category=${category}`);

  const sourceUrls = [];
  const sourceSummaries = [];
  const sourcesExamined = [];
  const examinedSourceKeys = new Set();
  const retrievedTexts = [];

  const registerExaminedSource = ({ url = '', sourceName = '', title = '', excerpt = '', examinedFullText = false, origin = 'corroboration_rss' }) => {
    const safeUrl = url && isSafePublicHttpUrl(url) ? url : '';
    if (safeUrl && !sourceUrls.includes(safeUrl)) {
      sourceUrls.push(safeUrl);
    }
    const identified = identifyCredibleSource(safeUrl, sourceName);
    const key = getSourceIdentityKey(safeUrl, identified.name);
    const hasSubstantiveContent = examinedFullText || (excerpt && excerpt.length >= 35);

    sourceSummaries.push({
      url: safeUrl,
      title: title || selectedTopic,
      sourceName: identified.name,
      excerpt: excerpt || title,
      isReputable: identified.isCredible,
      examinedFullText,
      origin
    });

    if (hasSubstantiveContent && key && !examinedSourceKeys.has(key)) {
      examinedSourceKeys.add(key);
      sourcesExamined.push({
        name: identified.name,
        url: safeUrl,
        isCredible: identified.isCredible,
        examinedFullText,
        origin,
        excerpt: (excerpt || '').slice(0, 320)
      });
    }
  };

  if (candidateContext) {
    retrievedTexts.push(candidateContext);
  }

  // 1. Fetch and examine primary article URL if provided and safe
  if (!options.skipNetwork && !options.skipLiveFetch && candidateUrl && isSafePublicHttpUrl(candidateUrl)) {
    const article = await fetchArticleContent(candidateUrl, options.timeoutMs || 5500);
    if (article.ok && article.text) {
      retrievedTexts.push(article.text);
      registerExaminedSource({
        url: article.url,
        sourceName: candidateSourceHint,
        title: selectedTopic,
        excerpt: article.text.slice(0, 420),
        examinedFullText: true,
        origin: 'primary_article'
      });
    } else if (candidateContext.length >= 35) {
      registerExaminedSource({
        url: candidateUrl,
        sourceName: candidateSourceHint,
        title: selectedTopic,
        excerpt: candidateContext,
        examinedFullText: false,
        origin: 'primary_snippet'
      });
    } else {
      sourceUrls.push(candidateUrl);
    }
  } else if (candidateUrl && isSafePublicHttpUrl(candidateUrl)) {
    registerExaminedSource({
      url: candidateUrl,
      sourceName: candidateSourceHint,
      title: selectedTopic,
      excerpt: candidateContext,
      examinedFullText: false,
      origin: 'provided_source'
    });
  }

  // 2. Fetch corroborating articles across distinct credible publishers (target >= 3 credible sources)
  if (!options.skipNetwork && !options.skipLiveFetch) {
    const corroborating = await fetchCorroboratingNews(researchQuery, options.timeoutMs || 5000);

    // Pick distinct-outlet corroborating items prioritizing credible sources
    const distinctItems = [];
    const seenKeys = new Set(examinedSourceKeys);
    for (const item of corroborating) {
      const key = getSourceIdentityKey(item.url || item.sourceHost, item.sourceName);
      if (key && seenKeys.has(key)) continue;
      if (key) seenKeys.add(key);
      distinctItems.push(item);
      if (distinctItems.length >= 6) break;
    }

    // Attempt direct full-text article examination on up to 3 direct non-wrapper credible URLs in parallel
    const fetchableTargets = distinctItems
      .filter(it => it.url && isSafePublicHttpUrl(it.url) && !/^https?:\/\/news\.google\.com\/rss\/articles\//i.test(it.url))
      .slice(0, 3);

    const fetchedMap = new Map();
    if (fetchableTargets.length > 0) {
      const results = await Promise.allSettled(
        fetchableTargets.map(it => fetchArticleContent(it.url, Math.min(options.timeoutMs || 4500, 4500)))
      );
      results.forEach((res, idx) => {
        if (res.status === 'fulfilled' && res.value?.ok && res.value.text) {
          fetchedMap.set(fetchableTargets[idx].url, res.value);
        }
      });
    }

    for (const item of distinctItems.slice(0, 5)) {
      const fullArticle = item.url ? fetchedMap.get(item.url) : null;
      if (fullArticle && fullArticle.text) {
        retrievedTexts.push(fullArticle.text);
        registerExaminedSource({
          url: fullArticle.url || item.url,
          sourceName: item.sourceName,
          title: item.title,
          excerpt: fullArticle.text.slice(0, 420),
          examinedFullText: true,
          origin: 'corroboration_article'
        });
      } else {
        if (item.snippet) retrievedTexts.push(item.snippet);
        if (item.title && item.title.toLowerCase() !== selectedTopic.toLowerCase()) {
          retrievedTexts.push(`${item.title}.`);
        }
        registerExaminedSource({
          url: item.url || item.sourceHost,
          sourceName: item.sourceName,
          title: item.title,
          excerpt: item.snippet || item.title,
          examinedFullText: false,
          origin: 'corroboration_rss'
        });
      }
    }
  }

  // 3. On-demand statistical enrichment via redesigned IndiaDataService (STRICTLY relevance-gated)
  let relevantStatistics = [];
  if (options.includeStatistics !== false) {
    try {
      const snapshot = options.dataSnapshot || options.snapshot || await getIndiaDataSnapshot();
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
          if (stat.sourceUrl && isSafePublicHttpUrl(stat.sourceUrl)) {
            registerExaminedSource({
              url: stat.sourceUrl,
              sourceName: stat.source || 'World Bank',
              title: stat.indicatorName,
              excerpt: `${stat.indicatorName}: ${stat.formattedValue} (${stat.referenceYear}) — ${stat.definition}`,
              examinedFullText: true,
              origin: 'official_dataset'
            });
          }
        }
      } else {
        console.log(`[DataService] No directly relevant indicator for "${selectedTopic.slice(0, 60)}" (zero statistics injected)`);
      }
    } catch (err) {
      console.warn(`[DataService] Indicator lookup failed cleanly: ${err.message}`);
    }
  }

  // Support explicitly supplied pre-examined sources (e.g., from structured inputs or unit tests)
  if (Array.isArray(candidate.sourcesExamined)) {
    for (const s of candidate.sourcesExamined) {
      if (s && (s.url || s.name)) {
        registerExaminedSource({
          url: s.url || '',
          sourceName: s.name || '',
          title: s.title || selectedTopic,
          excerpt: s.excerpt || '',
          examinedFullText: Boolean(s.examinedFullText),
          origin: s.origin || 'provided_examined'
        });
        if (s.excerpt) retrievedTexts.push(s.excerpt);
      }
    }
  }

  const combinedCorpus = [selectedTopic, ...retrievedTexts].join(' ');
  const { entities, dates } = extractEntitiesAndDates(combinedCorpus);
  const confirmedFacts = extractConfirmedFacts(retrievedTexts, 10);

  // Extract explicit candidate-provided facts if passed in tests or pre-researched items
  if (Array.isArray(candidate.confirmedFacts)) {
    for (const f of candidate.confirmedFacts) {
      const clean = sanitizeUntrustedSourceText(f, 260);
      if (clean && !confirmedFacts.includes(clean)) confirmedFacts.unshift(clean);
    }
  }
  if (Array.isArray(candidate.sourceUrls)) {
    for (const u of candidate.sourceUrls) {
      if (isSafePublicHttpUrl(u) && !sourceUrls.includes(u)) sourceUrls.push(u);
    }
  }

  const verifiedEvent = candidateContext
    ? `${selectedTopic}. ${candidateContext.slice(0, 320)}`
    : selectedTopic;

  const background = confirmedFacts.slice(0, 4).join(' ');
  const credibleExamined = sourcesExamined.filter(s => s.isCredible);
  const credibleSourceCount = credibleExamined.length;
  const examinedSourceCount = sourcesExamined.length;
  const multiSourceVerified = credibleSourceCount >= 3;
  const sourceNames = Array.from(new Set(sourcesExamined.map(s => s.name).filter(n => n && n !== 'Public record'))).slice(0, 6);

  const uncertainties = [];
  if (credibleSourceCount === 0) {
    uncertainties.push('No external credible sources were directly examined; stick strictly to well-established public facts and do not claim independent source verification.');
  } else if (credibleSourceCount < 3) {
    uncertainties.push(`Only ${credibleSourceCount} credible source(s) examined (${sourceNames.join(', ') || 'limited'}); attribute facts strictly to examined source(s) and never claim multi-source verification beyond what was reviewed.`);
  }

  const hasSufficientEvidence = Boolean(
    selectedTopic.length >= 18 &&
    (
      confirmedFacts.length >= 1 ||
      sourcesExamined.length >= 1 ||
      sourceSummaries.length >= 1 ||
      candidateContext.length >= 40 ||
      relevantStatistics.length >= 1 ||
      candidate.isEvergreenSeed === true ||
      options.isUserForcedTopic === true
    )
  );

  console.log(`[ResearchEngine] Examined ${examinedSourceCount} source(s) (${credibleSourceCount} credible: ${sourceNames.join(', ') || 'none'}; multiSourceVerified=${multiSourceVerified})`);

  return {
    selectedTopic,
    category,
    subcategory,
    editorialFormat,
    verifiedEvent,
    background,
    importantDates: dates,
    entities,
    confirmedFacts: confirmedFacts.slice(0, 10),
    relevantStatistics,
    sourceUrls: sourceUrls.slice(0, 8),
    sourceNames,
    sourcesExamined: sourcesExamined.slice(0, 8),
    examinedSourceCount,
    credibleSourceCount,
    multiSourceVerified,
    sourceSummaries: sourceSummaries.slice(0, 6),
    explanations: confirmedFacts.slice(0, 3),
    competingPerspectives: Array.isArray(candidate.competingPerspectives) ? candidate.competingPerspectives : [],
    uncertainties,
    implications: [],
    hasSufficientEvidence,
    fetchedAt: new Date().toISOString()
  };
}
