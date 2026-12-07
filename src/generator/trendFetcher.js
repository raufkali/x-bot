/**
 * Daily Multi-Topic India Trend Fetcher — X_BOT Engine
 *
 * Keeps the core focus 100% on India realities, downsides & everyday effects
 * while ensuring EVERY day and EVERY consecutive post covers a completely
 * NEW India topic across diverse categories (never stuck on a single topic).
 *
 * Source priority:
 *   1. Google Trends Daily RSS (geo=IN — real daily trending searches in India today)
 *   2. Fresh Daily Multi-Beat India RSS (hl=en-IN&gl=IN when:2d/3d across Jobs, Debt/Prices, Health/Food, Cities/Water/Air, Tech/Gig/Scams, Farms/Energy, Education)
 *   3. Daily AI-synthesized India paradoxes & trends excluding recently covered topics
 *   4. Verified Live India Data Angles (World Bank IND, Open-Meteo Live Air Quality, USD/INR FX) — interleaved, never starving live daily trends
 *   5. Multi-category evergreen India fallbacks (rotated & deduplicated)
 */

import https from 'https';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../config.js';
import { historyStore, normalizeText } from '../db/historyStore.js';
import { botSettings, FOCUS_MODES } from '../db/botSettings.js';
import {
  getLiveIndiaFactsSnapshot,
  buildDataDrivenDownsideTopics
} from '../integrations/indiaDataService.js';
import {
  getLiveUsChinaFactsSnapshot,
  buildUsChinaDataTopics
} from '../integrations/usChinaDataService.js';
import {
  getLiveGlobalWarsSnapshot,
  buildGlobalWarsDataTopics
} from '../integrations/globalWarsDataService.js';
import {
  getLivePoliticalSnapshot,
  buildPoliticsTopicsFromVerifiedStories,
  classifyPoliticalBeat
} from '../integrations/indianPoliticsService.js';
import {
  MUSSAWER_SAFI_BEATS,
  MUSSAWER_SAFI_EVERGREEN_TOPICS,
  classifyMussawerBeat,
  getLiveMussawerBeatsSnapshot
} from '../utils/mussawerStyle.js';
import {
  INDIA_CATEGORIES,
  INDIA_CATEGORY_IDS,
  EVERGREEN_TOPIC_SEEDS
} from '../editorial/categories.js';
import {
  validateIndiaRelevance,
  classifyIndiaCategory,
  deduplicateHeadlineCandidates
} from '../editorial/relevanceAndClassifier.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../../data');
const CACHE_FILE = path.join(DATA_DIR, 'trends_cache.json');

// Cache refreshes automatically every 3 hours OR immediately on any new calendar day
const CACHE_TTL_HOURS = 3;

const CATEGORY_ORDER = [...INDIA_CATEGORY_IDS];

const US_CHINA_CATEGORY_ORDER = [
  'US_CHINA_TAIWAN_CHIPS',
  'US_CHINA_TECH_MILITARY',
  'US_CHINA_SHIPPING_SEA',
  'US_CHINA_MINERALS_SUPPLY',
  'US_CHINA_TRADE_FINANCE',
  'US_CHINA_ENERGY_GRID',
  'US_CHINA_CYBER_CABLES',
  'US_CHINA_DATA'
];

const GLOBAL_WARS_CATEGORY_ORDER = [
  'WAR_YEMEN_RED_SEA',
  'WAR_SUDAN_CIVIL_WAR',
  'WAR_ISRAEL_LEBANON',
  'WAR_MYANMAR_CIVIL_WAR',
  'WAR_DR_CONGO',
  'WAR_ETHIOPIA_TIGRAY',
  'WAR_PAKISTAN_AFGHANISTAN',
  'GLOBAL_WARS_DATA'
];

const POLITICS_CATEGORY_ORDER = [
  'POLITICS_MODI_GOVT',
  'POLITICS_BJP',
  'POLITICS_CONGRESS_RAHUL',
  'POLITICS_AAP_OPPOSITION',
  'POLITICS_SCANDALS_PROBES',
  'POLITICS_PARLIAMENT_LAWS',
  'POLITICS_ELECTIONS_PROMISES',
  'POLITICS_RIGHTS_MINORITIES',
  'POLITICS_FOREIGN_POLICY',
  'POLITICS_PUBLIC_REACTION'
];

const SAFI_CATEGORY_ORDER = MUSSAWER_SAFI_BEATS.map(b => b.id);

const CATEGORY_LABELS = {
  POLITICS_GOVERNANCE: 'Politics & Governance',
  LAW_JUSTICE: 'Law & Justice',
  ECONOMY_FINANCE: 'Economy & Finance',
  SOCIETY_EVERYDAY_LIFE: 'Society & Everyday Life',
  EDUCATION_YOUTH: 'Education & Youth',
  SCIENCE_TECHNOLOGY: 'Science & Technology',
  INFRASTRUCTURE_DEVELOPMENT: 'Infrastructure & Development',
  HEALTHCARE_ENVIRONMENT: 'Healthcare & Environment',
  INTERNATIONAL_RELATIONS: 'International Relations',
  HISTORY_CULTURE: 'History & Culture',
  ACHIEVEMENTS_INNOVATION: 'Achievements & Innovation',
  INTERESTING_UNDERRATED: 'Interesting & Underrated',
  // Legacy label compatibility
  INDIA_JOBS_YOUTH: 'Economy & Jobs',
  INDIA_ECONOMY_DEBT: 'Economy & Finance',
  INDIA_HEALTH_FOOD: 'Healthcare & Environment',
  INDIA_CITIES_AIR_WATER: 'Infrastructure & Cities',
  INDIA_TECH_SCAMS_GIG: 'Science & Technology',
  INDIA_FARM_ENERGY: 'Agriculture & Energy',
  INDIA_EDUCATION_MIGRATION: 'Education & Youth',
  INDIA_DATA: 'India Research Data',
  DAILY_TRENDS: 'India Daily Trend',
  US_CHINA_TAIWAN_CHIPS: 'US–China Taiwan & Chips',
  US_CHINA_TECH_MILITARY: 'US–China Drones & Missiles',
  US_CHINA_SHIPPING_SEA: 'US–China Sea & Shipyards',
  US_CHINA_MINERALS_SUPPLY: 'US–China Minerals & Supply',
  US_CHINA_TRADE_FINANCE: 'US–China Tariffs & Debt',
  US_CHINA_ENERGY_GRID: 'US–China Power Grid & Batteries',
  US_CHINA_CYBER_CABLES: 'US–China Cyber & Cables',
  US_CHINA_DATA: 'US–China Verified Data',
  WAR_YEMEN_RED_SEA: 'Yemen–Red Sea',
  WAR_SUDAN_CIVIL_WAR: 'Sudan Civil War',
  WAR_ISRAEL_LEBANON: 'Israel–Lebanon',
  WAR_MYANMAR_CIVIL_WAR: 'Myanmar Civil War',
  WAR_DR_CONGO: 'DR Congo Conflict',
  WAR_ETHIOPIA_TIGRAY: 'Ethiopia–Tigray',
  WAR_PAKISTAN_AFGHANISTAN: 'Pakistan–Afghanistan',
  GLOBAL_WARS_DATA: 'Conflict Monitoring Data',
  POLITICS_MODI_GOVT: 'Modi & Govt Decisions',
  POLITICS_BJP: 'BJP Policy & Developments',
  POLITICS_CONGRESS_RAHUL: 'Congress & Rahul Gandhi',
  POLITICS_AAP_OPPOSITION: 'AAP & Opposition',
  POLITICS_SCANDALS_PROBES: 'Scandals & Probes',
  POLITICS_PARLIAMENT_LAWS: 'Parliament & Laws',
  POLITICS_ELECTIONS_PROMISES: 'Elections & Promises',
  POLITICS_RIGHTS_MINORITIES: 'Human Rights & Minorities',
  POLITICS_FOREIGN_POLICY: 'India–Pakistan & Foreign Policy',
  POLITICS_PUBLIC_REACTION: 'Public Reaction',
  SAFI_MEDIA_PROPAGANDA: 'Media & State Narratives',
  SAFI_CLIMATE_WEST_HYPOCRISY: 'Global South & Climate Justice',
  SAFI_CRICKET_DIPLOMACY: 'Cricket & Nationalism',
  SAFI_CAPITALISM_RIGHTS: 'Rights, Feminism & Reality',
  SAFI_SOUTH_ASIA_SECURITY: 'South Asia Security',
  SAFI_DEMOCRACY_POWER: 'State Power & Dissent',
  SAFI_EMPIRE_GEOPOLITICS: 'Empire & Geopolitics',
  SAFI_ECONOMIC_ILLUSION: 'GDP vs Street Economy'
};

/* =========================================================
   DATE & CACHE HELPERS
========================================================= */

/**
 * Returns YYYY-MM-DD for the configured timezone (ensures daily cache rollover).
 */
export function getTodayDateKey(now = new Date(), timeZone = config.scheduleTimezone || 'Asia/Kolkata') {
  try {
    return new Date(now).toLocaleDateString('en-CA', { timeZone });
  } catch {
    return new Date(now).toISOString().slice(0, 10);
  }
}

/**
 * Cache is valid ONLY if fetched on today's calendar date, younger than CACHE_TTL_HOURS,
 * AND matches expectedFocusMode (when specified).
 */
export function isCacheValidForToday(cache, now = new Date(), timeZone = config.scheduleTimezone || 'Asia/Kolkata', expectedFocusMode = null) {
  if (!cache || !cache.fetchedAt || !cache.fetchedDate || !Array.isArray(cache.trends) || cache.trends.length === 0) {
    return false;
  }
  if (expectedFocusMode) {
    const cachedMode = cache.focusMode || FOCUS_MODES.INDIA;
    if (cachedMode !== expectedFocusMode) {
      return false;
    }
  }
  const todayKey = getTodayDateKey(now, timeZone);
  if (cache.fetchedDate !== todayKey) {
    return false;
  }
  const ageHours = (new Date(now).getTime() - new Date(cache.fetchedAt).getTime()) / 3_600_000;
  return Number.isFinite(ageHours) && ageHours >= 0 && ageHours <= CACHE_TTL_HOURS;
}

function readCache(expectedFocusMode = botSettings.getFocusMode()) {
  try {
    if (!fs.existsSync(CACHE_FILE)) return null;
    const raw = fs.readFileSync(CACHE_FILE, 'utf8');
    const cache = JSON.parse(raw);
    if (!isCacheValidForToday(cache, new Date(), config.scheduleTimezone || 'Asia/Kolkata', expectedFocusMode)) {
      return null;
    }
    return cache;
  } catch {
    return null;
  }
}

function writeCache(trends, focusMode = botSettings.getFocusMode()) {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    const now = new Date();
    fs.writeFileSync(CACHE_FILE, JSON.stringify({
      fetchedAt: now.toISOString(),
      fetchedDate: getTodayDateKey(now),
      focusMode,
      trends
    }, null, 2), 'utf8');
  } catch (e) {
    console.warn('[TrendFetcher] Cache write failed:', e.message);
  }
}

/* =========================================================
   HTTP HELPER
========================================================= */

