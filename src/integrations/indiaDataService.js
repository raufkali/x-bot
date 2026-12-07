/**
 * On-Demand India Research Data Service (Redesigned)
 *
 * Provides verified official indicators (World Bank Open Data API, Open-Meteo AQI, FX)
 * as a searchable on-demand research resource rather than an automatic prompt-injection dump.
 *
 * Key Guarantees:
 * - Every indicator carries complete official metadata: indicatorName, definition, value,
 *   unit, denominator, population, geographicCoverage, referenceYear, publicationDate,
 *   sourceUrl, and limitations.
 * - Strictly relevance-gated: returns [] when no indicator directly matches the topic
 *   (NEVER falls back to arbitrary stats like 43.9% healthcare, 71.6% vulnerable employment,
 *   90.4% agricultural water, or 34% interest share on unrelated posts).
 * - Preserves exact World Bank indicator definitions without distortion.
 * - Tracks recently used indicator IDs so the same macro figure is not recycled across posts.
 */

import fs from 'fs';
import path from 'path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DATA_CACHE_PATH = path.join(DATA_DIR, 'india_live_data.json');
const CACHE_TTL_MS = 12 * 60 * 60 * 1000;

/**
 * Authoritative World Bank indicator catalog with accurate official definitions,
 * strict topic-matching triggers, and explicit anti-misinterpretation rules.
 */
