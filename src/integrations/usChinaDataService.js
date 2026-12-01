/**
 * Live & Verified US–China War / Rivalry Data Integration Service
 *
 * Supplies verified 2025–2026 strategic, supply-chain, and military math facts
 * plus live USD/CNY exchange rates (free public FX APIs, zero API keys required).
 * Mirrors the exact contract of indiaDataService.js so US_CHINA_WAR mode
 * receives rich, accurate, verifiable data briefs on every generation call.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../../data');
const CACHE_FILE = path.join(DATA_DIR, 'us_china_data_cache.json');

const LIVE_TTL_MS = 30 * 60_000; // 30 minutes for live USD/CNY FX

export const US_CHINA_FACTS = [
  {
    factId: 'taiwan_advanced_chips',
    label: 'World ultra-tiny advanced chips forged in Taiwan',
    formattedValue: 'over 90% of sub-3nm logic chips',
    year: '2025',
    source: 'SIA / Foundry Industry Data',
    category: 'US_CHINA_TAIWAN_CHIPS',
    topicAngle: 'One island makes over 90% of the advanced chips running US jets and AI',
    effect: 'If blockades hit Taiwan factories, no US cloud lab or fighter jet assembly line can replace them for years.',
    keywords: ['taiwan', 'chip', 'chips', 'tsmc', 'semiconductor', 'silicon', 'ai', 'blockade', 'fab']
  },
  {
    factId: 'drone_vs_missile_math',
    label: 'Cost gap between attack drones and interceptor missiles',
    formattedValue: '$2,000 drone vs $2 million missile (1,000x gap)',
    year: '2025',
    source: 'Defense Budget / Naval Analyses',
    category: 'US_CHINA_TECH_MILITARY',
    topicAngle: 'A $2 million US air missile is forced to shoot down $2,000 drones',
    effect: 'Trading luxury missiles for cheap swarms drains defender magazines and factory budgets far faster than waves run dry.',
    keywords: ['drone', 'drones', 'missile', 'missiles', 'swarm', 'interceptor', 'ammo', 'navy', 'defense', 'magazine']
  },
  {
    factId: 'shipbuilding_capacity',
    label: 'China share of world commercial shipbuilding capacity vs US',
    formattedValue: 'over 50% of world output (200x+ US yard capacity)',
    year: '2025',
    source: 'US Naval Intelligence / CSIS',
    category: 'US_CHINA_SHIPPING_SEA',
    topicAngle: 'Chinese shipyards hold over 200 times US capacity to weld new hulls',
    effect: 'Civilian mega-yards let China replace damaged ships at speed while American docks stall on decades-old labor shortages.',
    keywords: ['ship', 'ships', 'shipyard', 'shipbuilding', 'navy', 'hull', 'fleet', 'warship', 'submarine', 'dock']
  },
  {
    factId: 'rare_earth_refining',
    label: 'China share of global rare earth and magnet processing',
    formattedValue: '85% to 90% of refined magnets and gallium',
    year: '2025',
    source: 'IEA / USGS Critical Minerals',
    category: 'US_CHINA_MINERALS_SUPPLY',
    topicAngle: 'China refines nearly 90% of rare earth metals hidden inside US missiles',
    effect: 'Even weapons built in Texas still depend on refined Chinese magnets, gallium radars, and night-vision metals.',
    keywords: ['rare earth', 'mineral', 'minerals', 'magnet', 'magnets', 'gallium', 'germanium', 'jet', 'radar', 'export ban']
  },
  {
    factId: 'malacca_chokepoint',
    label: 'World maritime cargo crossing the South China Sea and Malacca',
    formattedValue: '~$3.4 trillion/year (one-third of sea trade, ~80% of China sea oil)',
    year: '2025',
    source: 'CSIS ChinaPower / UNCTAD',
    category: 'US_CHINA_SHIPPING_SEA',
    topicAngle: 'One-third of world ship trade and 80% of China sea oil pass narrow Asian straits',
    effect: 'A single naval blockade or mine scare in the Malacca or Taiwan lanes freezes fuel tankers and factory parts worldwide.',
    keywords: ['malacca', 'strait', 'south china sea', 'shipping', 'cargo', 'tanker', 'oil', 'blockade', 'trade route']
  },
  {
    factId: 'undersea_cable_chokepoint',
    label: 'Global internet and bank messages carried by seabed fiber cables',
    formattedValue: '95% to 99% of intercontinental data',
    year: '2025',
    source: 'TeleGeography / Maritime Security Reports',
    category: 'US_CHINA_CYBER_CABLES',
    topicAngle: 'Thin seabed cables carry 98% of trans-Pacific bank and military links',
    effect: 'Cutting a few garden-hose cables deep in contested waters can blind cloud traffic and payment wires faster than missiles.',
    keywords: ['cable', 'cables', 'undersea', 'internet', 'cyber', 'cloud', 'bank', 'data', 'pacific', 'seabed']
  },
  {
    factId: 'power_grid_war_surge',
    label: 'High-voltage power transformer wait time and Chinese steel supply',
    formattedValue: '3 to 4 year delivery backlogs',
    year: '2025',
    source: 'US DOE / Grid Supply Assessments',
    category: 'US_CHINA_ENERGY_GRID',
    topicAngle: 'Four-year power transformer waits throttle US war plants and AI grids',
    effect: 'Factories and cyber hackers target transformers because replacements take years to wind using rare electrical steel.',
    keywords: ['grid', 'power', 'transformer', 'transformers', 'steel', 'blackout', 'electric', 'energy', 'factory']
  },
  {
    factId: 'pharma_api_reliance',
    label: 'Share of base chemical ingredients for US essential drugs made in China/Asia',
    formattedValue: 'over 75% to 80% of key antibiotic and pain drug inputs',
    year: '2025',
    source: 'USP / Congressional Supply Chain Reviews',
    category: 'US_CHINA_MINERALS_SUPPLY',
    topicAngle: 'Over 75% of base ingredients in US hospital antibiotics trace to China',
    effect: 'Even if factories wrap pills at home, export freezes during wartime could ration routine infections and pain care in weeks.',
    keywords: ['medicine', 'medicines', 'drug', 'drugs', 'antibiotic', 'pharma', 'hospital', 'chemical', 'pill']
  },
  {
    factId: 'us_ship_repair_backlog',
    label: 'US attack submarines stuck idle waiting in shipyard repair queues',
    formattedValue: 'nearly 1 in 3 attack subs awaiting maintenance',
    year: '2025',
    source: 'GAO / Congressional Research Service',
    category: 'US_CHINA_TECH_MILITARY',
    topicAngle: 'Nearly one-third of US attack submarines sit idle in dry-dock queues',
    effect: 'Missing skilled welders and four overloaded public yards mean ships spend years waiting for repairs before reaching the Pacific.',
    keywords: ['submarine', 'submarines', 'repair', 'dry dock', 'welder', 'navy', 'fleet', 'maintenance']
  },
  {
    factId: 'battery_lfp_share',
    label: 'China share of global LFP batteries and refined lithium chemicals',
    formattedValue: 'over 70% of refined lithium and 80%+ of LFP cells',
    year: '2025',
    source: 'IEA Global Supply Chain Report',
    category: 'US_CHINA_ENERGY_GRID',
    topicAngle: 'China controls over 80% of low-cost battery cells powering small drones',
    effect: 'Every modern battlefield runs on light lithium packs for scout drones, radios, and grid backups that China dominates.',
    keywords: ['battery', 'batteries', 'lithium', 'lfp', 'drone', 'ev', 'energy', 'grid']
  },
  {
    factId: 'munitions_surge_cap',
    label: 'Time and bottleneck to scale artillery shells and solid rocket motors',
    formattedValue: 'multi-year ramp to ~100,000 shells/month (short of high-intensity burn)',
    year: '2025',
    source: 'US Army Industrial Base / CSIS',
    category: 'US_CHINA_TECH_MILITARY',
    topicAngle: 'High-tech missile motors wait on just two domestic explosive chemical lines',
    effect: 'Money alone cannot print missiles overnight when old chemical plants and solid rocket mixers run at 100% capacity.',
    keywords: ['rocket', 'missile', 'shell', 'ammo', 'munitions', 'explosive', 'pentagon', 'factory', 'stockpile']
  },
  {
    factId: 'tariff_treasury_leverage',
    label: 'Tariffs, factory parts pass-through & US–China Treasury holdings',
    formattedValue: 'hundreds of billions in two-way components and ~$760B+ Treasury bonds',
    year: '2025',
    source: 'US Treasury TIC / Trade Data',
    category: 'US_CHINA_TRADE_FINANCE',
    topicAngle: 'Tariff fights hit quiet machine parts US factories still buy from China',
    effect: 'Raising import taxes slows consumer goods yet also squeezes domestic US assembly lines that depend on Chinese screws, sensors, and tooling.',
    keywords: ['tariff', 'tariffs', 'trade', 'treasury', 'debt', 'yuan', 'dollar', 'sanction', 'factory', 'parts']
  }
];

const BASELINE_SNAPSHOT = {
  fetchedAt: '2026-11-21T00:00:00.000Z',
  liveFetchedAt: '2026-11-21T00:00:00.000Z',
  facts: US_CHINA_FACTS,
  exchangeRate: null
};

function readDiskCache() {
  try {
    if (!fs.existsSync(CACHE_FILE)) return null;
    const parsed = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function writeDiskCache(snapshot) {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(CACHE_FILE, JSON.stringify(snapshot, null, 2), 'utf8');
  } catch (e) {
    console.warn('[UsChinaDataService] Cache write warning:', e.message);
  }
}

async function fetchUsdToCnyRate() {
  const endpoints = [
    { url: 'https://open.er-api.com/v6/latest/USD', extract: (d) => d?.rates?.CNY },
    { url: 'https://api.frankfurter.dev/v1/latest?base=USD&symbols=CNY', extract: (d) => d?.rates?.CNY }
  ];

  for (const ep of endpoints) {
    try {
      const res = await fetch(ep.url, { signal: AbortSignal.timeout(5000) });
      if (!res.ok) continue;
      const json = await res.json();
      const rate = Number(ep.extract(json));
      if (Number.isFinite(rate) && rate > 3 && rate < 20) {
        return {
          usdToCny: Number(rate.toFixed(2)),
          fetchedAt: new Date().toISOString(),
          source: ep.url.includes('frankfurter') ? 'ECB / Frankfurter' : 'ExchangeRate-API'
        };
      }
    } catch {
      // try next endpoint
    }
  }
  return null;
}

export async function getLiveUsChinaFactsSnapshot(forceRefresh = false) {
  const existing = readDiskCache();
  const now = Date.now();

  const liveFresh =
    !forceRefresh &&
    existing?.liveFetchedAt &&
    now - new Date(existing.liveFetchedAt).getTime() < LIVE_TTL_MS &&
    Array.isArray(existing.facts) &&
    existing.facts.length > 0;

  if (liveFresh) {
    return existing;
  }

  let exchangeRate = existing?.exchangeRate || null;
  let liveFetchedAt = existing?.liveFetchedAt || new Date().toISOString();

  const fx = await fetchUsdToCnyRate();
  if (fx) {
    exchangeRate = fx;
    liveFetchedAt = new Date().toISOString();
    console.log(`[UsChinaDataService] ✓ Live FX: 1 USD = ¥${fx.usdToCny} CNY`);
  }

  const snapshot = {
    fetchedAt: new Date().toISOString(),
    liveFetchedAt,
    facts: US_CHINA_FACTS,
    exchangeRate
  };

  writeDiskCache(snapshot);
  return snapshot;
}

export function matchRelevantUsChinaFactsForTopic(topic = '', snapshot = BASELINE_SNAPSHOT) {
  const lower = String(topic || '').toLowerCase();
  const matches = [];
  const facts = Array.isArray(snapshot?.facts) ? snapshot.facts : US_CHINA_FACTS;

  for (const fact of facts) {
    const kws = Array.isArray(fact.keywords) ? fact.keywords : [];
    const score = kws.reduce((acc, kw) => (lower.includes(kw) ? acc + 1 : acc), 0);
    if (score > 0) {
      matches.push({
        score,
        text: `${fact.label}: ${fact.formattedValue} (${fact.source}, ${fact.year}) — ${fact.effect}`
      });
    }
  }

  if (
    snapshot?.exchangeRate?.usdToCny &&
    /(yuan|cny|currency|tariff|trade|treasury|dollar|debt|factory|cost)/.test(lower)
  ) {
    matches.push({
      score: 3,
      text: `Live USD/CNY rate: 1 US dollar buys ¥${snapshot.exchangeRate.usdToCny} yuan (${snapshot.exchangeRate.source}), shaping export prices and tariff cushioning.`
    });
  }

  matches.sort((a, b) => b.score - a.score);

  if (matches.length === 0 && facts.length > 0) {
    let hash = 0;
    for (let i = 0; i < lower.length; i++) {
      hash = (hash * 31 + lower.charCodeAt(i)) >>> 0;
    }
    const offset = hash % facts.length;
    const rotated = [...facts.slice(offset), ...facts.slice(0, offset)];
    return rotated
      .slice(0, 4)
      .map((f) => `${f.label}: ${f.formattedValue} (${f.source}, ${f.year}) — ${f.effect}`);
  }

  return matches.slice(0, 4).map((m) => m.text);
}

export function formatUsChinaFactsBrief(topic = '', snapshot = BASELINE_SNAPSHOT) {
  const lines = matchRelevantUsChinaFactsForTopic(topic, snapshot);
  if (snapshot?.exchangeRate?.usdToCny && !lines.some((l) => l.includes('USD/CNY'))) {
    lines.push(`Live yuan rate: 1 USD = ¥${snapshot.exchangeRate.usdToCny} CNY.`);
  }
  return lines.map((l) => `- ${l}`).join('\n');
}

export function buildUsChinaDataTopics(snapshot = BASELINE_SNAPSHOT) {
  const topics = [];
  const facts = Array.isArray(snapshot?.facts) ? snapshot.facts : US_CHINA_FACTS;

  if (snapshot?.exchangeRate?.usdToCny) {
    topics.push({
      topic: `Live yuan rate at ¥${snapshot.exchangeRate.usdToCny} shows how currency shields Chinese factory exports from US tariffs`,
      context: `Live FX sits at 1 USD = ¥${snapshot.exchangeRate.usdToCny} CNY. A cheaper yuan offsets chunks of US tariff hikes while pressuring import prices elsewhere.`,
      source: 'live_fx_us_china',
      category: 'US_CHINA_DATA',
      isIndiaTopic: false,
      isUsChinaWarTopic: true
    });
  }

  for (const f of facts) {
    topics.push({
      topic: f.topicAngle,
      context: `Verified ${f.year} ${f.source} fact: ${f.label} (${f.formattedValue}). Real effect: ${f.effect}`,
      source: 'us_china_data_bank',
      category: 'US_CHINA_DATA',
      subCategory: f.category || 'US_CHINA_DATA',
      isIndiaTopic: false,
      isUsChinaWarTopic: true
    });
  }

  return topics;
}
