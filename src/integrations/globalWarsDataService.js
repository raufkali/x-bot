/**
 * Conflict Monitoring & Humanitarian Data Integration Service (7 Ongoing Wars)
 *
 * Covers:
 *   1. Yemen–Red Sea (Houthis & opposing forces — regional attacks & shipping disruptions)
 *   2. Sudan civil war (Sudanese Army vs RSF — fighting & severe humanitarian crisis)
 *   3. Israel–Lebanon (Israel vs Hezbollah — continuing military tensions & strikes)
 *   4. Myanmar civil war (Military vs resistance groups — continuing armed conflict)
 *   5. DR Congo conflict (Government vs rebel groups — renewed fighting & displacement)
 *   6. Ethiopia–Tigray (Federal forces vs Tigrayan forces — renewed hostilities)
 *   7. Pakistan–Afghanistan (Border forces & militant groups — cross-border tensions & security operations)
 *
 * Sources: Conflict monitoring reports (ACLED, ReliefWeb / UN OCHA, UNHCR, WFP, IMO)
 * No API key required. Always falls back smoothly offline.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../../data');
const CACHE_FILE = path.join(DATA_DIR, 'global_wars_data_cache.json');

const LIVE_TTL_MS = 30 * 60_000; // 30 minutes

export const ONGOING_WAR_ZONES = Object.freeze([
  { id: 'WAR_YEMEN_RED_SEA', label: 'Yemen–Red Sea', parties: 'Houthis vs opposing forces' },
  { id: 'WAR_SUDAN_CIVIL_WAR', label: 'Sudan Civil War', parties: 'Sudanese Army vs RSF' },
  { id: 'WAR_ISRAEL_LEBANON', label: 'Israel–Lebanon', parties: 'Israel vs Hezbollah' },
  { id: 'WAR_MYANMAR_CIVIL_WAR', label: 'Myanmar Civil War', parties: 'Military vs resistance groups' },
  { id: 'WAR_DR_CONGO', label: 'DR Congo Conflict', parties: 'Government vs rebel groups' },
  { id: 'WAR_ETHIOPIA_TIGRAY', label: 'Ethiopia–Tigray', parties: 'Federal forces vs Tigrayan forces' },
  { id: 'WAR_PAKISTAN_AFGHANISTAN', label: 'Pakistan–Afghanistan', parties: 'Border forces & militant groups' }
]);

export const GLOBAL_WARS_FACTS = [
  {
    factId: 'yemen_red_sea_shipping_detour',
    category: 'WAR_YEMEN_RED_SEA',
    region: 'Yemen–Red Sea',
    label: 'Container ship traffic through Suez and Bab el-Mandeb vs Cape detour',
    formattedValue: 'over 60% drop in Red Sea box ships; +10 to 14 days via Africa',
    year: '2025-2026',
    source: 'IMO / Port & Conflict Monitoring Reports',
    topicAngle: 'Yemen Red Sea attacks force cargo ships around Africa and lift kitchen food prices',
    effect: 'Houthi strikes at sea hit far beyond Yemen: longer sea routes add fuel costs onto grain, sugar, and medicine for millions of homes.',
    keywords: ['yemen', 'red sea', 'houthi', 'houthis', 'shipping', 'suez', 'tanker', 'cargo', 'aden', 'maritime']
  },
  {
    factId: 'yemen_civil_aid_gap',
    category: 'WAR_YEMEN_RED_SEA',
    region: 'Yemen–Red Sea',
    label: 'People in Yemen needing daily food and clinic aid',
    formattedValue: 'over 18 million Yemenis needing urgent aid while ports stall',
    year: '2025-2026',
    source: 'UN OCHA / Conflict Monitoring Reports',
    topicAngle: 'Headline focus stays on Red Sea ships while 18 million inside Yemen struggle for food and power',
    effect: 'Port slowdowns and rival tax checkpoints split salaries and double bread prices for mothers raising children amid blackouts.',
    keywords: ['yemen', 'sanaa', 'hodeidah', 'bread', 'aid', 'port', 'yemeni', 'houthi']
  },
  {
    factId: 'sudan_displacement_hunger',
    category: 'WAR_SUDAN_CIVIL_WAR',
    region: 'Sudan',
    label: 'Sudan displaced families and acute hunger inside the Army vs RSF war',
    formattedValue: 'over 11 million forced from homes; 25 million+ needing food help',
    year: '2025-2026',
    source: 'UNHCR / WFP Conflict Monitoring Reports',
    topicAngle: 'Sudan Army vs RSF fighting across farm towns pushes 25 million people toward famine',
    effect: 'Because artillery and checkpoints hit grain fields in Gezira, families sell beds and walk days to find clean water and flour.',
    keywords: ['sudan', 'rsf', 'khartoum', 'darfur', 'gezira', 'famine', 'hunger', 'displaced', 'sudanese']
  },
  {
    factId: 'sudan_health_collapse',
    category: 'WAR_SUDAN_CIVIL_WAR',
    region: 'Sudan',
    label: 'Hospitals shut or damaged across main Sudan fighting zones',
    formattedValue: 'over 70% to 80% of hospitals out of service in combat areas',
    year: '2025-2026',
    source: 'WHO / Sudan Medical Monitoring Reports',
    topicAngle: 'Nearly four in five clinics in Sudan conflict zones stopped working as shells hit cities',
    effect: 'Pregnant mothers and sick children travel hours over unsafe roads only to find dark clinics out of blood bags and clean power.',
    keywords: ['sudan', 'hospital', 'clinic', 'rsf', 'doctor', 'medicine', 'health', 'khartoum']
  },
  {
    factId: 'israel_lebanon_border_villages',
    category: 'WAR_ISRAEL_LEBANON',
    region: 'Israel–Lebanon',
    label: 'Border towns evacuated and ceasefire strikes along Israel–Lebanon line',
    formattedValue: 'hundreds of thousands pushed from border homes; recurring strikes',
    year: '2025-2026',
    source: 'ACLED / Lebanon Conflict Monitoring Reports',
    topicAngle: 'Continuing Israel vs Hezbollah strikes keep southern Lebanon farm families stranded far from home',
    effect: 'Even during fragile pauses, unexploded shells and drone alerts stop families from picking olive groves or opening town schools.',
    keywords: ['israel', 'lebanon', 'hezbollah', 'beirut', 'litani', 'strikes', 'border', 'lebanese']
  },
  {
    factId: 'israel_lebanon_home_rebuilding',
    category: 'WAR_ISRAEL_LEBANON',
    region: 'Israel–Lebanon',
    label: 'Homes, power grids, and small shops wrecked across southern Lebanon',
    formattedValue: 'tens of thousands of homes damaged amid power shortages',
    year: '2025-2026',
    source: 'World Bank / ReliefWeb Monitoring Reports',
    topicAngle: 'Empty schools and darkened olive fields show the human cost behind Israel–Lebanon strike reports',
    effect: 'Waiters, teachers, and elders sit in rented rooms with lost jobs, watching repair bills climb faster than aid pledges.',
    keywords: ['lebanon', 'israel', 'hezbollah', 'home', 'olive', 'village', 'school', 'rebuilding']
  },
  {
    factId: 'myanmar_internal_displacement',
    category: 'WAR_MYANMAR_CIVIL_WAR',
    region: 'Myanmar',
    label: 'Civilians displaced inside Myanmar as army fights resistance groups',
    formattedValue: 'over 3.5 million forced from homes; regular airstrikes on towns',
    year: '2025-2026',
    source: 'UN OCHA / ACLED Myanmar Monitor',
    topicAngle: 'Myanmar resistance groups win rural roads while military airstrikes keep 3.5 million fleeing',
    effect: 'Villagers sleep near forest trenches and dodge daytime planes while closed highways turn rice and medicine into luxury items.',
    keywords: ['myanmar', 'burma', 'junta', 'resistance', 'airstrike', 'karen', 'rakhine', 'shan', 'civil war']
  },
  {
    factId: 'myanmar_youth_trade_freeze',
    category: 'WAR_MYANMAR_CIVIL_WAR',
    region: 'Myanmar',
    label: 'Youth flight, forced army drafts, and collapsed border trade in Myanmar',
    formattedValue: 'millions of youth leaving villages; half of people pushed into poverty',
    year: '2025-2026',
    source: 'Conflict Monitoring / ILO Reports',
    topicAngle: 'Forced army drafts and broken Myanmar highways empty whole farm towns of young workers',
    effect: 'Parents send teenagers across borders at night just to avoid military conscription while elders tend flooded fields alone.',
    keywords: ['myanmar', 'draft', 'conscription', 'youth', 'village', 'junta', 'resistance', 'poverty']
  },
  {
    factId: 'dr_congo_displacement_eastern',
    category: 'WAR_DR_CONGO',
    region: 'DR Congo',
    label: 'People uprooted by renewed M23 and rebel fighting in eastern DR Congo',
    formattedValue: 'over 7 million displaced; overcrowded camps around Goma and Kivu',
    year: '2025-2026',
    source: 'UNHCR / Congo Conflict Monitor',
    topicAngle: 'Renewed DR Congo fighting pushes over 7 million people into plastic-sheet camps around Kivu',
    effect: 'Mothers share tiny tarps over red mud in rainstorms and walk past armed checkpoints looking for firewood and clean water.',
    keywords: ['congo', 'drc', 'dr congo', 'm23', 'goma', 'kivu', 'rebel', 'displacement', 'camp']
  },
  {
    factId: 'dr_congo_coltan_phone_paradox',
    category: 'WAR_DR_CONGO',
    region: 'DR Congo',
    label: 'Mineral mines near rebel front lines feeding global electronics supply',
    formattedValue: 'critical coltan & cobalt mined beside active eastern front lines',
    year: '2025-2026',
    source: 'Conflict Monitoring / Supply Reports',
    topicAngle: 'Phones worldwide run on DR Congo minerals while 7 million Congolese live beside gunfire',
    effect: 'Rival armed groups tax mineral tracks to buy rifles while local miners risk cave-ins for tiny daily cash to feed kids.',
    keywords: ['congo', 'coltan', 'cobalt', 'mine', 'miners', 'rebel', 'm23', 'phone', 'kivu']
  },
  {
    factId: 'ethiopia_tigray_fragile_truce',
    category: 'WAR_ETHIOPIA_TIGRAY',
    region: 'Ethiopia–Tigray',
    label: 'Renewed tensions and displaced returnees in Tigray and northern Ethiopia',
    formattedValue: 'over 1 million still waiting to return home; renewed clashes',
    year: '2025-2026',
    source: 'ACLED / Ethiopia Monitoring Reports',
    topicAngle: 'Renewed Ethiopia–Tigray fighting leaves over a million displaced families trapped between camps',
    effect: 'Unpaid teachers, stalled farm seed deliveries, and road blockades leave families afraid a silent cold pause is heating back up.',
    keywords: ['ethiopia', 'tigray', 'tigrayan', 'federal', 'mekelle', 'amhara', 'hostilities', 'truce']
  },
  {
    factId: 'ethiopia_tigray_silent_scars',
    category: 'WAR_ETHIOPIA_TIGRAY',
    region: 'Ethiopia–Tigray',
    label: 'Clinics short on basic pills and unpaid public workers in northern Ethiopia',
    formattedValue: 'millions needing food support amid disrupted northern roads',
    year: '2025-2026',
    source: 'ReliefWeb / Horn Monitoring Reports',
    topicAngle: 'When headlines move away from Ethiopia–Tigray, broken clinics and hunger keep growing quietly',
    effect: 'Parents ration one meal a day and borrow grain from neighbors because stalled peace talks freeze banking and hospital repairs.',
    keywords: ['ethiopia', 'tigray', 'food', 'clinic', 'peace', 'displaced', 'mekelle']
  },
  {
    factId: 'pak_afghan_border_closures',
    category: 'WAR_PAKISTAN_AFGHANISTAN',
    region: 'Pakistan–Afghanistan',
    label: 'Cross-border clashes closing Torkham & Chaman gates for trucks and patients',
    formattedValue: 'thousands of cargo trucks and sick travelers stranded on gate closures',
    year: '2025-2026',
    source: 'South Asia Conflict Monitoring Reports',
    topicAngle: 'Pakistan–Afghanistan border clashes shut Torkham and strand medicine and fresh fruit trucks',
    effect: 'Every security closure hits poor border laborers, rotting Afghan fruit crates, and families trying to reach Peshawar hospitals.',
    keywords: ['pakistan', 'afghanistan', 'afghan', 'torkham', 'chaman', 'border', 'militant', 'khyber', 'ttp']
  },
  {
    factId: 'pak_afghan_security_operations',
    category: 'WAR_PAKISTAN_AFGHANISTAN',
    region: 'Pakistan–Afghanistan',
    label: 'Cross-border militant attacks and security operations along frontier towns',
    formattedValue: 'hundreds of border skirmishes and security sweeps across tribal districts',
    year: '2025-2026',
    source: 'ACLED / Pakistan Security Monitoring Reports',
    topicAngle: 'Cross-border militant raids force ordinary families in frontier towns to live inside security curfews',
    effect: 'Night gunfire and mobile internet blackouts interrupt small shops, school exams, and daily pay on both sides of the fence.',
    keywords: ['pakistan', 'afghanistan', 'border', 'militant', 'security', 'curfew', 'tribal', 'khyber', 'waziristan']
  }
];

const BASELINE_SNAPSHOT = {
  fetchedAt: '2026-11-30T00:00:00.000Z',
  liveFetchedAt: '2026-11-30T00:00:00.000Z',
  facts: GLOBAL_WARS_FACTS,
  liveReports: []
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
    console.warn('[GlobalWarsDataService] Cache write warning:', e.message);
  }
}

async function fetchReliefWebUpdates() {
  try {
    const url = 'https://api.reliefweb.int/v1/reports?appname=xbot&limit=12&preset=latest&fields[include][]=title&fields[include][]=country.name&fields[include][]=date.created';
    const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
    if (!res.ok) return [];
    const json = await res.json();
    const rows = Array.isArray(json?.data) ? json.data : [];
    const warCountryRegex = /\b(yemen|sudan|lebanon|israel|myanmar|congo|ethiopia|tigray|pakistan|afghanistan)\b/i;

    return rows
      .map((r) => ({
        title: String(r?.fields?.title || '').trim(),
        country: Array.isArray(r?.fields?.country) ? r.fields.country.map(c => c.name).join(', ') : '',
        date: r?.fields?.date?.created || '',
        source: 'ReliefWeb'
      }))
      .filter((r) => r.title && warCountryRegex.test(`${r.title} ${r.country}`))
      .slice(0, 6);
  } catch {
    return [];
  }
}

export async function getLiveGlobalWarsSnapshot(forceRefresh = false) {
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

  let liveReports = Array.isArray(existing?.liveReports) ? existing.liveReports : [];
  let liveFetchedAt = existing?.liveFetchedAt || new Date().toISOString();

  const reports = await fetchReliefWebUpdates();
  if (reports.length > 0) {
    liveReports = reports;
    liveFetchedAt = new Date().toISOString();
    console.log(`[GlobalWarsDataService] ✓ Live ReliefWeb updates: ${reports.length} conflict reports`);
  }

  const snapshot = {
    fetchedAt: new Date().toISOString(),
    liveFetchedAt,
    facts: GLOBAL_WARS_FACTS,
    liveReports
  };

  writeDiskCache(snapshot);
  return snapshot;
}

export function matchRelevantGlobalWarFactsForTopic(topic = '', snapshot = BASELINE_SNAPSHOT) {
  const lower = String(topic || '').toLowerCase();
  const matches = [];
  const facts = Array.isArray(snapshot?.facts) ? snapshot.facts : GLOBAL_WARS_FACTS;

  for (const fact of facts) {
    const kws = Array.isArray(fact.keywords) ? fact.keywords : [];
    const score = kws.reduce((acc, kw) => (lower.includes(kw) ? acc + 1 : acc), 0);
    if (score > 0) {
      matches.push({
        score,
        text: `[${fact.region}] ${fact.label}: ${fact.formattedValue} (${fact.source}, ${fact.year}) — Human impact: ${fact.effect}`
      });
    }
  }

  const liveReports = Array.isArray(snapshot?.liveReports) ? snapshot.liveReports : [];
  for (const rep of liveReports) {
    const repLower = `${rep.title} ${rep.country}`.toLowerCase();
    const tokens = lower.split(/\s+/).filter(w => w.length >= 4);
    if (tokens.some(t => repLower.includes(t))) {
      matches.push({
        score: 2,
        text: `Recent conflict monitor update (${rep.country || 'ReliefWeb'}): ${rep.title}`
      });
    }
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
      .map((f) => `[${f.region}] ${f.label}: ${f.formattedValue} (${f.source}, ${f.year}) — Human impact: ${f.effect}`);
  }

  return matches.slice(0, 4).map((m) => m.text);
}

export function formatGlobalWarsFactsBrief(topic = '', snapshot = BASELINE_SNAPSHOT) {
  const lines = matchRelevantGlobalWarFactsForTopic(topic, snapshot);
  return lines.map((l) => `- ${l}`).join('\n');
}

export function buildGlobalWarsDataTopics(snapshot = BASELINE_SNAPSHOT) {
  const topics = [];
  const facts = Array.isArray(snapshot?.facts) ? snapshot.facts : GLOBAL_WARS_FACTS;

  for (const f of facts) {
    topics.push({
      topic: f.topicAngle,
      context: `Conflict monitoring (${f.region}, ${f.source} ${f.year}): ${f.label} (${f.formattedValue}). Human impact: ${f.effect}`,
      source: 'global_wars_data_bank',
      category: 'GLOBAL_WARS_DATA',
      subCategory: f.category || 'GLOBAL_WARS_DATA',
      warCategory: f.category || 'GLOBAL_WARS_DATA',
      isIndiaTopic: false,
      isUsChinaWarTopic: false,
      isGlobalWarsTopic: true
    });
  }

  return topics;
}