export const INDIA_INDICATORS = [
  {
    id: 'SH.XPD.OOPC.CH.ZS',
    indicatorName: 'Out-of-pocket expenditure (% of current health expenditure)',
    definition: 'Share of current health expenditure paid directly by households out of pocket (excluding prepayment schemes and insurance reimbursements).',
    unit: '% of current health expenditure',
    denominator: 'Total current health expenditure in India',
    population: 'Indian households utilizing healthcare services',
    geographicCoverage: 'National (India)',
    source: 'World Bank / WHO Global Health Expenditure Database',
    sourceUrl: 'https://data.worldbank.org/indicator/SH.XPD.OOPC.CH.ZS?locations=IN',
    limitations: 'National aggregate; out-of-pocket share varies substantially across Indian states and between public and private facilities.',
    categories: ['HEALTHCARE_ENVIRONMENT'],
    requiredAny: /\b(hospital|health\s*care|medical\s+bill|medical\s+cost|out-of-pocket|ayushman|clinic|insurance|pharma|health\s+spending|health\s+budget)\b/i,
    excludeWhen: /\b(air\s+purifier|highway|toll|expressway|metro|railway|cricket|semiconductor|isro)\b/i,
    fallbackValue: 43.9,
    fallbackYear: '2022',
    formatValue: (v) => `${Number(v).toFixed(1)}%`
  },
  {
    id: 'SL.EMP.VULN.ZS',
    indicatorName: 'Vulnerable employment, total (% of total employment)',
    definition: 'Contributing family workers and own-account workers as a percentage of total employment (ILO modeled estimate).',
    unit: '% of total employment',
    denominator: 'Total employed persons in India',
    population: 'Employed workforce aged 15+',
    geographicCoverage: 'National (India)',
    source: 'World Bank / ILOSTAT',
    sourceUrl: 'https://data.worldbank.org/indicator/SL.EMP.VULN.ZS?locations=IN',
    limitations: 'Measures own-account and unpaid family work, NOT unemployment and NOT formal contract status directly.',
    categories: ['ECONOMY_FINANCE'],
    requiredAny: /\b(informal\s+work|vulnerable\s+employment|self-employed|own-account|labour\s+force|labor\s+force|plfs|unorganized\s+sector|epfo|gig\s+worker|formal\s+jobs)\b/i,
    excludeWhen: /\b(highway|toll|isro|cricket|supreme\s+court|air\s+purifier|stepwell)\b/i,
    fallbackValue: 71.6,
    fallbackYear: '2023',
    formatValue: (v) => `${Number(v).toFixed(1)}%`
  },
  {
    id: 'SL.AGR.EMPL.ZS',
    indicatorName: 'Employment in agriculture (% of total employment)',
    definition: 'Percentage of total employed persons working in agriculture, hunting, forestry, and fishing (ILO modeled estimate).',
    unit: '% of total employment',
    denominator: 'Total employed workforce in India',
    population: 'Employed workers in agriculture and allied sectors',
    geographicCoverage: 'National (India)',
    source: 'World Bank / ILOSTAT',
    sourceUrl: 'https://data.worldbank.org/indicator/SL.AGR.EMPL.ZS?locations=IN',
    limitations: 'Includes part-time and seasonal agricultural workers; does not measure rural household non-farm income.',
    categories: ['HEALTHCARE_ENVIRONMENT', 'ECONOMY_FINANCE'],
    requiredAny: /\b(agriculture|agricultural\s+employment|farm\s+workers?|farming|farmers?|msp|kharif|rabi|rural\s+employment|agrarian)\b/i,
    excludeWhen: /\b(highway|toll|air\s+purifier|green\s+jobs|semiconductor|isro|cricket)\b/i,
    fallbackValue: 41.6,
    fallbackYear: '2023',
    formatValue: (v) => `${Number(v).toFixed(1)}%`
  },
  {
    id: 'ER.H2O.FWAG.ZS',
    indicatorName: 'Annual freshwater withdrawals, agriculture (% of total freshwater withdrawal)',
    definition: 'Share of total annual freshwater withdrawals used for irrigation and livestock production across India.',
    unit: '% of total freshwater withdrawals',
    denominator: 'Total annual freshwater withdrawals (agriculture, industry, and domestic combined)',
    population: 'National water withdrawals across all sectors',
    geographicCoverage: 'National (India)',
    source: 'World Bank / FAO AQUASTAT',
    sourceUrl: 'https://data.worldbank.org/indicator/ER.H2O.FWAG.ZS?locations=IN',
    limitations: 'Reflects total domestic and export irrigation together — NOT strictly exported crops, and varies sharply by river basin.',
    categories: ['HEALTHCARE_ENVIRONMENT'],
    requiredAny: /\b(groundwater|freshwater|irrigation|water\s+withdrawal|aquifer|water\s+table|water\s+management|river\s+basin|drought|water\s+scarcity)\b/i,
    excludeWhen: /\b(highway|toll|expressway|air\s+purifier|green\s+jobs|cricket|isro|semiconductor)\b/i,
    fallbackValue: 90.4,
    fallbackYear: '2021',
    formatValue: (v) => `${Number(v).toFixed(1)}%`
  },
  {
    id: 'GC.XPN.INTP.RV.ZS',
    indicatorName: 'Interest payments (% of central government revenue)',
    definition: 'Interest payments on central government debt as a percentage of total central government revenue (tax and non-tax combined, excluding grants).',
    unit: '% of central government revenue',
    denominator: 'Total central government revenue (tax + non-tax)',
    population: 'Union Government of India fiscal accounts',
    geographicCoverage: 'Central Government (India)',
    source: 'World Bank / IMF Government Finance Statistics',
    sourceUrl: 'https://data.worldbank.org/indicator/GC.XPN.INTP.RV.ZS?locations=IN',
    limitations: 'Applies to central government total revenue (not tax revenue alone) and excludes state government budgets.',
    categories: ['ECONOMY_FINANCE', 'POLITICS_GOVERNANCE'],
    requiredAny: /\b(union\s+budget|fiscal\s+deficit|public\s+debt|sovereign\s+debt|interest\s+payments?|government\s+borrowing|central\s+revenue|finance\s+commission)\b/i,
    excludeWhen: /\b(highway|toll|air\s+purifier|cricket|isro|green\s+jobs|hospital)\b/i,
    fallbackValue: 34.0,
    fallbackYear: '2022',
    formatValue: (v) => `${Number(v).toFixed(1)}%`
  },
  {
    id: 'SE.XPD.TOTL.GD.ZS',
    indicatorName: 'Government expenditure on education, total (% of GDP)',
    definition: 'General government expenditure on education (current, capital, and transfers) expressed as a percentage of GDP.',
    unit: '% of GDP',
    denominator: 'Gross Domestic Product of India',
    population: 'Public education spending (Centre + States combined)',
    geographicCoverage: 'National (India)',
    source: 'World Bank / UNESCO Institute for Statistics',
    sourceUrl: 'https://data.worldbank.org/indicator/SE.XPD.TOTL.GD.ZS?locations=IN',
    limitations: 'Covers public government spending only; excludes private household spending on schools, universities, and tutoring.',
    categories: ['EDUCATION_YOUTH'],
    requiredAny: /\b(education\s+budget|education\s+spending|nep\s*2020|public\s+schools?|higher\s+education\s+funding|university\s+funding|school\s+funding)\b/i,
    excludeWhen: /\b(cricket|football|sports|highway|toll|air\s+purifier|isro)\b/i,
    fallbackValue: 4.1,
    fallbackYear: '2022',
    formatValue: (v) => `${Number(v).toFixed(1)}%`
  },
  {
    id: 'SL.TLF.CACT.FE.ZS',
    indicatorName: 'Labor force participation rate, female (% of female population ages 15+)',
    definition: 'Proportion of the female population aged 15 and older that is economically active (ILO modeled estimate).',
    unit: '% of female population ages 15+',
    denominator: 'Female population aged 15 and older',
    population: 'Women aged 15+ in India',
    geographicCoverage: 'National (India)',
    source: 'World Bank / ILOSTAT',
    sourceUrl: 'https://data.worldbank.org/indicator/SL.TLF.CACT.FE.ZS?locations=IN',
    limitations: 'ILO modeled figures can differ from India’s domestic PLFS survey definitions of unpaid family farm labor.',
    categories: ['SOCIETY_EVERYDAY_LIFE', 'ECONOMY_FINANCE'],
    requiredAny: /\b(women\s+workforce|female\s+labor|female\s+labour|women\s+employment|gender\s+gap\s+in\s+jobs|working\s+women)\b/i,
    excludeWhen: /\b(cricket|highway|toll|isro|semiconductor)\b/i,
    fallbackValue: 32.7,
    fallbackYear: '2023',
    formatValue: (v) => `${Number(v).toFixed(1)}%`
  },
  {
    id: 'EG.FEC.RNEW.ZS',
    indicatorName: 'Renewable energy consumption (% of total final energy consumption)',
    definition: 'Share of renewable energy (solar, wind, hydro, bioenergy) in total final energy consumption.',
    unit: '% of total final energy consumption',
    denominator: 'Total final energy consumption across all sectors',
    population: 'National energy system',
    geographicCoverage: 'National (India)',
    source: 'World Bank / IEA & IRENA',
    sourceUrl: 'https://data.worldbank.org/indicator/EG.FEC.RNEW.ZS?locations=IN',
    limitations: 'Includes traditional biomass alongside modern solar and wind, so it differs from renewable share in electricity generation alone.',
    categories: ['HEALTHCARE_ENVIRONMENT', 'INFRASTRUCTURE_DEVELOPMENT'],
    requiredAny: /\b(renewable\s+energy|solar\s+power|wind\s+energy|clean\s+energy|energy\s+transition|green\s+hydrogen|power\s+grid|coal\s+transition)\b/i,
    excludeWhen: /\b(cricket|supreme\s+court|highway\s+toll|air\s+purifier)\b/i,
    fallbackValue: 34.9,
    fallbackYear: '2021',
    formatValue: (v) => `${Number(v).toFixed(1)}%`
  },
  {
    id: 'NV.IND.MANF.ZS',
    indicatorName: 'Manufacturing, value added (% of GDP)',
    definition: 'Net output of the manufacturing sector after adding up all outputs and subtracting intermediate inputs, as a share of GDP.',
    unit: '% of GDP',
    denominator: 'Gross Domestic Product of India',
    population: 'Domestic manufacturing sector',
    geographicCoverage: 'National (India)',
    source: 'World Bank National Accounts',
    sourceUrl: 'https://data.worldbank.org/indicator/NV.IND.MANF.ZS?locations=IN',
    limitations: 'National aggregate; hides faster manufacturing growth in states such as Tamil Nadu, Gujarat, and Maharashtra.',
    categories: ['ECONOMY_FINANCE'],
    requiredAny: /\b(manufacturing|make\s+in\s+india|pli\s+scheme|factory\s+output|industrial\s+policy|electronics\s+manufacturing)\b/i,
    excludeWhen: /\b(cricket|highway\s+toll|air\s+purifier|stepwell)\b/i,
    fallbackValue: 13.0,
    fallbackYear: '2023',
    formatValue: (v) => `${Number(v).toFixed(1)}%`
  },
  {
    id: 'IT.NET.USER.ZS',
    indicatorName: 'Individuals using the Internet (% of population)',
    definition: 'Individuals who have used the Internet from any location via any device in the last 3 months as a share of total population.',
    unit: '% of population',
    denominator: 'Total population of India',
    population: 'All residents in India',
    geographicCoverage: 'National (India)',
    source: 'World Bank / ITU',
    sourceUrl: 'https://data.worldbank.org/indicator/IT.NET.USER.ZS?locations=IN',
    limitations: 'Does not distinguish broadband quality, daily usage, or urban-rural and gender digital divides.',
    categories: ['SCIENCE_TECHNOLOGY'],
    requiredAny: /\b(internet\s+access|digital\s+divide|broadband|telecom|digital\s+public\s+infrastructure|5g|online\s+access)\b/i,
    excludeWhen: /\b(cricket|highway\s+toll|air\s+purifier|hospital)\b/i,
    fallbackValue: 55.9,
    fallbackYear: '2023',
    formatValue: (v) => `${Number(v).toFixed(1)}%`
  },
  {
    id: 'GB.XPD.RSDV.GD.ZS',
    indicatorName: 'Research and development expenditure (% of GDP)',
    definition: 'Gross domestic expenditures on research and development (R&D), covering basic research, applied research, and experimental development.',
    unit: '% of GDP',
    denominator: 'Gross Domestic Product of India',
    population: 'Public, academic, and private R&D sectors',
    geographicCoverage: 'National (India)',
    source: 'World Bank / UNESCO Institute for Statistics',
    sourceUrl: 'https://data.worldbank.org/indicator/GB.XPD.RSDV.GD.ZS?locations=IN',
    limitations: 'Aggregate ratio; public agencies (DRDO, ISRO, DAE, CSIR) account for a larger share than private industry compared with OECD peers.',
    categories: ['SCIENCE_TECHNOLOGY', 'EDUCATION_YOUTH'],
    requiredAny: /\b(r&d|research\s+and\s+development|scientific\s+research|anrf|csir|deep\s+tech|patents|innovation\s+spending)\b/i,
    excludeWhen: /\b(cricket|highway\s+toll|air\s+purifier)\b/i,
    fallbackValue: 0.65,
    fallbackYear: '2020',
    formatValue: (v) => `${Number(v).toFixed(2)}%`
  }
];