async function fetchUrl(url, timeoutMs = 5500) {
  const res = await fetch(url, {
    redirect: 'follow',
    headers: { 'User-Agent': 'Mozilla/5.0 X_BOT/1.0' },
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return await res.text();
}

/* =========================================================
   XML & CATEGORY HELPERS (PURE / TESTABLE)
========================================================= */

function decodeXmlEntities(str = '') {
  return String(str)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const TRAILING_SECTION_TAG_PATTERN = /\s*[-–|]\s*(?:news|opinion|editorial|explainer|analysis|video|podcast|live updates?|photos?|gallery)\s*$/i;

function cleanRssHeadline(rawTitle = '') {
  let cleanTitle = decodeXmlEntities(rawTitle);
  let publisher = '';
  const dashIdx = cleanTitle.lastIndexOf(' - ');
  if (dashIdx > 15) {
    const tail = cleanTitle.slice(dashIdx + 3).trim();
    if (/^(?:news|opinion|editorial|explainer|analysis|video|podcast|live updates?)$/i.test(tail)) {
      cleanTitle = cleanTitle.slice(0, dashIdx).trim();
    } else {
      publisher = tail;
      cleanTitle = cleanTitle.slice(0, dashIdx).trim();
    }
  }
  cleanTitle = cleanTitle.replace(TRAILING_SECTION_TAG_PATTERN, '').replace(/[.!?]+$/, '').trim();
  return { cleanTitle, publisher };
}

const NOISE_AND_NEWS_CEREMONY_PATTERN = /\b(lottery|karunya|sambad|satta|matka|dream11|player props|betting odds|ipl score|live score|cricket score|match highlights|box office|horoscope|rashifal|panchang|admit card|exam result|answer key|weather today|gold rate today|petrol price today|bigg boss|bollywood|trailer release|inaugurat|flagged off|platinum jubilee|addresses rally|birthday wishes|wedding|76ers vs|bucks vs|lakers vs|celtics vs|knicks vs|warriors vs|nfl|nba|premier league|champions league|fantasy picks|elephants?|tigers?|leopards?|wildlife|bird sanctuary|national park|tiger reserve|forest reserve|zoo|movie review|film review|recipe|astrology|zodiac|archery|head coach|olympics?|paralympics?|recurve|appointed)\b/i;

export function classifyTrendCategory(title = '', context = '', defaultCategory = 'POLITICS_GOVERNANCE') {
  const result = classifyIndiaCategory({
    topic: title,
    context,
    category: INDIA_CATEGORIES[defaultCategory] ? defaultCategory : undefined
  });
  return result.category;
}

/**
 * Parses Google Trends Daily RSS (`https://trends.google.com/trending/rss?geo=IN`)
 * Strictly validates India relevance and preserves authentic headlines + article links.
 */
export function parseGoogleTrendsRss(xml = '', geo = 'IN') {
  const trends = [];
  const items = String(xml).match(/<item>[\s\S]*?<\/item>/g) || [];

  for (const item of items.slice(0, 18)) {
    const rawTitle = (item.match(/<title><!\[CDATA\[(.*?)\]\]><\/title>/) || item.match(/<title>([\s\S]*?)<\/title>/))?.[1];
    if (!rawTitle) continue;
    const cleanTitle = decodeXmlEntities(rawTitle).trim();
    if (cleanTitle.length < 4 || NOISE_AND_NEWS_CEREMONY_PATTERN.test(cleanTitle)) continue;

    const traffic = decodeXmlEntities((item.match(/<ht:approx_traffic>([\s\S]*?)<\/ht:approx_traffic>/))?.[1] || '');
    const newsTitle = decodeXmlEntities((item.match(/<ht:news_item_title>([\s\S]*?)<\/ht:news_item_title>/))?.[1] || '');
    const newsSnippet = decodeXmlEntities((item.match(/<ht:news_item_snippet>([\s\S]*?)<\/ht:news_item_snippet>/))?.[1] || '');
    const newsUrl = decodeXmlEntities((item.match(/<ht:news_item_url>([\s\S]*?)<\/ht:news_item_url>/))?.[1] || '').trim();
    const itemLink = decodeXmlEntities((item.match(/<link>([\s\S]*?)<\/link>/))?.[1] || '').trim();
    if (newsTitle && NOISE_AND_NEWS_CEREMONY_PATTERN.test(newsTitle)) continue;

    const { cleanTitle: parsedTopicText } = cleanRssHeadline(newsTitle || cleanTitle);
    const topicText = parsedTopicText.trim();
    if (!topicText || topicText.length < 18 || !/[a-zA-Z]{3,}/.test(topicText) || /[\u0900-\u097F]/.test(topicText)) {
      continue;
    }

    const contextParts = [
      newsSnippet || '',
      traffic ? `Trending search in India (${traffic})` : ''
    ].filter(Boolean);
    const contextText = contextParts.join(' ');

    const relevance = validateIndiaRelevance({ topic: topicText, context: contextText });
    if (!relevance.isRelevant) {
      console.log(`[RelevanceValidator] Rejected Google Trends item="${topicText.slice(0, 70)}" reason="${relevance.reason}"`);
      continue;
    }

    const classified = classifyIndiaCategory({ topic: topicText, context: contextText });

    trends.push({
      topic: topicText,
      context: contextText || `Trending development in India (${geo})`,
      url: newsUrl || itemLink || '',
      source: `google_trends_${String(geo).toLowerCase()}`,
      category: classified.category,
      subcategory: classified.subcategory,
      relevanceScore: relevance.score,
      isIndiaTopic: true
    });
  }

  return deduplicateHeadlineCandidates(trends);
}

/**
 * Parses Google News India Search RSS for a given India category config.
 * Extracts link + description snippet and enforces strict India relevance + contextual classification.
 */
export function parseDailyCategoryRss(xml = '', categoryMeta = {}) {
  const trends = [];
  const items = String(xml).match(/<item>[\s\S]*?<\/item>/g) || [];
  const hintCategory = INDIA_CATEGORIES[categoryMeta.category] ? categoryMeta.category : undefined;

  for (const item of items.slice(0, 12)) {
    const rawTitle = (item.match(/<title><!\[CDATA\[(.*?)\]\]><\/title>/) || item.match(/<title>([\s\S]*?)<\/title>/))?.[1];
    if (!rawTitle) continue;

    const { cleanTitle, publisher } = cleanRssHeadline(rawTitle);
    if (cleanTitle.length < 20 || NOISE_AND_NEWS_CEREMONY_PATTERN.test(cleanTitle)) {
      continue;
    }

    const link = decodeXmlEntities((item.match(/<link>([\s\S]*?)<\/link>/))?.[1] || '').trim();
    const rawDesc = (item.match(/<description><!\[CDATA\[([\s\S]*?)\]\]><\/description>/i) || item.match(/<description>([\s\S]*?)<\/description>/i))?.[1] || '';
    const descText = decodeXmlEntities(rawDesc.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim().slice(0, 280);
    const contextText = descText || (publisher ? `Reported by ${publisher}` : '');

    const relevance = validateIndiaRelevance({ topic: cleanTitle, context: contextText });
    if (!relevance.isRelevant) {
      console.log(`[RelevanceValidator] Rejected RSS item="${cleanTitle.slice(0, 70)}" reason="${relevance.reason}"`);
      continue;
    }

    const classified = classifyIndiaCategory({
      topic: cleanTitle,
      context: contextText,
      category: hintCategory
    });

    trends.push({
      topic: cleanTitle,
      context: contextText || (publisher ? `Reported by ${publisher}` : 'Verified India news report'),
      url: link,
      publisher,
      source: categoryMeta.source || 'daily_rss_india',
      category: classified.category,
      subcategory: classified.subcategory,
      relevanceScore: relevance.score,
      isIndiaTopic: true
    });
  }

  return deduplicateHeadlineCandidates(trends);
}

/* =========================================================
   US–CHINA WAR XML & CATEGORY PARSERS (PURE / TESTABLE)
========================================================= */

const US_CHINA_RELEVANCE_PATTERN = /\b(china|chinese|beijing|pla|taiwan|tsmc|south china sea|malacca|pentagon|pacific fleet|rare earth|gallium|semiconductor|tariffs?|trade war|yuan|sanctions|shipyard|undersea cable|submarine)\b/i;

export function classifyUsChinaCategory(title = '', context = '', defaultCategory = 'US_CHINA_TECH_MILITARY') {
  const combined = `${title} ${context}`.toLowerCase();
  if (/\b(taiwan|tsmc|semiconductor|chips?|silicon|3nm|2nm|foundry|wafer)\b/.test(combined)) {
    return 'US_CHINA_TAIWAN_CHIPS';
  }
  if (/\b(cyber|undersea cables?|seabed|satellite|space|laser|gps|jamming|hack)\b/.test(combined)) {
    return 'US_CHINA_CYBER_CABLES';
  }
  if (/\b(south china sea|malacca|strait|shipyard|shipbuilding|navy|warships?|fleet|submarines?|carrier|cargo|tanker|blockade)\b/.test(combined)) {
    return 'US_CHINA_SHIPPING_SEA';
  }
  if (/\b(rare earth|gallium|germanium|graphite|minerals?|magnets?|antibiotics?|pharma|medicines?|chemical|supply chain)\b/.test(combined)) {
    return 'US_CHINA_MINERALS_SUPPLY';
  }
  if (/\b(transformer|power grid|electricity|blackout|lithium|lfp|battery|batteries|solar)\b/.test(combined)) {
    return 'US_CHINA_ENERGY_GRID';
  }
  if (/\b(tariff|tariffs|treasury|debt|yuan|cny|dollar|sanctions|export ban|trade war|bonds?|factory parts)\b/.test(combined)) {
    return 'US_CHINA_TRADE_FINANCE';
  }
  if (/\b(drone|drones|missile|missiles|swarm|interceptor|pentagon|pla|munitions|ammo|shells?|rocket|wargame)\b/.test(combined)) {
    return 'US_CHINA_TECH_MILITARY';
  }
  return defaultCategory;
}

export function parseUsChinaGoogleTrendsRss(xml = '', geo = 'US') {
  const trends = [];
  const items = String(xml).match(/<item>[\s\S]*?<\/item>/g) || [];

  for (const item of items.slice(0, 18)) {
    const rawTitle = (item.match(/<title><!\[CDATA\[(.*?)\]\]><\/title>/) || item.match(/<title>([\s\S]*?)<\/title>/))?.[1];
    if (!rawTitle) continue;
    const cleanTitle = decodeXmlEntities(rawTitle);
    if (cleanTitle.length < 3 || NOISE_AND_NEWS_CEREMONY_PATTERN.test(cleanTitle)) continue;

    const traffic = decodeXmlEntities((item.match(/<ht:approx_traffic>([\s\S]*?)<\/ht:approx_traffic>/))?.[1] || '');
    const newsTitle = decodeXmlEntities((item.match(/<ht:news_item_title>([\s\S]*?)<\/ht:news_item_title>/))?.[1] || '');
    if (newsTitle && NOISE_AND_NEWS_CEREMONY_PATTERN.test(newsTitle)) continue;

    const combined = `${cleanTitle} ${newsTitle}`;
    if (!US_CHINA_RELEVANCE_PATTERN.test(combined)) continue;

    const category = classifyUsChinaCategory(cleanTitle, newsTitle, 'US_CHINA_TECH_MILITARY');
    const { cleanTitle: parsedTopicText } = cleanRssHeadline(newsTitle || cleanTitle);
    const topicText = newsTitle && parsedTopicText.length >= 22 && parsedTopicText.length <= 125
      ? parsedTopicText
      : `US–China rivalry spotlight on ${cleanTitle}`;

    trends.push({
      topic: topicText,
      context: `US–China search signal (${geo}${traffic ? `, ${traffic}` : ''})`,
      source: `google_trends_uschina_${String(geo).toLowerCase()}`,
      category,
      isIndiaTopic: false,
      isUsChinaWarTopic: true
    });
  }

  return trends;
}

export function parseUsChinaCategoryRss(xml = '', categoryMeta = {}) {
  const trends = [];
  const items = String(xml).match(/<item>[\s\S]*?<\/item>/g) || [];
  const category = categoryMeta.category || 'US_CHINA_TECH_MILITARY';

  for (const item of items.slice(0, 10)) {
    const rawTitle = (item.match(/<title><!\[CDATA\[(.*?)\]\]><\/title>/) || item.match(/<title>([\s\S]*?)<\/title>/))?.[1];
    if (!rawTitle) continue;

    const { cleanTitle, publisher } = cleanRssHeadline(rawTitle);

    if (cleanTitle.length < 20 || NOISE_AND_NEWS_CEREMONY_PATTERN.test(cleanTitle)) {
      continue;
    }

    const resolvedCategory = classifyUsChinaCategory(cleanTitle, publisher, category);

    trends.push({
      topic: cleanTitle,
      context: publisher ? `Reported by ${publisher}` : 'Live US–China strategic update',
      source: categoryMeta.source || 'daily_rss_uschina',
      category: resolvedCategory,
      isIndiaTopic: false,
      isUsChinaWarTopic: true
    });
  }

  return trends;
}

/* =========================================================
   GLOBAL ONGOING WARS XML & CATEGORY PARSERS (PURE / TESTABLE)
========================================================= */

export function classifyGlobalWarCategory(title = '', context = '', defaultCategory = 'WAR_SUDAN_CIVIL_WAR') {
  const combined = `${title} ${context}`.toLowerCase();
  if (/\b(yemen|red sea|houthi|houthis|bab el-mandeb|sanaa|hodeidah|aden|cargo vessel)\b/.test(combined)) {
    return 'WAR_YEMEN_RED_SEA';
  }
  if (/\b(sudan|sudanese|rsf|khartoum|darfur|gezira|el fasher|rapid support)\b/.test(combined)) {
    return 'WAR_SUDAN_CIVIL_WAR';
  }
  if (/\b(lebanon|hezbollah|israel-lebanon|litani|beirut|southern lebanon|blue line)\b/.test(combined)) {
    return 'WAR_ISRAEL_LEBANON';
  }
  if (/\b(myanmar|burma|junta|tatmadaw|rakhine|karen|shan|arakan army|pdf resistance)\b/.test(combined)) {
    return 'WAR_MYANMAR_CIVIL_WAR';
  }
  if (/\b(congo|drc|dr congo|m23|goma|kivu|kinshasa|congolese)\b/.test(combined)) {
    return 'WAR_DR_CONGO';
  }
  if (/\b(ethiopia|tigray|tigrayan|mekelle|tplf|amhara)\b/.test(combined)) {
    return 'WAR_ETHIOPIA_TIGRAY';
  }
  if (/\b(pakistan|afghanistan|afghan|torkham|chaman|khyber|waziristan|durand|ttp|border forces)\b/.test(combined)) {
    return 'WAR_PAKISTAN_AFGHANISTAN';
  }
  return defaultCategory;
}

export function parseGlobalWarsCategoryRss(xml = '', categoryMeta = {}) {
  const trends = [];
  const items = String(xml).match(/<item>[\s\S]*?<\/item>/g) || [];
  const category = categoryMeta.category || 'WAR_SUDAN_CIVIL_WAR';

  for (const item of items.slice(0, 10)) {
    const rawTitle = (item.match(/<title><!\[CDATA\[(.*?)\]\]><\/title>/) || item.match(/<title>([\s\S]*?)<\/title>/))?.[1];
    if (!rawTitle) continue;

    const { cleanTitle, publisher } = cleanRssHeadline(rawTitle);

    if (cleanTitle.length < 20 || NOISE_AND_NEWS_CEREMONY_PATTERN.test(cleanTitle)) {
      continue;
    }

    const resolvedCategory = classifyGlobalWarCategory(cleanTitle, publisher, category);

    trends.push({
      topic: cleanTitle,
      context: publisher ? `Conflict monitor update via ${publisher}` : 'Recent conflict monitoring update',
      source: categoryMeta.source || 'daily_rss_global_wars',
      category: resolvedCategory,
      isIndiaTopic: false,
      isUsChinaWarTopic: false,
      isGlobalWarsTopic: true
    });
  }

  return trends;
}

/* =========================================================
   LIVE DAILY INDIA FETCHERS (MULTI-CATEGORY)
========================================================= */

const DAILY_CATEGORY_QUERIES = [
  {
    category: 'POLITICS_GOVERNANCE',
    source: 'daily_rss_india_politics',
    isIndiaTopic: true,
    hl: 'en-IN', gl: 'IN', ceid: 'IN:en',
    query: 'India (Parliament OR cabinet OR "state government" OR federalism OR "Finance Commission" OR "Election Commission") when:3d'
  },
  {
    category: 'LAW_JUSTICE',
    source: 'daily_rss_india_law',
    isIndiaTopic: true,
    hl: 'en-IN', gl: 'IN', ceid: 'IN:en',
    query: 'India ("Supreme Court" OR "High Court" OR constitutional OR regulatory OR SEBI OR tribunal) when:3d'
  },
  {
    category: 'ECONOMY_FINANCE',
    source: 'daily_rss_india_economy',
    isIndiaTopic: true,
    hl: 'en-IN', gl: 'IN', ceid: 'IN:en',
    query: 'India (RBI OR GDP OR GST OR inflation OR manufacturing OR MSME OR exports OR employment) when:2d'
  },
  {
    category: 'SCIENCE_TECHNOLOGY',
    source: 'daily_rss_india_tech',
    isIndiaTopic: true,
    hl: 'en-IN', gl: 'IN', ceid: 'IN:en',
    query: 'India (ISRO OR semiconductor OR IndiaAI OR UPI OR "digital public infrastructure" OR cybersecurity OR startup) when:3d'
  },
  {
    category: 'INFRASTRUCTURE_DEVELOPMENT',
    source: 'daily_rss_india_infra',
    isIndiaTopic: true,
    hl: 'en-IN', gl: 'IN', ceid: 'IN:en',
    query: 'India ("Indian Railways" OR expressway OR NHAI OR "metro rail" OR airport OR "power grid" OR port) when:3d'
  },
  {
    category: 'HEALTHCARE_ENVIRONMENT',
    source: 'daily_rss_india_health_env',
    isIndiaTopic: true,
    hl: 'en-IN', gl: 'IN', ceid: 'IN:en',
    query: 'India (AIIMS OR healthcare OR "renewable energy" OR solar OR "air pollution" OR groundwater OR agriculture) when:3d'
  },
  {
    category: 'EDUCATION_YOUTH',
    source: 'daily_rss_india_education',
    isIndiaTopic: true,
    hl: 'en-IN', gl: 'IN', ceid: 'IN:en',
    query: 'India (university OR IIT OR NCERT OR "NEP 2020" OR "skills training" OR UPSC OR NEET OR JEE) when:3d'
  },
  {
    category: 'SOCIETY_EVERYDAY_LIFE',
    source: 'daily_rss_india_society',
    isIndiaTopic: true,
    hl: 'en-IN', gl: 'IN', ceid: 'IN:en',
    query: 'India (housing OR commuting OR demographics OR "women workforce" OR urbanization OR "cost of living") when:3d'
  },
  {
    category: 'INTERNATIONAL_RELATIONS',
    source: 'daily_rss_india_ir',
    isIndiaTopic: true,
    hl: 'en-IN', gl: 'IN', ceid: 'IN:en',
    query: 'India ("foreign policy" OR MEA OR "trade agreement" OR bilateral OR Quad OR BRICS OR Indo-Pacific) when:4d'
  },
  {
    category: 'ACHIEVEMENTS_INNOVATION',
    source: 'daily_rss_india_achievements',
    isIndiaTopic: true,
    hl: 'en-IN', gl: 'IN', ceid: 'IN:en',
    query: 'India (breakthrough OR milestone OR indigenous OR "model city" OR innovation OR "public initiative") when:5d'
  },
  {
    category: 'HISTORY_CULTURE',
    source: 'daily_rss_india_history',
    isIndiaTopic: true,
    hl: 'en-IN', gl: 'IN', ceid: 'IN:en',
    query: 'India ("Archaeological Survey" OR heritage OR UNESCO OR archive OR conservation OR "cultural heritage") when:7d'
  },
  {
    category: 'INTERESTING_UNDERRATED',
    source: 'daily_rss_india_regional',
    isIndiaTopic: true,
    hl: 'en-IN', gl: 'IN', ceid: 'IN:en',
    query: 'India (district OR village OR grassroots OR "regional innovation" OR research OR "institutional") when:5d'
  }
];

async function fetchGoogleTrendsDaily() {
  try {
    const url = 'https://trends.google.com/trending/rss?geo=IN';
    const xml = await fetchUrl(url, 4500);
    return parseGoogleTrendsRss(xml, 'IN').slice(0, 6);
  } catch {
    return [];
  }
}

async function fetchDailyCategoryTrends() {
  const settled = await Promise.allSettled(
    DAILY_CATEGORY_QUERIES.map(async (meta) => {
      const url = `https://news.google.com/rss/search?q=${encodeURIComponent(meta.query)}&hl=${meta.hl}&gl=${meta.gl}&ceid=${meta.ceid}`;
      const xml = await fetchUrl(url, 4500);
      return parseDailyCategoryRss(xml, meta).slice(0, 3);
    })
  );

  const collected = [];
  for (const r of settled) {
    if (r.status === 'fulfilled' && Array.isArray(r.value)) {
      collected.push(...r.value);
    }
  }
  return collected;
}

/* =========================================================
   SOURCE 3 — DAILY AI INDIA TREND SYNTHESIS
========================================================= */

export function extractJsonFromAiPayload(rawValue, providerLabel = 'AI') {
  if (rawValue && typeof rawValue === 'object') {
    return rawValue;
  }

  const rawText = typeof rawValue === 'string'
    ? rawValue.replace(/```(?:json)?\s*/gi, '').replace(/```/g, '').trim()
    : '';
  if (!rawText) {
    throw new Error(`Empty ${providerLabel} response`);
  }

  const match = rawText.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
  if (!match) {
    throw new Error(`No JSON in ${providerLabel} response`);
  }

  try {
    return JSON.parse(match[0]);
  } catch (parseErr) {
    const sanitized = match[0].replace(/"(?:[^"\\]|\\.)*"/gs, (m) =>
      m.replace(/\n/g, '\\n').replace(/\r/g, '').replace(/\t/g, '\\t')
    );
    try {
      return JSON.parse(sanitized);
    } catch {
      throw parseErr;
    }
  }
}

async function callCloudflareForTrends(prompt) {
  const cfToken = (process.env.CLOUDFLARE_API_TOKEN || config.cloudflareApiToken || '').trim();
  const cfAccountId = (process.env.CLOUDFLARE_ACCOUNT_ID || config.cloudflareAccountId || '').trim();
  if (!cfToken || !cfAccountId) return null;

  const candidateModels = Array.from(new Set([
    process.env.CLOUDFLARE_AI_MODEL,
    config.cloudflareAiModel,
    '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
    '@cf/qwen/qwen3-30b-a3b-fp8',
    '@cf/meta/llama-3.1-8b-instruct'
  ].filter(Boolean)));

  let lastError = null;
  for (const model of candidateModels) {
    try {
      const parsed = await new Promise((resolve, reject) => {
        const body = JSON.stringify({
          messages: [
            { role: 'system', content: 'You research fresh, varied daily trends and structural paradoxes. Never repeat previously posted topics. Return only valid JSON.' },
            { role: 'user', content: prompt }
          ],
          max_tokens: 750,
          temperature: 0.75
        });
        const options = {
          hostname: 'api.cloudflare.com',
          path: `/client/v4/accounts/${cfAccountId}/ai/run/${model}`,
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${cfToken}`,
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(body)
          }
        };
        const req = https.request(options, (res) => {
          let data = '';
          res.on('data', c => { data += c; });
          res.on('end', () => {
            if (res.statusCode < 200 || res.statusCode >= 300) {
              return reject(new Error(`Cloudflare HTTP ${res.statusCode}: ${data.slice(0, 140)}`));
            }
            try {
              const json = JSON.parse(data);
              if (json?.success === false && Array.isArray(json.errors) && json.errors.length > 0) {
                return reject(new Error(`Cloudflare error: ${json.errors[0].message || 'unknown'}`));
              }
              const payload = json?.result?.response ?? json?.result?.choices?.[0]?.message?.content ?? '';
              resolve(extractJsonFromAiPayload(payload, 'Cloudflare'));
            } catch (e) {
              reject(e);
            }
          });
        });
        req.setTimeout(12000, () => { req.destroy(); reject(new Error('CF timeout')); });
        req.on('error', reject);
        req.write(body);
        req.end();
      });
      return parsed;
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError || new Error('All Cloudflare trend models failed');
}

async function callGeminiForTrends(prompt) {
  const geminiKey = process.env.GEMINI_API_KEY;
  if (!geminiKey) return null;

  return new Promise((resolve, reject) => {
    const body = JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.75, maxOutputTokens: 750 }
    });
    const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
    const options = {
      hostname: 'generativelanguage.googleapis.com',
      path: `/v1beta/models/${model}:generateContent?key=${geminiKey}`,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }
    };
    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', c => { data += c; });
      res.on('end', () => {
        if (res.statusCode < 200 || res.statusCode >= 300) {
          let errMsg = data.slice(0, 140);
          try {
            const errJson = JSON.parse(data);
            errMsg = errJson?.error?.message || errMsg;
          } catch {
            // keep snippet
          }
          return reject(new Error(`Gemini HTTP ${res.statusCode}: ${errMsg}`));
        }
        try {
          const json = JSON.parse(data);
          const text = json?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
          resolve(extractJsonFromAiPayload(text, 'Gemini'));
        } catch (e) {
          reject(e);
        }
      });
    });
    req.setTimeout(12000, () => { req.destroy(); reject(new Error('Gemini timeout')); });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

async function fetchAITrends(excludeTopics = []) {
  const cfToken = process.env.CLOUDFLARE_API_TOKEN || config.cloudflareApiToken;
  const cfAccountId = process.env.CLOUDFLARE_ACCOUNT_ID || config.cloudflareAccountId;
  const geminiKey = process.env.GEMINI_API_KEY;
  if ((!cfToken || !cfAccountId) && !geminiKey) return [];

  const now = new Date();
  const dateStr = now.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  const excludeList = Array.isArray(excludeTopics) && excludeTopics.length > 0
    ? excludeTopics.slice(-20).map(t => `- ${t}`).join('\n')
    : '- None yet';

  const prompt = `Today is ${dateStr}.

Suggest 8 DIVERSE, FACTUAL, VERIFIABLE India editorial topics covering a balanced mix of achievements, institutional mechanisms, policy trade-offs, regional stories, science/tech, law, economy, and society — spread across DIFFERENT categories from:
${INDIA_CATEGORY_IDS.join(', ')}

Rules:
- EVERY topic MUST have a direct, substantive connection to India, Indian institutions, Indian states/cities, or Indian citizens.
- Balance successes, innovations, policy explanations, institutional design, and documented challenges — do NOT force negative framing on every item.
- NEVER fabricate specific statistics or unverified breaking news events.
- NEVER repeat or overlap with any of these recently covered topics:
${excludeList}

Return ONLY valid JSON:
{
  "trends": [
    {
      "topic": "Specific, clear India editorial topic",
      "category": "One of: ${INDIA_CATEGORY_IDS.join(' | ')}",
      "isIndiaTopic": true,
      "context": "1-2 neutral, factual sentences explaining the development or institutional background"
    }
  ]
}`;

  const normalizeAiList = (trends, source) => trends
    .filter(t => t && typeof t.topic === 'string' && t.topic.trim().length >= 16)
    .map(t => {
      const topic = t.topic.trim();
      const context = String(t.context || '').trim();
      const relevance = validateIndiaRelevance({ topic, context });
      if (!relevance.isRelevant) return null;
      const cls = classifyIndiaCategory({
        topic,
        context,
        category: INDIA_CATEGORIES[t.category] ? t.category : undefined
      });
      return {
        topic,
        context,
        source,
        category: cls.category,
        subcategory: cls.subcategory,
        relevanceScore: relevance.score,
        isIndiaTopic: true
      };
    })
    .filter(Boolean);

  try {
    const result = await callCloudflareForTrends(prompt);
    if (result?.trends && Array.isArray(result.trends) && result.trends.length >= 2) {
      const normalized = normalizeAiList(result.trends, 'ai_cloudflare_india_daily');
      console.log(`[TrendFetcher] ✓ Cloudflare AI: synthesized ${normalized.length} fresh India topics`);
      return normalized;
    }
  } catch (e) {
    console.warn(`[TrendFetcher] Cloudflare AI daily India trends failed: ${e.message}`);
  }

  try {
    const result = await callGeminiForTrends(prompt);
    if (result?.trends && Array.isArray(result.trends) && result.trends.length >= 2) {
      const normalized = normalizeAiList(result.trends, 'ai_gemini_india_daily');
      console.log(`[TrendFetcher] ✓ Gemini: synthesized ${normalized.length} fresh India topics`);
      return normalized;
    }
  } catch (e) {
    console.warn(`[TrendFetcher] Gemini daily India trends failed: ${e.message}`);
  }

  return [];
}

/* =========================================================
   LIVE DAILY US–CHINA WAR FETCHERS (MULTI-SECTOR)
========================================================= */

const US_CHINA_DAILY_CATEGORY_QUERIES = [
  {
    category: 'US_CHINA_TAIWAN_CHIPS',
    source: 'daily_rss_uschina_chips',
    hl: 'en-US',
    gl: 'US',
    ceid: 'US:en',
    query: '("US China" OR Taiwan) (semiconductor OR TSMC OR chips OR blockade OR foundry) when:2d'
  },
  {
    category: 'US_CHINA_TECH_MILITARY',
    source: 'daily_rss_uschina_military',
    hl: 'en-US',
    gl: 'US',
    ceid: 'US:en',
    query: '("US China" OR Pentagon OR PLA) (drone OR missile OR interceptor OR munitions OR wargame) when:2d'
  },
  {
    category: 'US_CHINA_SHIPPING_SEA',
    source: 'daily_rss_uschina_sea',
    hl: 'en-US',
    gl: 'US',
    ceid: 'US:en',
    query: '("South China Sea" OR "Strait of Malacca" OR "China navy") (shipyard OR submarine OR fleet OR blockade OR tanker) when:3d'
  },
  {
    category: 'US_CHINA_MINERALS_SUPPLY',
    source: 'daily_rss_uschina_minerals',
    hl: 'en-US',
    gl: 'US',
    ceid: 'US:en',
    query: '("US China" OR Beijing) ("rare earth" OR gallium OR lithium OR antibiotics OR "supply chain") when:3d'
  },
  {
    category: 'US_CHINA_TRADE_FINANCE',
    source: 'daily_rss_uschina_finance',
    hl: 'en-US',
    gl: 'US',
    ceid: 'US:en',
    query: '("US China" OR Beijing) (tariff OR tariffs OR Treasury OR yuan OR sanctions OR "export ban") when:2d'
  },
  {
    category: 'US_CHINA_CYBER_CABLES',
    source: 'daily_rss_uschina_cyber',
    hl: 'en-US',
    gl: 'US',
    ceid: 'US:en',
    query: '("US China" OR Beijing) (cyber OR "undersea cable" OR satellite OR transformer OR "power grid") when:3d'
  }
];

async function fetchUsChinaGoogleTrendsDaily() {
  try {
    const url = 'https://trends.google.com/trending/rss?geo=US';
    const xml = await fetchUrl(url, 4500);
    return parseUsChinaGoogleTrendsRss(xml, 'US').slice(0, 6);
  } catch {
    return [];
  }
}

async function fetchUsChinaCategoryTrends() {
  const settled = await Promise.allSettled(
    US_CHINA_DAILY_CATEGORY_QUERIES.map(async (meta) => {
      const url = `https://news.google.com/rss/search?q=${encodeURIComponent(meta.query)}&hl=${meta.hl}&gl=${meta.gl}&ceid=${meta.ceid}`;
      const xml = await fetchUrl(url, 4500);
      return parseUsChinaCategoryRss(xml, meta).slice(0, 3);
    })
  );

  const collected = [];
  for (const r of settled) {
    if (r.status === 'fulfilled' && Array.isArray(r.value)) {
      collected.push(...r.value);
    }
  }
  return collected;
}

async function fetchUsChinaAITrends(excludeTopics = []) {
  const cfToken = process.env.CLOUDFLARE_API_TOKEN || config.cloudflareApiToken;
  const cfAccountId = process.env.CLOUDFLARE_ACCOUNT_ID || config.cloudflareAccountId;
  const geminiKey = process.env.GEMINI_API_KEY;
  if ((!cfToken || !cfAccountId) && !geminiKey) return [];

  const now = new Date();
  const dateStr = now.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  const excludeList = Array.isArray(excludeTopics) && excludeTopics.length > 0
    ? excludeTopics.slice(-20).map(t => `- ${t}`).join('\n')
    : '- None yet';

  const prompt = `Today is ${dateStr}.

Give 7 BRAND-NEW, COMPLETELY DIFFERENT trending topics specifically about US–CHINA WAR, MILITARY COMPETITION, AND STRATEGIC CONFLICT — one topic from EACH of these 7 sectors so every single post explores a brand new chokepoint:
1. US_CHINA_TAIWAN_CHIPS (Taiwan 90%+ sub-3nm chip monopoly, silicon shield vs blockade panic, lithography traps)
2. US_CHINA_TECH_MILITARY ($2M interceptor fired at $2,000 drones, magazine depth limits, rocket chemical shortages)
3. US_CHINA_SHIPPING_SEA (China 200x shipbuilding lead, US sub repair backlogs, Malacca oil chokepoint)
4. US_CHINA_MINERALS_SUPPLY (85-90% rare earth magnets in US radar/jets, 75%+ antibiotic ingredients in China)
5. US_CHINA_TRADE_FINANCE (tariffs squeezing US factory parts, yuan cushion, Treasury debt holdings)
6. US_CHINA_ENERGY_GRID (80%+ LFP drone/grid batteries, 4-year power transformer waits, steel choke)
7. US_CHINA_CYBER_CABLES (undersea Pacific fiber cables, GPS satellite jamming, grid cyber pre-positioning)

Rules:
- EVERY topic MUST focus on US–China war/rivalry, military math, or hidden strategic choke points.
- Spotlight a rarely-known structural paradox or real everyday shock — NEVER obvious generic headlines.
- NEVER repeat or overlap with any of these recently covered topics:
${excludeList}

Return ONLY valid JSON:
{
  "trends": [
    {
      "topic": "Specific plain-English US-China war/rivalry paradox headline",
      "category": "US_CHINA_TAIWAN_CHIPS | US_CHINA_TECH_MILITARY | US_CHINA_SHIPPING_SEA | US_CHINA_MINERALS_SUPPLY | US_CHINA_TRADE_FINANCE | US_CHINA_ENERGY_GRID | US_CHINA_CYBER_CABLES",
      "isUsChinaWarTopic": true,
      "context": "1-2 simple sentences explaining the hidden chokepoint and real war or daily shock"
    }
  ]
}`;

  const normalizeAiList = (trends, source) => trends
    .filter(t => t && typeof t.topic === 'string' && t.topic.trim().length >= 12)
    .map(t => {
      const cat = US_CHINA_CATEGORY_ORDER.includes(t.category)
        ? t.category
        : classifyUsChinaCategory(t.topic, t.context || '');
      return {
        topic: t.topic.trim(),
        context: String(t.context || '').trim(),
        source,
        category: cat,
        isIndiaTopic: false,
        isUsChinaWarTopic: true
      };
    });

  try {
    const result = await callCloudflareForTrends(prompt);
    if (result?.trends && Array.isArray(result.trends) && result.trends.length >= 2) {
      const normalized = normalizeAiList(result.trends, 'ai_cloudflare_uschina_daily');
      console.log(`[TrendFetcher] ✓ Cloudflare AI: synthesized ${normalized.length} fresh US–China topics`);
      return normalized;
    }
  } catch (e) {
    console.warn(`[TrendFetcher] Cloudflare AI daily US–China trends failed: ${e.message}`);
  }

  try {
    const result = await callGeminiForTrends(prompt);
    if (result?.trends && Array.isArray(result.trends) && result.trends.length >= 2) {
      const normalized = normalizeAiList(result.trends, 'ai_gemini_uschina_daily');
      console.log(`[TrendFetcher] ✓ Gemini: synthesized ${normalized.length} fresh US–China topics`);
      return normalized;
    }
  } catch (e) {
    console.warn(`[TrendFetcher] Gemini daily US–China trends failed: ${e.message}`);
  }

  return [];
}

/* =========================================================
   LIVE DAILY GLOBAL ONGOING WARS FETCHERS (7 CONFLICTS)
========================================================= */

const GLOBAL_WARS_DAILY_CATEGORY_QUERIES = [
  {
    category: 'WAR_YEMEN_RED_SEA',
    source: 'daily_rss_war_yemen_red_sea',
    hl: 'en-US',
    gl: 'US',
    ceid: 'US:en',
    query: '(Yemen OR Houthi OR "Red Sea") (attacks OR shipping OR disruption OR blockade OR crisis) when:5d'
  },
  {
    category: 'WAR_SUDAN_CIVIL_WAR',
    source: 'daily_rss_war_sudan',
    hl: 'en-US',
    gl: 'US',
    ceid: 'US:en',
    query: 'Sudan ("Sudanese Army" OR RSF OR Darfur OR Khartoum) (fighting OR humanitarian OR famine OR displaced) when:5d'
  },
  {
    category: 'WAR_ISRAEL_LEBANON',
    source: 'daily_rss_war_israel_lebanon',
    hl: 'en-US',
    gl: 'US',
    ceid: 'US:en',
    query: '(Israel Lebanon OR Hezbollah) (strikes OR border OR tension OR displaced OR ceasefire) when:5d'
  },
  {
    category: 'WAR_MYANMAR_CIVIL_WAR',
    source: 'daily_rss_war_myanmar',
    hl: 'en-US',
    gl: 'US',
    ceid: 'US:en',
    query: 'Myanmar (military OR junta OR resistance) (fighting OR airstrikes OR conflict OR displaced) when:5d'
  },
  {
    category: 'WAR_DR_CONGO',
    source: 'daily_rss_war_dr_congo',
    hl: 'en-US',
    gl: 'US',
    ceid: 'US:en',
    query: '("DR Congo" OR "Democratic Republic of Congo") (rebel OR M23 OR fighting OR displacement OR Kivu) when:5d'
  },
  {
    category: 'WAR_ETHIOPIA_TIGRAY',
    source: 'daily_rss_war_ethiopia_tigray',
    hl: 'en-US',
    gl: 'US',
    ceid: 'US:en',
    query: '(Ethiopia Tigray) (forces OR hostilities OR clashes OR truce OR humanitarian) when:7d'
  },
  {
    category: 'WAR_PAKISTAN_AFGHANISTAN',
    source: 'daily_rss_war_pak_afghan',
    hl: 'en-US',
    gl: 'US',
    ceid: 'US:en',
    query: '(Pakistan Afghanistan) (border OR Torkham OR militant OR clashes OR security) when:5d'
  }
];

async function fetchGlobalWarsCategoryTrends() {
  const settled = await Promise.allSettled(
    GLOBAL_WARS_DAILY_CATEGORY_QUERIES.map(async (meta) => {
      const url = `https://news.google.com/rss/search?q=${encodeURIComponent(meta.query)}&hl=${meta.hl}&gl=${meta.gl}&ceid=${meta.ceid}`;
      const xml = await fetchUrl(url, 4500);
      return parseGlobalWarsCategoryRss(xml, meta).slice(0, 3);
    })
  );

  const collected = [];
  for (const r of settled) {
    if (r.status === 'fulfilled' && Array.isArray(r.value)) {
      collected.push(...r.value);
    }
  }
  return collected;
}

async function fetchGlobalWarsAITrends(excludeTopics = []) {
  const cfToken = process.env.CLOUDFLARE_API_TOKEN || config.cloudflareApiToken;
  const cfAccountId = process.env.CLOUDFLARE_ACCOUNT_ID || config.cloudflareAccountId;
  const geminiKey = process.env.GEMINI_API_KEY;
  if ((!cfToken || !cfAccountId) && !geminiKey) return [];

  const now = new Date();
  const dateStr = now.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  const excludeList = Array.isArray(excludeTopics) && excludeTopics.length > 0
    ? excludeTopics.slice(-20).map(t => `- ${t}`).join('\n')
    : '- None yet';

  const prompt = `Today is ${dateStr}.

Give 7 BRAND-NEW, COMPLETELY DIFFERENT analytical & humanized topics covering EACH of these 7 ongoing wars (exactly 1 per war):
1. WAR_YEMEN_RED_SEA (Yemen–Red Sea: Houthis vs opposing forces, regional attacks, sea shipping detours & family food costs)
2. WAR_SUDAN_CIVIL_WAR (Sudan civil war: Sudanese Army vs RSF fighting, collapsed clinics, hunger & displaced families)
3. WAR_ISRAEL_LEBANON (Israel–Lebanon: Israel vs Hezbollah continuing strikes, ruined border farms & stranded families)
4. WAR_MYANMAR_CIVIL_WAR (Myanmar civil war: Military vs resistance groups, village airstrikes, forced drafts & broken trade)
5. WAR_DR_CONGO (DR Congo conflict: Government vs rebel groups/M23, 7M+ displaced & coltan mines beside gunfire)
6. WAR_ETHIOPIA_TIGRAY (Ethiopia–Tigray: Federal vs Tigrayan forces renewed tensions, stalled peace & families waiting to return)
7. WAR_PAKISTAN_AFGHANISTAN (Pakistan–Afghanistan: border forces vs militant groups, closed Torkham/Chaman gates & frontier town life)

Rules:
- Combine major recent conflict-monitoring updates WITH a warm, human look at ordinary families caught in the war.
- NEVER repeat or overlap with any of these recently covered topics:
${excludeList}

Return ONLY valid JSON:
{
  "trends": [
    {
      "topic": "Specific easy-English analytical + humanized war update headline",
      "category": "WAR_YEMEN_RED_SEA | WAR_SUDAN_CIVIL_WAR | WAR_ISRAEL_LEBANON | WAR_MYANMAR_CIVIL_WAR | WAR_DR_CONGO | WAR_ETHIOPIA_TIGRAY | WAR_PAKISTAN_AFGHANISTAN",
      "isGlobalWarsTopic": true,
      "context": "1-2 simple sentences connecting the major conflict update to ordinary families"
    }
  ]
}`;

  const normalizeAiList = (trends, source) => trends
    .filter(t => t && typeof t.topic === 'string' && t.topic.trim().length >= 12)
    .map(t => {
      const cat = GLOBAL_WARS_CATEGORY_ORDER.includes(t.category)
        ? t.category
        : classifyGlobalWarCategory(t.topic, t.context || '');
      return {
        topic: t.topic.trim(),
        context: String(t.context || '').trim(),
        source,
        category: cat,
        isIndiaTopic: false,
        isUsChinaWarTopic: false,
        isGlobalWarsTopic: true
      };
    });

  try {
    const result = await callCloudflareForTrends(prompt);
    if (result?.trends && Array.isArray(result.trends) && result.trends.length >= 2) {
      const normalized = normalizeAiList(result.trends, 'ai_cloudflare_global_wars_daily');
      console.log(`[TrendFetcher] ✓ Cloudflare AI: synthesized ${normalized.length} fresh Global Wars topics`);
      return normalized;
    }
  } catch (e) {
    console.warn(`[TrendFetcher] Cloudflare AI Global Wars trends failed: ${e.message}`);
  }

  try {
    const result = await callGeminiForTrends(prompt);
    if (result?.trends && Array.isArray(result.trends) && result.trends.length >= 2) {
      const normalized = normalizeAiList(result.trends, 'ai_gemini_global_wars_daily');
      console.log(`[TrendFetcher] ✓ Gemini: synthesized ${normalized.length} fresh Global Wars topics`);
      return normalized;
    }
  } catch (e) {
    console.warn(`[TrendFetcher] Gemini Global Wars trends failed: ${e.message}`);
  }

  return [];
}

/* =========================================================
   SOURCE 5 — DIVERSE MULTI-CATEGORY EVERGREEN INDIA FALLBACKS
========================================================= */

const EVERGREEN_FALLBACKS = [
  {
    topic: '10-minute delivery riders in India earn thin pay after bike repairs and fuel',
    context: 'App-based delivery workers race dangerous city traffic to cover fuel, EMI, and fines while platforms market instant convenience.',
    source: 'fallback_india_trend',
    category: 'INDIA_TECH_SCAMS_GIG',
    isIndiaTopic: true
  },
  {
    topic: 'India sends over 90% of its fresh water to crops while big cities buy tanker water',
    context: 'World Bank figures show 90.4% of fresh water goes to thirsty rice and sugar fields with free farm power, leaving under 10% for homes.',
    source: 'fallback_india_trend',
    category: 'INDIA_CITIES_AIR_WATER',
    isIndiaTopic: true
  },
  {
    topic: 'Instant phone loan apps trap young Indian earners in steep hidden debt',
    context: 'Quick digital loan apps charge crushing fees and hound late borrowers through phone contacts when paychecks run short.',
    source: 'fallback_india_trend',
    category: 'INDIA_ECONOMY_DEBT',
    isIndiaTopic: true
  },
  {
    topic: 'Millions of Indian students spend family savings inside crowded coaching factories',
    context: 'Parents mortgage property and pay steep coaching fees in hubs like Kota for tests where fewer than 1% win seats.',
    source: 'fallback_india_trend',
    category: 'INDIA_EDUCATION_MIGRATION',
    isIndiaTopic: true
  },
  {
    topic: 'Over 71% of Indian workers hold zero written contracts or sick pay safety',
    context: 'World Bank 2025 data puts 71.6% of workers in fragile jobs where one sickness or broken bike cuts off income overnight.',
    source: 'fallback_india_trend',
    category: 'INDIA_JOBS_YOUTH',
    isIndiaTopic: true
  },
  {
    topic: 'India has just 1.6 hospital beds per 1,000 people behind booming private clinic ads',
    context: 'Crowded public wards push ordinary Indian families to pay 43.9% of all medical costs directly from their own pockets.',
    source: 'fallback_india_trend',
    category: 'INDIA_HEALTH_FOOD',
    isIndiaTopic: true
  },
  {
    topic: 'Indian highway tolls keep jumping while village clinic and school roads stay unpaved',
    context: 'Massive cash pours into glossy expressways for car owners while rural towns still struggle with flooded dirt lanes.',
    source: 'fallback_india_trend',
    category: 'INDIA_FARM_ENERGY',
    isIndiaTopic: true
  },
  {
    topic: 'Over 34% of India federal tax cash vanishes paying only old debt interest',
    context: 'World Bank data shows one-third of central tax money goes straight to bond lenders before funding one school or clinic.',
    source: 'fallback_india_trend',
    category: 'INDIA_ECONOMY_DEBT',
    isIndiaTopic: true
  },
  {
    topic: 'Skilled Indians and wealthy families leave for foreign passports in record waves',
    context: 'Doctors, coders, and business owners move abroad seeking cleaner air, steady rules, and safer careers for their kids.',
    source: 'fallback_india_trend',
    category: 'INDIA_EDUCATION_MIGRATION',
    isIndiaTopic: true
  },
  {
    topic: 'Indian tech city rents doubled while entry IT starting salaries stayed frozen',
    context: 'Young engineers arriving in Bengaluru or Gurugram spend half their monthly pay on small flats and long traffic jams.',
    source: 'fallback_india_trend',
    category: 'INDIA_CITIES_AIR_WATER',
    isIndiaTopic: true
  },
  {
    topic: 'Over 35% of young Indian kids grow stunted while grain warehouses export harvests',
    context: 'Lack of daily protein and clean water leaves one in three young children under-nourished despite huge rice and wheat exports.',
    source: 'fallback_india_trend',
    category: 'INDIA_HEALTH_FOOD',
    isIndiaTopic: true
  },
  {
    topic: 'Coal still supplies 72% of India power while winter smoke shuts city schools',
    context: 'Coal plants and crop smoke push hazardous northern air up to 15 times safe limits every winter.',
    source: 'fallback_india_trend',
    category: 'INDIA_FARM_ENERGY',
    isIndiaTopic: true
  }
];

/* =========================================================
   SOURCE 5B — DIVERSE MULTI-SECTOR US–CHINA WAR FALLBACKS
========================================================= */

const US_CHINA_EVERGREEN_FALLBACKS = [
  {
    topic: 'One island makes over 90% of advanced chips inside US jets and AI labs',
    context: 'Taiwan builds over 90% of sub-3nm chips so any naval blockade around the island freezes both US weapon lines and global tech.',
    source: 'fallback_uschina_trend',
    category: 'US_CHINA_TAIWAN_CHIPS',
    isIndiaTopic: false,
    isUsChinaWarTopic: true
  },
  {
    topic: 'A $2 million US defense missile is forced to shoot down $2,000 attack drones',
    context: 'Swarm drone math lets cheap mass-produced craft drain expensive warship missile magazines in days.',
    source: 'fallback_uschina_trend',
    category: 'US_CHINA_TECH_MILITARY',
    isIndiaTopic: false,
    isUsChinaWarTopic: true
  },
  {
    topic: 'China holds over 200 times US shipyard capacity to weld new naval hulls',
    context: 'Massive commercial yards build ships at speed while US docks stall on missing welders and decades-old repair backlogs.',
    source: 'fallback_uschina_trend',
    category: 'US_CHINA_SHIPPING_SEA',
    isIndiaTopic: false,
    isUsChinaWarTopic: true
  },
  {
    topic: 'China refines nearly 90% of rare earth magnets hidden inside US missiles',
    context: 'Even fighter jets assembled in American plants depend on Chinese-processed gallium radar chips and permanent magnets.',
    source: 'fallback_uschina_trend',
    category: 'US_CHINA_MINERALS_SUPPLY',
    isIndiaTopic: false,
    isUsChinaWarTopic: true
  },
  {
    topic: 'Tariff hikes on China squeeze US factories buying everyday parts and motors',
    context: 'Raising border taxes often hits US workshops first because routine bolts, sensors, and circuit boards lack domestic substitutes.',
    source: 'fallback_uschina_trend',
    category: 'US_CHINA_TRADE_FINANCE',
    isIndiaTopic: false,
    isUsChinaWarTopic: true
  },
  {
    topic: 'Four-year power transformer waits choke both AI centers and US weapons plants',
    context: 'Grid transformers rely heavily on scarce grain-oriented steel dominated by China and take years to build.',
    source: 'fallback_uschina_trend',
    category: 'US_CHINA_ENERGY_GRID',
    isIndiaTopic: false,
    isUsChinaWarTopic: true
  },
  {
    topic: 'Thin seabed cables carry 98% of Pacific military cloud links and bank wires',
    context: 'Undersea fiber lines run miles deep through contested waters, making silent cable cuts faster than cyber breaches.',
    source: 'fallback_uschina_trend',
    category: 'US_CHINA_CYBER_CABLES',
    isIndiaTopic: false,
    isUsChinaWarTopic: true
  },
  {
    topic: 'Over 75% of base chemicals in US hospital antibiotics trace back to China',
    context: 'A trade freeze or Pacific clash could turn routine hospital infections into sudden supply rations within weeks.',
    source: 'fallback_uschina_trend',
    category: 'US_CHINA_MINERALS_SUPPLY',
    isIndiaTopic: false,
    isUsChinaWarTopic: true
  },
  {
    topic: 'Nearly one-third of US attack submarines sit idle waiting in dry-dock lines',
    context: 'Only four public repair yards handle nuclear vessels, stretching maintenance delays far ahead of active patrol ships.',
    source: 'fallback_uschina_trend',
    category: 'US_CHINA_TECH_MILITARY',
    isIndiaTopic: false,
    isUsChinaWarTopic: true
  },
  {
    topic: 'One-third of world ship trade and 80% of China sea oil cross Malacca',
    context: 'Both US warships and Chinese oil tankers face high-risk narrow sea lanes where mines or blockades freeze fuel quickly.',
    source: 'fallback_uschina_trend',
    category: 'US_CHINA_SHIPPING_SEA',
    isIndiaTopic: false,
    isUsChinaWarTopic: true
  },
  {
    topic: 'China produces over 80% of LFP battery cells powering battlefield drones',
    context: 'Affordable portable battery chemistry controls how long cheap scout drones fly and stay silent near front lines.',
    source: 'fallback_uschina_trend',
    category: 'US_CHINA_ENERGY_GRID',
    isIndiaTopic: false,
    isUsChinaWarTopic: true
  },
  {
    topic: 'Blind GPS satellite jamming changes Pacific war math before a missile launches',
    context: 'Space satellites guiding long-range ships and smart bombs face cheap ground jammers and blinding lasers early in any clash.',
    source: 'fallback_uschina_trend',
    category: 'US_CHINA_CYBER_CABLES',
    isIndiaTopic: false,
    isUsChinaWarTopic: true
  }
];

/* =========================================================
   SOURCE 5C — DIVERSE 7-WAR GLOBAL ONGOING CONFLICTS FALLBACKS
========================================================= */

const GLOBAL_WARS_EVERGREEN_FALLBACKS = [
  {
    topic: 'Red Sea Houthi attacks force ships around Africa and raise bread prices in poor homes',
    context: 'Over 60% of Suez container traffic detours weeks around Africa, lifting global shipping bills while Yemeni families wait on stalled ports.',
    source: 'fallback_global_wars',
    category: 'WAR_YEMEN_RED_SEA',
    isIndiaTopic: false,
    isUsChinaWarTopic: false,
    isGlobalWarsTopic: true
  },
  {
    topic: 'Inside Yemen 18 million people need daily help while Red Sea strikes dominate headlines',
    context: 'Rival zones, unpaid port workers, and power cuts split local food supply even when regional maritime news slows down.',
    source: 'fallback_global_wars',
    category: 'WAR_YEMEN_RED_SEA',
    isIndiaTopic: false,
    isUsChinaWarTopic: false,
    isGlobalWarsTopic: true
  },
  {
    topic: 'Sudan Army vs RSF fighting turns rich farm fields into empty hunger zones',
    context: 'More than 11 million people fled home and over 25 million face severe hunger as artillery blocks harvest roads.',
    source: 'fallback_global_wars',
    category: 'WAR_SUDAN_CIVIL_WAR',
    isIndiaTopic: false,
    isUsChinaWarTopic: false,
    isGlobalWarsTopic: true
  },
  {
    topic: 'Almost four in five clinics across Sudan conflict cities stopped working under shelling',
    context: 'Doctors treat mothers and wounded children with flashlights and scarce clean water while supply trucks wait at checkpoints.',
    source: 'fallback_global_wars',
    category: 'WAR_SUDAN_CIVIL_WAR',
    isIndiaTopic: false,
    isUsChinaWarTopic: false,
    isGlobalWarsTopic: true
  },
  {
    topic: 'Continuing Israel vs Hezbollah strikes leave southern Lebanon farm families stuck away from home',
    context: 'Even fragile pauses leave olive groves unpicked, schools shut, and thousands sleeping in crowded town shelters.',
    source: 'fallback_global_wars',
    category: 'WAR_ISRAEL_LEBANON',
    isIndiaTopic: false,
    isUsChinaWarTopic: false,
    isGlobalWarsTopic: true
  },
  {
    topic: 'Empty village schools and dark shops show the daily human toll along Lebanon border towns',
    context: 'Families wait months for safe power lines and cleared roads before returning to repair shattered roofs.',
    source: 'fallback_global_wars',
    category: 'WAR_ISRAEL_LEBANON',
    isIndiaTopic: false,
    isUsChinaWarTopic: false,
    isGlobalWarsTopic: true
  },
  {
    topic: 'Myanmar resistance groups gain rural roads while military airstrikes keep 3.5 million fleeing',
    context: 'Daytime bombing raids force farm families into forest shelters while broken highways cut off cheap rice and medicine.',
    source: 'fallback_global_wars',
    category: 'WAR_MYANMAR_CIVIL_WAR',
    isIndiaTopic: false,
    isUsChinaWarTopic: false,
    isGlobalWarsTopic: true
  },
  {
    topic: 'Forced military drafts push young Myanmar workers out of towns at night',
    context: 'Families send teenagers across border paths in fear while aging parents stay behind to guard empty shops.',
    source: 'fallback_global_wars',
    category: 'WAR_MYANMAR_CIVIL_WAR',
    isIndiaTopic: false,
    isUsChinaWarTopic: false,
    isGlobalWarsTopic: true
  },
  {
    topic: 'Renewed DR Congo fighting leaves 7 million displaced inside muddy eastern camps',
    context: 'Families fleeing rebel advances around Goma and Kivu share torn plastic sheets and walk miles past armed checkpoints for water.',
    source: 'fallback_global_wars',
    category: 'WAR_DR_CONGO',
    isIndiaTopic: false,
    isUsChinaWarTopic: false,
    isGlobalWarsTopic: true
  },
  {
    topic: 'World phones rely on DR Congo mines while nearby families dodge renewed rebel gunfire',
    context: 'Miners dig cobalt and coltan beside front lines so kids can eat, even as armed taxes fuel fresh clashes.',
    source: 'fallback_global_wars',
    category: 'WAR_DR_CONGO',
    isIndiaTopic: false,
    isUsChinaWarTopic: false,
    isGlobalWarsTopic: true
  },
  {
    topic: 'Renewed Ethiopia–Tigray tensions leave over a million displaced families stuck between camps',
    context: 'Unfinished peace steps, blocked roads, and unpaid school teachers make daily recovery feel fragile across northern towns.',
    source: 'fallback_global_wars',
    category: 'WAR_ETHIOPIA_TIGRAY',
    isIndiaTopic: false,
    isUsChinaWarTopic: false,
    isGlobalWarsTopic: true
  },
  {
    topic: 'Quiet clinic shortages in northern Ethiopia hurt mothers long after global cameras leave',
    context: 'Renewed hostilities threaten grain trucks and basic hospital medicine for families trying to rebuild after war.',
    source: 'fallback_global_wars',
    category: 'WAR_ETHIOPIA_TIGRAY',
    isIndiaTopic: false,
    isUsChinaWarTopic: false,
    isGlobalWarsTopic: true
  },
  {
    topic: 'Pakistan–Afghanistan border clashes shut Torkham and strand medicine and fresh fruit trucks',
    context: 'Cross-border fire and security gates freeze daily jobs on both sides while sick travelers wait miles from clinics.',
    source: 'fallback_global_wars',
    category: 'WAR_PAKISTAN_AFGHANISTAN',
    isIndiaTopic: false,
    isUsChinaWarTopic: false,
    isGlobalWarsTopic: true
  },
  {
    topic: 'Cross-border militant raids and curfews disrupt school exams and small frontier shops',
    context: 'Ordinary families along Pakistan–Afghanistan border valleys carry heavy daily stress between security sweeps and closed roads.',
    source: 'fallback_global_wars',
    category: 'WAR_PAKISTAN_AFGHANISTAN',
    isIndiaTopic: false,
    isUsChinaWarTopic: false,
    isGlobalWarsTopic: true
  }
];

/* =========================================================
   DIVERSITY, INTERLEAVING & SELECTION LOGIC (PURE)
========================================================= */

function significantWords(text = '') {
  return normalizeText(text)
    .split(/\s+/)
    .filter(
      w =>
        w.length >= 4 &&
        w !== 'india' &&
        w !== 'indian' &&
        w !== 'indians' &&
        w !== 'china' &&
        w !== 'chinese'
    );
}

function topicsOverlap(topicA = '', topicB = '') {
  const normA = normalizeText(topicA);
  const normB = normalizeText(topicB);
  if (!normA || !normB) return false;
  if (normA === normB) return true;
  if (normA.slice(0, 42) === normB.slice(0, 42)) return true;

  const wordsA = significantWords(normA);
  const wordsBSet = new Set(significantWords(normB));
  if (wordsA.length === 0 || wordsBSet.size === 0) return false;

  const overlapCount = wordsA.filter(w => wordsBSet.has(w)).length;
  const minLen = Math.min(wordsA.length, wordsBSet.size);
  return overlapCount >= Math.max(2, Math.ceil(minLen * 0.5));
}

/**
 * Deduplicates and round-robin interleaves trends across categories for the active mode
 * so consecutive posts always pick genuinely new topics across fresh sectors.
 */
export function interleaveTrendsByCategory(rawTrends = [], options = {}) {
  const maxItems = Number(options.maxItems) || 24;
  const daySeed = Number.isFinite(options.daySeed)
    ? options.daySeed
    : Math.floor(Date.now() / 86_400_000);

  const inferredSafi =
    options.focusMode === FOCUS_MODES.MUSSAWER_SAFI ||
    rawTrends.some(
      t => t && (
        t.isMussawerSafiTopic === true ||
        String(t.category || '').startsWith('SAFI_')
      )
    );

  const inferredPolitics =
    !inferredSafi && (
      options.focusMode === FOCUS_MODES.INDIAN_POLITICS ||
      rawTrends.some(
        t => t && (
          t.isIndianPoliticsTopic === true ||
          String(t.category || '').startsWith('POLITICS_')
        )
      )
    );

  const inferredGlobalWars =
    !inferredSafi && !inferredPolitics && (
      options.focusMode === FOCUS_MODES.GLOBAL_WARS ||
      rawTrends.some(
        t => t && (
          t.isGlobalWarsTopic === true ||
          String(t.category || '').startsWith('WAR_') ||
          t.category === 'GLOBAL_WARS_DATA'
        )
      )
    );

  const inferredUsChina =
    !inferredSafi && !inferredPolitics && !inferredGlobalWars && (
      options.focusMode === FOCUS_MODES.US_CHINA_WAR ||
      rawTrends.some(t => t && (t.isUsChinaWarTopic === true || String(t.category || '').startsWith('US_CHINA_')))
    );

  const activeCategoryOrder = inferredSafi
    ? SAFI_CATEGORY_ORDER
    : (inferredPolitics
        ? POLITICS_CATEGORY_ORDER
        : (inferredGlobalWars
            ? GLOBAL_WARS_CATEGORY_ORDER
            : (inferredUsChina ? US_CHINA_CATEGORY_ORDER : CATEGORY_ORDER)));
  const dataCategoryKey = inferredSafi
    ? 'SAFI_DATA'
    : (inferredPolitics
        ? 'POLITICS_BASELINE_DATA'
        : (inferredGlobalWars
            ? 'GLOBAL_WARS_DATA'
            : (inferredUsChina ? 'US_CHINA_DATA' : 'INDIA_DATA')));
  const defaultCategoryKey = inferredSafi
    ? 'SAFI_EMPIRE_GEOPOLITICS'
    : (inferredPolitics
        ? 'POLITICS_PUBLIC_REACTION'
        : (inferredGlobalWars
            ? 'WAR_SUDAN_CIVIL_WAR'
            : (inferredUsChina ? 'US_CHINA_TECH_MILITARY' : 'INDIA_ECONOMY_DEBT')));

  const deduped = [];
  for (const raw of rawTrends) {
    if (!raw || typeof raw.topic !== 'string' || raw.topic.trim().length < 10) continue;
    // Skip explicitly unverified political stories
    if (inferredPolitics && raw.isVerified === false) continue;

    const topic = raw.topic.trim();
    if (deduped.some(existing => topicsOverlap(existing.topic, topic))) {
      continue;
    }
    const category = raw.category || (inferredSafi
      ? classifyMussawerBeat(topic, raw.context || '')
      : (inferredPolitics
          ? classifyPoliticalBeat(topic, raw.context || '')
          : (inferredGlobalWars
              ? classifyGlobalWarCategory(topic, raw.context || '')
              : (inferredUsChina
                  ? classifyUsChinaCategory(topic, raw.context || '')
                  : classifyTrendCategory(topic, raw.context || '')))));

    deduped.push({
      ...raw,
      topic,
      category,
      isIndiaTopic: raw.isIndiaTopic !== undefined ? Boolean(raw.isIndiaTopic) : (!inferredUsChina && !inferredGlobalWars && !inferredPolitics && !inferredSafi),
      isUsChinaWarTopic: raw.isUsChinaWarTopic !== undefined ? Boolean(raw.isUsChinaWarTopic) : inferredUsChina,
      isGlobalWarsTopic: raw.isGlobalWarsTopic !== undefined ? Boolean(raw.isGlobalWarsTopic) : inferredGlobalWars,
      isIndianPoliticsTopic: raw.isIndianPoliticsTopic !== undefined ? Boolean(raw.isIndianPoliticsTopic) : inferredPolitics,
      isMussawerSafiTopic: raw.isMussawerSafiTopic !== undefined ? Boolean(raw.isMussawerSafiTopic) : inferredSafi
    });
  }

  const buckets = new Map();
  for (const item of deduped) {
    const key = item.category || defaultCategoryKey;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(item);
  }

  const baseOrder = [...activeCategoryOrder, ...Array.from(buckets.keys()).filter(k => !activeCategoryOrder.includes(k))];
  const liveOrder = baseOrder.filter(k => buckets.has(k));
  if (liveOrder.length === 0) return [];

  const rot = daySeed % liveOrder.length;
  const rotatedKeys = [...liveOrder.slice(rot), ...liveOrder.slice(0, rot)];

  // Live daily news/trends always interleave ahead of slower static data bank
  const orderedKeys = [
    ...rotatedKeys.filter(k => k !== dataCategoryKey),
    ...rotatedKeys.filter(k => k === dataCategoryKey)
  ];

  const interleaved = [];
  let added = true;
  while (added && interleaved.length < maxItems) {
    added = false;
    for (const k of orderedKeys) {
      const list = buckets.get(k);
      if (list && list.length > 0) {
        interleaved.push(list.shift());
        added = true;
        if (interleaved.length >= maxItems) break;
      }
    }
  }

  return interleaved;
}

/**
 * Pure selector picking ONE genuinely unused trending topic while actively
 * rotating away from recent topics, seed topics, and recently posted categories.
 */
export function selectBestUnusedTrend(trends = [], usedTopics = [], options = {}) {
  const avoidTopics = Array.isArray(options.avoidTopics) ? options.avoidTopics : [];
  const recentCategories = Array.isArray(options.recentCategories) ? options.recentCategories : [];
  const checkHistoryStore = options.checkHistoryStore !== false;
  const rotationOffset = Number(options.rotationOffset) || 0;

  const combinedUsed = Array.from(new Set([
    ...usedTopics,
    ...avoidTopics
  ].filter(Boolean)));

  const isTopicUsed = (candidateTopic) => {
    if (!candidateTopic) return true;
    if (checkHistoryStore && historyStore.hasSeenTopic(candidateTopic)) return true;
    return combinedUsed.some(u => topicsOverlap(candidateTopic, u));
  };

  const candidates = trends.filter(t => t && t.topic && !isTopicUsed(t.topic));

  if (candidates.length > 0) {
    const lastCat = recentCategories[0] || '';
    const recentCatsSet = new Set(recentCategories);
    const recentTwoCats = new Set(recentCategories.slice(0, 2));
    const isDataCategory = (cat) =>
      cat === 'INDIA_DATA' || cat === 'US_CHINA_DATA' || cat === 'GLOBAL_WARS_DATA';

    const freshDifferentCategoryLive = candidates.find(t =>
      !String(t.source || '').startsWith('fallback_') &&
      !isDataCategory(t.category) &&
      !recentCatsSet.has(t.category)
    );
    if (freshDifferentCategoryLive) return freshDifferentCategoryLive;

    const freshFullCycleNonData = candidates.find(t =>
      !isDataCategory(t.category) &&
      !recentCatsSet.has(t.category)
    );
    if (freshFullCycleNonData) return freshFullCycleNonData;

    const freshDifferentCategoryNonData = candidates.find(t =>
      !isDataCategory(t.category) &&
      !recentTwoCats.has(t.category)
    );
    if (freshDifferentCategoryNonData) return freshDifferentCategoryNonData;

    const freshDifferentCategory = candidates.find(t =>
      !recentTwoCats.has(t.category)
    );
    if (freshDifferentCategory) return freshDifferentCategory;

    const notLastCategory = candidates.find(t => t.category !== lastCat);
    if (notLastCategory) return notLastCategory;

    return candidates[0];
  }

  const nonAvoided = trends.filter(t => t && t.topic && !avoidTopics.some(a => topicsOverlap(t.topic, a)));
  if (nonAvoided.length > 0) {
    return nonAvoided[rotationOffset % nonAvoided.length];
  }

  return trends[rotationOffset % Math.max(1, trends.length)] || null;
}

/* =========================================================
   MAIN EXPORTS — getTrendingTopics & pickUnusedTrendingTopic
========================================================= */

/**
 * Returns a fresh, diverse array of today's trending topics for the active mode (INDIA or US_CHINA_WAR).
 */
export async function getTrendingTopics(forceRefresh = false, options = {}) {
  const activeFocusMode = botSettings.normalizeFocusMode(options.focusMode) || botSettings.getFocusMode();

  if (!forceRefresh) {
    const cached = readCache(activeFocusMode);
    if (cached) {
      console.log(`[TrendFetcher] Using today's cached ${activeFocusMode} trends (${cached.trends.length} topics, date ${cached.fetchedDate})`);
      return cached.trends;
    }
  }

  const recentUsed = historyStore.getRecentSeedTopics(25);

  if (activeFocusMode === FOCUS_MODES.MUSSAWER_SAFI) {
    console.log('[TrendFetcher] Researching @MussawerSafi style narrative & IR beats...');
    let snapshot = null;
    try {
      snapshot = await getLiveMussawerBeatsSnapshot(forceRefresh);
    } catch (e) {
      console.warn(`[TrendFetcher] @MussawerSafi beats warning: ${e.message}`);
    }

    const liveTopics = Array.isArray(snapshot?.liveTopics) ? snapshot.liveTopics : [];
    const combined = [...liveTopics, ...MUSSAWER_SAFI_EVERGREEN_TOPICS];
    const final = interleaveTrendsByCategory(combined, {
      maxItems: 24,
      focusMode: FOCUS_MODES.MUSSAWER_SAFI
    });

    if (final.length > 0) {
      writeCache(final, FOCUS_MODES.MUSSAWER_SAFI);
      console.log(`[TrendFetcher] ✓ Prepared ${final.length} @MussawerSafi narrative topics (${liveTopics.length} live signals)`);
    }

    return final.length > 0 ? final : MUSSAWER_SAFI_EVERGREEN_TOPICS.slice(0, 8);
  }

  if (activeFocusMode === FOCUS_MODES.INDIAN_POLITICS) {
    console.log('[TrendFetcher] Researching multi-source verified Indian political news across 10 beats...');
    let snapshot = null;
    try {
      snapshot = await getLivePoliticalSnapshot(forceRefresh);
    } catch (e) {
      console.warn(`[TrendFetcher] Political snapshot warning: ${e.message}`);
    }

    const verifiedTopics = buildPoliticsTopicsFromVerifiedStories(snapshot);
    const final = interleaveTrendsByCategory(verifiedTopics, {
      maxItems: 24,
      focusMode: FOCUS_MODES.INDIAN_POLITICS
    });

    if (final.length > 0) {
      writeCache(final, FOCUS_MODES.INDIAN_POLITICS);
      console.log(
        `[TrendFetcher] ✓ Prepared ${final.length} verified Indian politics stories (skipped ${snapshot?.liveSkippedUnverifiedCount || 0} unverified live items)`
      );
    }

    return final.length > 0 ? final : verifiedTopics.slice(0, 10);
  }

  if (activeFocusMode === FOCUS_MODES.GLOBAL_WARS) {
    console.log('[TrendFetcher] Fetching fresh daily conflict-monitor updates across 7 ongoing wars...');
    const [dailyRssRes, aiTrendsRes, warSnapshotRes] = await Promise.allSettled([
      fetchGlobalWarsCategoryTrends(),
      fetchGlobalWarsAITrends(recentUsed),
      getLiveGlobalWarsSnapshot(forceRefresh)
    ]);

    const liveTrends = [];
    if (dailyRssRes.status === 'fulfilled' && Array.isArray(dailyRssRes.value)) {
      liveTrends.push(...dailyRssRes.value);
    }
    if (aiTrendsRes.status === 'fulfilled' && Array.isArray(aiTrendsRes.value)) {
      liveTrends.push(...aiTrendsRes.value);
    }

    const dataTrends = [];
    if (warSnapshotRes.status === 'fulfilled' && warSnapshotRes.value) {
      try {
        dataTrends.push(...buildGlobalWarsDataTopics(warSnapshotRes.value));
      } catch (e) {
        console.warn(`[TrendFetcher] Global Wars data topic warning: ${e.message}`);
      }
    }

    const combined = [
      ...liveTrends,
      ...GLOBAL_WARS_EVERGREEN_FALLBACKS,
      ...dataTrends
    ];

    const final = interleaveTrendsByCategory(combined, {
      maxItems: 28,
      focusMode: FOCUS_MODES.GLOBAL_WARS
    });

    if (final.length > 0) {
      writeCache(final, FOCUS_MODES.GLOBAL_WARS);
      console.log(`[TrendFetcher] ✓ Prepared ${final.length} diverse Global Wars topics (${liveTrends.length} live signals)`);
    }

    return final.length > 0 ? final : GLOBAL_WARS_EVERGREEN_FALLBACKS.slice(0, 7);
  }

  if (activeFocusMode === FOCUS_MODES.US_CHINA_WAR) {
    console.log('[TrendFetcher] Fetching fresh daily US–China War trends across live sources...');
    const [googleTrendsRes, dailyRssRes, aiTrendsRes, usChinaSnapshotRes] = await Promise.allSettled([
      fetchUsChinaGoogleTrendsDaily(),
      fetchUsChinaCategoryTrends(),
      fetchUsChinaAITrends(recentUsed),
      getLiveUsChinaFactsSnapshot(forceRefresh)
    ]);

    const liveTrends = [];
    if (googleTrendsRes.status === 'fulfilled' && Array.isArray(googleTrendsRes.value)) {
      liveTrends.push(...googleTrendsRes.value);
    }
    if (dailyRssRes.status === 'fulfilled' && Array.isArray(dailyRssRes.value)) {
      liveTrends.push(...dailyRssRes.value);
    }
    if (aiTrendsRes.status === 'fulfilled' && Array.isArray(aiTrendsRes.value)) {
      liveTrends.push(...aiTrendsRes.value);
    }

    const dataTrends = [];
    if (usChinaSnapshotRes.status === 'fulfilled' && usChinaSnapshotRes.value) {
      try {
        dataTrends.push(...buildUsChinaDataTopics(usChinaSnapshotRes.value));
      } catch (e) {
        console.warn(`[TrendFetcher] US–China data topic warning: ${e.message}`);
      }
    }

    const combined = [
      ...liveTrends,
      ...dataTrends,
      ...US_CHINA_EVERGREEN_FALLBACKS
    ];

    const final = interleaveTrendsByCategory(combined, {
      maxItems: 24,
      focusMode: FOCUS_MODES.US_CHINA_WAR
    });

    if (final.length > 0) {
      writeCache(final, FOCUS_MODES.US_CHINA_WAR);
      console.log(`[TrendFetcher] ✓ Prepared ${final.length} diverse US–China War topics (${liveTrends.length} live signals)`);
    }

    return final.length > 0 ? final : US_CHINA_EVERGREEN_FALLBACKS.slice(0, 8);
  }

  console.log('[TopicDiscovery] Fetching fresh India stories across 12 editorial categories...');

  const [googleTrendsRes, dailyRssRes, aiTrendsRes] = await Promise.allSettled([
    fetchGoogleTrendsDaily(),
    fetchDailyCategoryTrends(),
    fetchAITrends(recentUsed)
  ]);

  const liveTrends = [];
  if (googleTrendsRes.status === 'fulfilled' && Array.isArray(googleTrendsRes.value)) {
    liveTrends.push(...googleTrendsRes.value);
  }
  if (dailyRssRes.status === 'fulfilled' && Array.isArray(dailyRssRes.value)) {
    liveTrends.push(...dailyRssRes.value);
  }
  if (aiTrendsRes.status === 'fulfilled' && Array.isArray(aiTrendsRes.value)) {
    liveTrends.push(...aiTrendsRes.value);
  }

  const verifiedLive = deduplicateHeadlineCandidates(liveTrends).filter(item => {
    const rel = validateIndiaRelevance(item);
    if (!rel.isRelevant) return false;
    if (historyStore.isPermanentlyExcluded(item.topic)) return false;
    return true;
  });

  const evergreenCandidates = EVERGREEN_TOPIC_SEEDS
    .filter(seed => !historyStore.isPermanentlyExcluded(seed.topic))
    .map(seed => ({
      topic: seed.topic,
      context: `In-depth India ${seed.editorialFormat.toLowerCase().replace(/_/g, ' ')} (${INDIA_CATEGORIES[seed.category]?.label || seed.category})`,
      source: 'india_evergreen_editorial',
      category: seed.category,
      subcategory: seed.subcategory,
      editorialFormat: seed.editorialFormat,
      researchQuery: seed.researchQuery,
      isEvergreenSeed: true,
      isIndiaTopic: true
    }));

  const combined = [
    ...verifiedLive,
    ...evergreenCandidates
  ];

  const final = interleaveTrendsByCategory(combined, {
    maxItems: 24,
    focusMode: FOCUS_MODES.INDIA
  });

  if (final.length > 0) {
    writeCache(final, FOCUS_MODES.INDIA);
    console.log(`[TopicDiscovery] ✓ Prepared ${final.length} verified, diverse India topics (${verifiedLive.length} live signals across 12 categories)`);
  }

  return final.length > 0 ? final : evergreenCandidates.slice(0, 8);
}

/**
 * Picks ONE unused trending topic from today's mode list, rotating categories and
 * auto-refreshing if all cached topics have been used.
 */
export async function pickUnusedTrendingTopic(usedTopics = [], forceRefresh = false, options = {}) {
  const activeFocusMode = botSettings.normalizeFocusMode(options.focusMode) || botSettings.getFocusMode();
  const isSafiMode = activeFocusMode === FOCUS_MODES.MUSSAWER_SAFI;
  const isIndianPolitics = activeFocusMode === FOCUS_MODES.INDIAN_POLITICS;
  const isUsChina = activeFocusMode === FOCUS_MODES.US_CHINA_WAR;
  const isGlobalWars = activeFocusMode === FOCUS_MODES.GLOBAL_WARS;
  const indiaEvergreenPool = EVERGREEN_TOPIC_SEEDS.map(seed => ({
    topic: seed.topic,
    context: `In-depth India ${seed.editorialFormat.toLowerCase().replace(/_/g, ' ')}`,
    source: 'india_evergreen_editorial',
    category: seed.category,
    subcategory: seed.subcategory,
    editorialFormat: seed.editorialFormat,
    researchQuery: seed.researchQuery,
    isEvergreenSeed: true,
    isIndiaTopic: true
  }));
  const fallbacks = isSafiMode
    ? MUSSAWER_SAFI_EVERGREEN_TOPICS
    : (isIndianPolitics
        ? buildPoliticsTopicsFromVerifiedStories(null)
        : (isGlobalWars
            ? GLOBAL_WARS_EVERGREEN_FALLBACKS
            : (isUsChina ? US_CHINA_EVERGREEN_FALLBACKS : indiaEvergreenPool)));

  const trends = await getTrendingTopics(forceRefresh, { focusMode: activeFocusMode });
  const recentSeedHistory = historyStore.getRecentSeedTopics(40);
  const recentCategories = Array.isArray(options.recentCategories)
    ? options.recentCategories
    : historyStore.getRecentCategories(isIndianPolitics ? 7 : (isGlobalWars || isSafiMode ? 6 : 3));
  const avoidTopics = Array.isArray(options.avoidTopics) ? options.avoidTopics : [];

  const allUsed = Array.from(new Set([
    ...usedTopics,
    ...recentSeedHistory
  ]));

  const hasUnusedInList = trends.some(t =>
    t && t.topic &&
    !historyStore.hasSeenTopic(t.topic) &&
    !allUsed.some(u => topicsOverlap(t.topic, u)) &&
    !avoidTopics.some(a => topicsOverlap(t.topic, a))
  );

  if (!hasUnusedInList && !forceRefresh) {
    console.log(`[TrendFetcher] All cached ${activeFocusMode} trends have been covered. Refreshing fresh topics...`);
    return pickUnusedTrendingTopic(usedTopics, true, options);
  }

  const selected = selectBestUnusedTrend(
    [...trends, ...fallbacks],
    allUsed,
    {
      avoidTopics,
      recentCategories,
      rotationOffset: historyStore.posts.length + (Number(options.attempt) || 0)
    }
  );

  const chosen = selected || fallbacks[historyStore.posts.length % fallbacks.length];
  const fallbackCat = isSafiMode
    ? 'SAFI_MEDIA_PROPAGANDA'
    : (isIndianPolitics
        ? 'POLITICS_MODI_GOVT'
        : (isGlobalWars
            ? 'WAR_SUDAN_CIVIL_WAR'
            : (isUsChina ? 'US_CHINA_TECH_MILITARY' : 'INDIA_ECONOMY_DEBT')));
  console.log(`[TrendFetcher] Selected ${activeFocusMode} trend [${chosen.category || fallbackCat}]: "${chosen.topic}" (source: ${chosen.source})`);
  return chosen;
}

/**
 * Formats today's diverse trending topics for WhatsApp, matching the active mode.
 */
export function formatTrendsForWhatsApp(trends, focusMode = null, options = {}) {
  if (!trends || trends.length === 0) return '⚠️ No trending topics available right now.';
  const isSafiMode =
    focusMode === FOCUS_MODES.MUSSAWER_SAFI ||
    (!focusMode && (trends.some(t => t?.isMussawerSafiTopic) || botSettings.isMussawerSafiMode()));
  const isIndianPolitics =
    !isSafiMode && (
      focusMode === FOCUS_MODES.INDIAN_POLITICS ||
      (!focusMode && (trends.some(t => t?.isIndianPoliticsTopic) || botSettings.isIndianPoliticsMode()))
    );
  const isGlobalWars =
    !isSafiMode && !isIndianPolitics && (
      focusMode === FOCUS_MODES.GLOBAL_WARS ||
      (!focusMode && (trends.some(t => t?.isGlobalWarsTopic) || botSettings.isGlobalWarsMode()))
    );
  const isUsChina =
    !isSafiMode && !isIndianPolitics && !isGlobalWars && (
      focusMode === FOCUS_MODES.US_CHINA_WAR ||
      (!focusMode && (trends.some(t => t?.isUsChinaWarTopic) || botSettings.isUsChinaWarMode()))
    );

  const header = isSafiMode
    ? `📈 *Today's @MussawerSafi Beats — Narrative & IR Angles*\n`
    : (isIndianPolitics
        ? `📈 *Today's Indian Politics — Verified Multi-Source Stories*\n`
        : (isGlobalWars
            ? `📈 *Today's 7 Ongoing Wars — Conflict Monitor & Human Updates*\n`
            : (isUsChina
                ? `📈 *Today's US–China War & Rivalry Trending Topics — Fresh Mix*\n`
                : `📈 *Today's India Trending Topics — Fresh Mix*\n`)));

  const lines = [header];
  trends.slice(0, 8).forEach((t, i) => {
    const label = CATEGORY_LABELS[t.category] || (isSafiMode ? '@MussawerSafi Beat' : (isIndianPolitics ? 'Indian Politics' : (isGlobalWars ? 'Ongoing War' : (isUsChina ? 'US–China War' : 'India Trend'))));
    const verifiedBadge = isIndianPolitics && t.credibleSourceCount
      ? ` [${t.credibleSourceCount} sources]`
      : '';
    lines.push(`*T${i + 1}. [${label}]* ${t.topic}${verifiedBadge}`);
    if (t.context) lines.push(`   _${t.context.slice(0, 100)}${t.context.length > 100 ? '...' : ''}_`);
    lines.push('');
  });

  if (options && options.fromReview) {
    lines.push(`_Pending post paused. Reply *0* to return to your pending post review, *T1*–*T8* to switch to a trend above, or *menu* for Main Menu._`);
  } else {
    lines.push(`_Reply *1* to generate a post, *T1*–*T8* to pick a trend above, *3* for a custom topic, or *4* for Bot Settings._`);
  }
  return lines.join('\n');
}

/* =========================================================
   CUSTOM TOPIC LIVE TREND SIGNALS (GLOBAL / TOPIC-SPECIFIC)
========================================================= */

const INDIA_OR_PAKISTAN_NOISE_REGEX = /\b(india|indian|indians|pakistan|pakistani|pakistanis)\b/i;

export async function fetchCustomTopicTrends(topic = '', options = {}) {
  const cleanTopic = String(topic || '').replace(/\s+/g, ' ').trim();
  if (!cleanTopic) return [];

  const excludeRegionalNoise = options.excludeRegionalNoise !== false && !INDIA_OR_PAKISTAN_NOISE_REGEX.test(cleanTopic);
  const timeoutMs = Number(options.timeoutMs) || 4500;

  try {
    const query = `${cleanTopic} trends OR bottleneck OR shift OR paradox when:14d`;
    const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`;
    const xml = await fetchUrl(url, timeoutMs);
    const items = xml.match(/<item>[\s\S]*?<\/item>/g) || [];
    const results = [];
    const seen = new Set();

    for (const item of items.slice(0, 14)) {
      const rawTitle = (item.match(/<title><!\[CDATA\[(.*?)\]\]><\/title>/) || item.match(/<title>([\s\S]*?)<\/title>/))?.[1];
      if (!rawTitle) continue;

      const { cleanTitle, publisher } = cleanRssHeadline(rawTitle);

      if (cleanTitle.length < 18) continue;
      if (NOISE_AND_NEWS_CEREMONY_PATTERN.test(cleanTitle)) continue;
      if (excludeRegionalNoise && INDIA_OR_PAKISTAN_NOISE_REGEX.test(cleanTitle)) continue;

      const dedupKey = cleanTitle.toLowerCase().slice(0, 48);
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);

      results.push({
        title: cleanTitle,
        publisher,
        source: 'custom_topic_live_rss'
      });

      if (results.length >= 5) break;
    }

    return results;
  } catch (err) {
    console.warn(`[TrendFetcher] Custom topic live trend lookup skipped (${cleanTopic}): ${err.message}`);
    return [];
  }
}

export function formatCustomTrendsBrief(topic = '', items = []) {
  if (!Array.isArray(items) || items.length === 0) return '';
  const cleanTopic = String(topic || '').trim();
  const lines = items.slice(0, 5).map(it => `- ${it.title}${it.publisher ? ` (${it.publisher})` : ''}`);
  return `LIVE TRENDS RIGHT NOW AROUND "${cleanTopic}":\n${lines.join('\n')}`;
}