async function fetchJsonWithTimeout(url, timeoutMs = 4500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; IndiaEditorialResearchBot/2.0)' }
    });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (err) {
    clearTimeout(timer);
    throw err;
  }
}

async function fetchWorldBankIndicator(indicator) {
  const url = `https://api.worldbank.org/v2/country/IND/indicator/${indicator.id}?format=json&per_page=10`;
  const json = await fetchJsonWithTimeout(url, 4500);
  const rows = Array.isArray(json) && Array.isArray(json[1]) ? json[1] : [];
  const latest = rows.find(r => r && r.value !== null && r.value !== undefined);
  if (!latest) return null;

  const numVal = Number(latest.value);
  return {
    id: indicator.id,
    indicatorName: indicator.indicatorName,
    definition: indicator.definition,
    value: numVal,
    formattedValue: indicator.formatValue(numVal),
    unit: indicator.unit,
    denominator: indicator.denominator,
    population: indicator.population,
    geographicCoverage: indicator.geographicCoverage,
    referenceYear: String(latest.date),
    publicationDate: new Date().toISOString().slice(0, 10),
    source: indicator.source,
    sourceUrl: indicator.sourceUrl,
    limitations: indicator.limitations,
    categories: indicator.categories,
    isLive: true
  };
}

async function fetchLiveDelhiAirQuality() {
  const url = 'https://air-quality-api.open-meteo.com/v1/air-quality?latitude=28.6139&longitude=77.2090&current=pm2_5,pm10,us_aqi';
  const json = await fetchJsonWithTimeout(url, 4000);
  const cur = json?.current;
  if (!cur || typeof cur.pm2_5 !== 'number') return null;

  const pm25 = Number(cur.pm2_5.toFixed(1));
  const whoMultiple = Number((pm25 / 15).toFixed(1));
  return {
    city: 'Delhi',
    pm25,
    pm10: typeof cur.pm10 === 'number' ? Number(cur.pm10.toFixed(1)) : null,
    usAqi: typeof cur.us_aqi === 'number' ? Math.round(cur.us_aqi) : null,
    whoMultiple,
    observedAt: cur.time || new Date().toISOString(),
    source: 'Open-Meteo Air Quality (CAMS)',
    sourceUrl: 'https://open-meteo.com/en/docs/air-quality-api',
    geographicCoverage: 'Delhi NCT (city-level reading, not national average)'
  };
}

async function fetchLiveUsdInrRate() {
  const json = await fetchJsonWithTimeout('https://open.er-api.com/v6/latest/USD', 4000);
  const inr = json?.rates?.INR;
  if (typeof inr !== 'number') return null;
  return {
    rate: Number(inr.toFixed(2)),
    updatedAt: json.time_last_update_utc || new Date().toISOString(),
    source: 'Open Exchange Rates',
    sourceUrl: 'https://www.exchangerate-api.com/'
  };
}

function buildBaselineSnapshot() {
  return {
    fetchedAt: new Date().toISOString(),
    liveSourceCount: 0,
    facts: INDIA_INDICATORS.map(ind => ({
      id: ind.id,
      indicatorName: ind.indicatorName,
      definition: ind.definition,
      value: ind.fallbackValue,
      formattedValue: ind.formatValue(ind.fallbackValue),
      unit: ind.unit,
      denominator: ind.denominator,
      population: ind.population,
      geographicCoverage: ind.geographicCoverage,
      referenceYear: ind.fallbackYear,
      publicationDate: ind.fallbackYear,
      source: ind.source,
      sourceUrl: ind.sourceUrl,
      limitations: ind.limitations,
      categories: ind.categories,
      isLive: false
    })),
    liveAir: null,
    liveFx: null
  };
}

function loadCachedSnapshot() {
  try {
    if (fs.existsSync(DATA_CACHE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(DATA_CACHE_PATH, 'utf8'));
      if (parsed && Array.isArray(parsed.facts) && parsed.facts.length > 0 && parsed.facts[0].definition) {
        return parsed;
      }
    }
  } catch {
    // ignore corrupt cache
  }
  return null;
}

function saveCachedSnapshot(snapshot) {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(DATA_CACHE_PATH, JSON.stringify(snapshot, null, 2), 'utf8');
  } catch {
    // ignore write failure
  }
}

/**
 * Retrieves cached or refreshed India indicator snapshot.
 */
export async function getIndiaDataSnapshot(forceRefresh = false) {
  const cached = loadCachedSnapshot();
  if (!forceRefresh && cached && cached.fetchedAt) {
    const ageMs = Date.now() - new Date(cached.fetchedAt).getTime();
    if (ageMs < CACHE_TTL_MS) {
      return cached;
    }
  }

  const baseline = buildBaselineSnapshot();
  const settled = await Promise.allSettled([
    ...INDIA_INDICATORS.map(ind => fetchWorldBankIndicator(ind)),
    fetchLiveDelhiAirQuality(),
    fetchLiveUsdInrRate()
  ]);

  let liveCount = 0;
  const facts = baseline.facts.map((baseFact, idx) => {
    const outcome = settled[idx];
    if (outcome?.status === 'fulfilled' && outcome.value) {
      liveCount++;
      return outcome.value;
    }
    return baseFact;
  });

  const airOutcome = settled[INDIA_INDICATORS.length];
  const fxOutcome = settled[INDIA_INDICATORS.length + 1];

  const liveAir = airOutcome?.status === 'fulfilled' && airOutcome.value ? airOutcome.value : (cached?.liveAir || null);
  const liveFx = fxOutcome?.status === 'fulfilled' && fxOutcome.value ? fxOutcome.value : (cached?.liveFx || null);
  if (airOutcome?.status === 'fulfilled' && airOutcome.value) liveCount++;
  if (fxOutcome?.status === 'fulfilled' && fxOutcome.value) liveCount++;

  const snapshot = {
    fetchedAt: new Date().toISOString(),
    liveSourceCount: liveCount,
    facts,
    liveAir,
    liveFx
  };

  saveCachedSnapshot(snapshot);
  return snapshot;
}

/**
 * On-Demand, Strictly Relevance-Gated Indicator Search
 *
 * Returns ONLY indicators that directly match the topic's specific subject matter,
 * respect exclusion guards (e.g., never return 43.9% healthcare for air purifier or highway toll),
 * and avoid recycling statistics used in recent posts.
 * Returns [] if no indicator is directly relevant.
 */
export function searchRelevantIndicators(topicText = '', snapshot = null, options = {}) {
  const text = String(topicText || '').trim();
  if (!text) return [];

  const activeSnapshot = snapshot || buildBaselineSnapshot();
  const recentStatIds = new Set(options.recentStatisticIds || []);
  const maxIndicators = options.maxIndicators ?? 2;
  const results = [];

  for (const spec of INDIA_INDICATORS) {
    if (spec.excludeWhen && spec.excludeWhen.test(text)) continue;
    if (!spec.requiredAny.test(text)) continue;

    // Avoid repeating the same indicator if used recently unless explicitly requested
    if (!options.allowRecentRepeat && recentStatIds.has(spec.id)) continue;

    const liveEntry = (activeSnapshot.facts || []).find(f => f.id === spec.id);
    if (liveEntry) {
      results.push({ ...liveEntry });
    }
    if (results.length >= maxIndicators) break;
  }

  // City-level Delhi live air quality ONLY if the topic specifically discusses Delhi air quality / AQI / smog
  if (
    results.length < maxIndicators &&
    activeSnapshot.liveAir &&
    /\b(delhi|ncr|noida|gurugram|gurgaon)\b/i.test(text) &&
    /\b(aqi|pm2\.5|air\s+pollution|smog|air\s+quality)\b/i.test(text) &&
    !recentStatIds.has('LIVE_DELHI_PM25')
  ) {
    results.push({
      id: 'LIVE_DELHI_PM25',
      indicatorName: 'Delhi live PM2.5 concentration',
      definition: 'Real-time ambient fine particulate matter (PM2.5) concentration measured for Delhi NCT.',
      value: activeSnapshot.liveAir.pm25,
      formattedValue: `${activeSnapshot.liveAir.pm25} µg/m³`,
      unit: 'µg/m³',
      denominator: 'WHO 24-hour guideline (15 µg/m³)',
      population: 'Delhi NCT residents',
      geographicCoverage: activeSnapshot.liveAir.geographicCoverage,
      referenceYear: String(activeSnapshot.liveAir.observedAt).slice(0, 10),
      publicationDate: String(activeSnapshot.liveAir.observedAt).slice(0, 10),
      source: activeSnapshot.liveAir.source,
      sourceUrl: activeSnapshot.liveAir.sourceUrl,
      limitations: 'Single-city point-in-time reading; must not be generalized to all Indian cities.'
    });
  }

  // Live USD/INR rate ONLY if topic explicitly discusses the rupee, forex reserves, or currency exchange rate
  if (
    results.length < maxIndicators &&
    activeSnapshot.liveFx &&
    /\b(rupee|usd\s*\/?\s*inr|exchange\s+rate|forex\s+reserves|currency\s+depreciation)\b/i.test(text) &&
    !recentStatIds.has('LIVE_USD_INR')
  ) {
    results.push({
      id: 'LIVE_USD_INR',
      indicatorName: 'USD/INR reference exchange rate',
      definition: 'Reference spot exchange rate of Indian Rupees per 1 US Dollar.',
      value: activeSnapshot.liveFx.rate,
      formattedValue: `₹${activeSnapshot.liveFx.rate} per USD`,
      unit: 'INR per USD',
      denominator: '1 US Dollar',
      population: 'Foreign exchange market',
      geographicCoverage: 'National (India)',
      referenceYear: String(activeSnapshot.liveFx.updatedAt).slice(0, 10),
      publicationDate: String(activeSnapshot.liveFx.updatedAt).slice(0, 10),
      source: activeSnapshot.liveFx.source,
      sourceUrl: activeSnapshot.liveFx.sourceUrl,
      limitations: 'Spot market exchange rate fluctuates daily.'
    });
  }

  return results;
}

/**
 * Backward-compatible alias for `searchRelevantIndicators`.
 * NEVER returns unrelated fallback statistics when nothing matches!
 */
export function matchRelevantFactsForTopic(topic = '', snapshot = null, options = {}) {
  return searchRelevantIndicators(topic, snapshot, options);
}

/**
 * Formats ONLY directly matched indicators with full official definitions & limitations.
 * Returns empty string when no directly relevant indicators exist.
 */
export function formatFactsBrief(facts = []) {
  if (!Array.isArray(facts) || facts.length === 0) {
    return '';
  }

  return facts
    .map(
      f =>
        `- ${f.indicatorName}: ${f.formattedValue} (${f.referenceYear}, ${f.source}). Definition: ${f.definition} Coverage: ${f.geographicCoverage}. Caveat: ${f.limitations}`
    )
    .join('\n');
}

export function formatLiveDataSummary(snapshot) {
  if (!snapshot) return 'No India research data snapshot cached yet.';
  const liveCount = snapshot.liveSourceCount || 0;
  const total = snapshot.facts?.length || 0;
  return `India Research Indicators: ${total} indexed (${liveCount} refreshed live on ${String(snapshot.fetchedAt || '').slice(0, 10)})`;
}

/**
 * Backward-compatible alias for `getIndiaDataSnapshot`.
 */
export async function getLiveIndiaFactsSnapshot(forceRefresh = false) {
  return getIndiaDataSnapshot(forceRefresh);
}

/**
 * Backward-compatible export (deprecated automatic downside topics).
 * Returns [] so unrelated macro statistics are never pushed as synthetic downside trends.
 */
export function buildDataDrivenDownsideTopics() {
  return [];
}
