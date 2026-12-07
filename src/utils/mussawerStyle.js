/**
 * @MussawerSafi Editorial Voice, Rhetoric Engine & Thematic Beats
 *
 * Distilled directly from Abdul Mussawer Safi's (@MussawerSafi) X posts:
 *   IR Analyst | Writer (@Intpolicydigest, @MDiplomacyWorld, @EurasiaReview, @Countercurrents)
 *
 * Five Signature Rhetorical Moves:
 *   1. Bold Thesis-Contrast Opener (zero warm-up fillers):
 *      "X is no longer Y. It is Z." | "Earlier X made A. Now it makes B." |
 *      "If X is now treated as Y, where does this end?" | "Actor to Counterpart: 'Quote.'"
 *   2. Rapid Q&A & Category-Colon Punches:
 *      "Love story? Hero and villain. History? Rewritten." | "Posters say X. Courts do Y."
 *   3. Parallel Triplets & Escalating Ladders:
 *      "Actors who... Directors who... Producers who..." | "Today A, tomorrow B, eventually C."
 *   4. Image vs. Ground Reality Dissection:
 *      "This is not X. This is A + B:" | "Sells the world image X — while ground reality is Y."
 *   5. Symmetric Antithesis Mic-Drop Closer:
 *      "Once taught X. Now teaches Y." | "The West wants A on Indian poverty. India wants A on Indian growth." |
 *      "Not a champion of X, only a prisoner of its own Y."
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../../data');
const SAFI_CACHE_FILE = path.join(DATA_DIR, 'mussawer_safi_cache.json');
const CACHE_TTL_HOURS = 3;

export const MUSSAWER_SAFI_PROFILE = Object.freeze({
  handle: '@MussawerSafi',
  displayName: 'Abdul Mussawer Safi',
  bio: 'IR Analyst | Writer @Intpolicydigest @MDiplomacyWorld @EurasiaReview @Countercurrents | Global trends, narratives & security',
  targetLength: {
    essayMin: 400,
    essayMax: 600,
    standardModeMin: 400,
    standardModeMax: 600
  },
  clutterPolicy: {
    hashtags: 0,
    emojis: 0,
    urls: 0
  }
});

export const MUSSAWER_STYLE_RULES = `@MussawerSafi RHETORICAL VOICE & CADENCE RULES (MANDATORY):
1. BOLD THESIS-CONTRAST OPENER (NO WEAK WARM-UPS):
   - Start immediately with a razor-sharp claim or inversion:
     * "X is no longer Y. It is Z."
     * "Earlier X made A. Now it makes B."
     * "If X is now treated as Y, where does this end?"
     * "[Country/Actor] to [Counterpart]: 'Blunt one-sentence doctrine.'"
   - BANNED WEAK OPENERS: NEVER start with "It sounds unreal until you check...", "Behind all the loud...", "Few people know...", "One crazy...", "In a recent report...", "According to...", or "Sitting in Pakistan...".
2. CATEGORY-COLON & MICRO-Q&A PUNCHES:
   - Compress contrasting patterns into rapid pairs or crisp colons:
     * "Posters promise safety. Courts pass control laws."
     * "Love story? Villain vs hero. War film? Always hate."
3. PARALLEL TRIPLETS & ESCALATING LADDERS:
   - Drive momentum using three-beat parallel rhythms:
     * "Today it is A, tomorrow B, and eventually C."
     * "Workers who ask... Journalists who check... Critics who speak..."
     * "When our X matches yours, when our Y matches yours, when our Z matches yours..."
4. IMAGE VS. GROUND REALITY DISSECTION:
   - Tear apart official PR slogans against real street or data evidence:
     * "This is not X. This is A + B."
     * "Sells the world the glossy image of X — while Y happens to real people on the ground."
5. SYMMETRIC ANTITHESIS MIC-DROP CLOSER:
   - End with a balanced mirror-image inversion instead of limp bureaucratic phrasing:
     * "X once taught Y how to A. Now it teaches Y how to B."
     * "It cannot claim to champion fairness while acting as a prisoner of its own fear."
     * "Real change will not come from palaces, studios, or slogans. It will come when ordinary people stand free."
6. ZERO CLUTTER & ZERO LINKS:
   - ZERO hashtags, ZERO emojis, ZERO links, ZERO URLs, ZERO reference citations, ZERO "Source:"/"Reference:" lines, ZERO bullet symbols, ZERO "Hook:" or "Body:" labels.`;

export const MUSSAWER_SAFI_EXEMPLARS = Object.freeze([
  {
    patternName: 'THESIS_CONTRAST_TRIPLETS',
    template: '[Subject] is no longer [Expected Role]. It is [Exposed Role]. Earlier [Subject] made [A]. Now it makes [B].\n\n[Short Category Q? Punch A, Punch B.] [Group 1 who act] face X. [Group 2 who resist] face Y. [Group 3 who comply] win Z.\n\nThis is not [Expected Role]. This is [Root Formula]. [Subject] once taught [Audience] how to [Ideal]. Now it teaches [Audience] how to [Opposite].'
  },
  {
    patternName: 'DOCTRINE_VOICE_VS_HYPOCRISY',
    template: '[Actor A] to [Actor B] on [Issue]: "[Sharp opening rebuke.]"\n\n[Actor A] stance is clear: You did [Historical Fact] to build [Comfort]. Now you preach to us while [Ground Gap] stays unresolved? No.\n\nWhen [Condition 1], when [Condition 2], when [Condition 3] — then treaties matter. Until then, [Issue] is not about [Slogan]. It is about [Accountability]. [Actor B] wants [Goal] built on [Actor A] poverty. [Actor A] wants [Goal] built on [Actor A] growth.'
  },
  {
    patternName: 'IDEOLOGICAL_COOPTATION',
    template: 'In [Place], [Concept] is no longer [True Purpose] — it is a [Engine A] and a [Engine B].\n\n[Force 1] turned [Citizen] into [Object 1]. [Force 2] turned [Citizen] into [Object 2]. The state sells the world the image of [Glossy PR] — while [Reality 1], [Reality 2], and [Reality 3].\n\nReal [Concept] will not come from [Elite 1], [Elite 2], or [Elite 3]. It will come when [Citizen] is free from [Constraint 1], [Constraint 2], and [Constraint 3].'
  },
  {
    patternName: 'ESCALATING_SLIPPERY_SLOPE',
    template: 'If [Small Gesture] is now treated as [Extreme Crime], where does this end?\n\nToday it is [Escalation 1], tomorrow [Escalation 2], and eventually no [Shared Arena] at all. [Actor] is not punishing [Rival] — it is punishing [The Institution Itself].\n\nAn actor that cannot face its rival cleanly cannot claim to champion [Virtue], only remain a prisoner of its own [Flaw].'
  }
]);

export const MUSSAWER_SAFI_BEATS = Object.freeze([
  {
    id: 'SAFI_MEDIA_PROPAGANDA',
    label: 'Media, Cinema & State Narratives',
    query: '(Bollywood OR "Indian media" OR censorship OR "anti-national" OR propaganda) India when:5d'
  },
  {
    id: 'SAFI_CLIMATE_WEST_HYPOCRISY',
    label: 'Global South vs West Climate & Trade',
    query: '("climate justice" OR "carbon tax" OR COP OR tariffs OR "Global South") (India OR West) when:5d'
  },
  {
    id: 'SAFI_CRICKET_DIPLOMACY',
    label: 'Cricket Nationalism & Sports Politics',
    query: '(BCCI OR "India Pakistan" cricket OR "Champions Trophy" OR boycott) when:7d'
  },
  {
    id: 'SAFI_CAPITALISM_RIGHTS',
    label: 'PR Feminism, Minorities & Street Reality',
    query: 'India (minorities OR "Bilkis Bano" OR Dalit OR women OR rights OR justice) when:5d'
  },
  {
    id: 'SAFI_SOUTH_ASIA_SECURITY',
    label: 'South Asia Security & Kashmir Realities',
    query: '(Kashmir OR "South Asia" security OR "arms imports" OR deterrence) when:5d'
  },
  {
    id: 'SAFI_DEMOCRACY_POWER',
    label: 'State Power, Raids & Democratic Institutions',
    query: 'India ("Enforcement Directorate" OR "electoral bonds" OR dissent OR opposition OR sedition) when:5d'
  },
  {
    id: 'SAFI_EMPIRE_GEOPOLITICS',
    label: 'Empire, Sanctions & Multipolar Shifts',
    query: '("double standards" OR sanctions OR BRICS OR "Middle East" OR "Global South") geopolitics when:5d'
  },
  {
    id: 'SAFI_ECONOMIC_ILLUSION',
    label: 'Headline GDP vs Working Class Squeeze',
    query: 'India (billionaires OR inequality OR unemployment OR "household debt" OR farmers) when:5d'
  }
]);

export const MUSSAWER_SAFI_EVERGREEN_TOPICS = [
  {
    topic: 'Indian cinema shifted from telling human love stories to manufacturing state nationalism',
    context: 'Box-office hits turn historical nuance into hero-vs-villain propaganda while dissenting actors and directors face boycotts or tax raids.',
    source: 'fallback_mussawer_safi',
    category: 'SAFI_MEDIA_PROPAGANDA',
    isMussawerSafiTopic: true
  },
  {
    topic: 'Rich Western nations demand net-zero pledges after burning coal for two industrial centuries',
    context: 'Developing economies point out historical carbon debt and refuse to trade village electricity for Western treaty applause.',
    source: 'fallback_mussawer_safi',
    category: 'SAFI_CLIMATE_WEST_HYPOCRISY',
    isMussawerSafiTopic: true
  },
  {
    topic: 'Turning a cricket handshake into treason shrinks world sport into a joyless political parade',
    context: 'Political boycotts over sports diplomacy punish fans and cricket itself more than any rival government.',
    source: 'fallback_mussawer_safi',
    category: 'SAFI_CRICKET_DIPLOMACY',
    isMussawerSafiTopic: true
  },
  {
    topic: 'State feminism on glossy posters collapses beside courtrooms and rural violence at home',
    context: 'Market feminism sells empowered CEOs and parades while ordinary rural, Dalit, and minority women fight for basic dignity.',
    source: 'fallback_mussawer_safi',
    category: 'SAFI_CAPITALISM_RIGHTS',
    isMussawerSafiTopic: true
  },
  {
    topic: 'Billions spent on foreign fighter jets buy deterrence headlines while citizen security stalls',
    context: 'Imported arms races consume public budgets while local towns still wait for clean clinics, schools, and open dialogue.',
    source: 'fallback_mussawer_safi',
    category: 'SAFI_SOUTH_ASIA_SECURITY',
    isMussawerSafiTopic: true
  },
  {
    topic: 'Secret corporate political funding turned noisy election speeches into quiet donor contracts',
    context: 'When big money buys campaign airtime and investigation agencies target critics, elections look loud while real choice shrinks.',
    source: 'fallback_mussawer_safi',
    category: 'SAFI_DEMOCRACY_POWER',
    isMussawerSafiTopic: true
  },
  {
    topic: 'Global powers lecture smaller nations on rules-based order while bypassing courts at will',
    context: 'Selective sanctions and selective outrage stripped Western lectures of moral credibility across the Global South.',
    source: 'fallback_mussawer_safi',
    category: 'SAFI_EMPIRE_GEOPOLITICS',
    isMussawerSafiTopic: true
  },
  {
    topic: 'Headline GDP pride hides an economy built on billionaire monopolies and fragile gig wages',
    context: 'Stock indexes hit records while workers without contracts borrow through phone apps to buy basic groceries.',
    source: 'fallback_mussawer_safi',
    category: 'SAFI_ECONOMIC_ILLUSION',
    isMussawerSafiTopic: true
  }
];

const WEAK_FILLER_OPENER_PATTERNS = [
  /^it\s+sounds\s+unreal\b/i,
  /^behind\s+(?:all\s+)?the\s+(?:loud|shiny)\b/i,
  /^few\s+people\s+know\b/i,
  /^one\s+crazy\b/i,
  /^a\s+(?:quiet|silent|weird|shocking)\s+(?:money|drain|math|economic|pattern)\b/i,
  /^most\s+people\s+(?:assume|miss|watch)\b/i,
  /^(?:in\s+a\s+(?:recent|new)\s+report|according\s+to\s+(?:a\s+)?(?:new|recent|latest)|breaking|today,|yesterday,)\b/i
];

export function hasWeakFillerOpener(text = '') {
  const clean = String(text || '').trim();
  if (!clean) return false;
  const firstLine = clean.split(/\n/)[0].trim();
  return WEAK_FILLER_OPENER_PATTERNS.some((pat) => pat.test(firstLine));
}

export function classifyMussawerBeat(title = '', context = '', defaultCategory = 'SAFI_EMPIRE_GEOPOLITICS') {
  const combined = `${title} ${context}`.toLowerCase();
  if (/\b(bollywood|cinema|film|media|propaganda|actor|tv|studio|censorship)\b/.test(combined)) {
    return 'SAFI_MEDIA_PROPAGANDA';
  }
  if (/\b(climate|coal|net-zero|carbon|emissions|treaty|paris|west)\b/.test(combined)) {
    return 'SAFI_CLIMATE_WEST_HYPOCRISY';
  }
  if (/\b(cricket|handshake|bcci|ipl|icc|stadium|match|sportsmanship|trophy)\b/.test(combined)) {
    return 'SAFI_CRICKET_DIPLOMACY';
  }
  if (/\b(feminism|women|dalit|minority|minorities|muslim|hindutva|rights|justice)\b/.test(combined)) {
    return 'SAFI_CAPITALISM_RIGHTS';
  }
  if (/\b(kashmir|south asia|rafale|missile|arms|border|deterrence|security)\b/.test(combined)) {
    return 'SAFI_SOUTH_ASIA_SECURITY';
  }
  if (/\b(raid|ed|enforcement directorate|bonds|election|court|bail|opposition|dissent|parliament)\b/.test(combined)) {
    return 'SAFI_DEMOCRACY_POWER';
  }
  if (/\b(billionaire|gdp|wages|gig|debt|poverty|growth|monopoly|capitalism)\b/.test(combined)) {
    return 'SAFI_ECONOMIC_ILLUSION';
  }
  if (/\b(empire|sanctions|global south|un|west|diplomacy|hegemony|narrative)\b/.test(combined)) {
    return 'SAFI_EMPIRE_GEOPOLITICS';
  }
  return defaultCategory;
}

/**
 * Evaluates any drafted post against @MussawerSafi's structural and rhetorical voice.
 *
 * @param {string} text
 * @param {{ minLength?: number, maxLength?: number, allowUrl?: boolean }} [options]
 * @returns {{ score: number, compliant: boolean, issues: string[], strengths: string[] }}
 */
export function auditMussawerStyle(text = '', options = {}) {
  const clean = String(text || '').trim();
  const minLength = Number(options.minLength) || 400;
  const maxLength = Number(options.maxLength) || 600;
  const issues = [];
  const strengths = [];

  if (!clean) {
    return { score: 0, compliant: false, issues: ['empty_text'], strengths: [] };
  }

  if (clean.length < minLength || clean.length > maxLength) {
    issues.push(`length_out_of_range:${clean.length}`);
  }

  if (/#[\p{L}\p{N}_]+/u.test(clean)) {
    issues.push('contains_hashtag');
  }

  if (/\p{Extended_Pictographic}/u.test(clean)) {
    issues.push('contains_emoji');
  }

  if (
    !options.allowUrl &&
    (/(?:https?:\/\/|www\.)\S+/i.test(clean) ||
      /\b[a-z0-9-]+\.(?:com|org|net|in|gov\.in|co\.in|pk|uk|edu|io)\/\S+/i.test(clean))
  ) {
    issues.push('contains_url');
  }

  if (hasWeakFillerOpener(clean)) {
    issues.push('weak_filler_opener');
  }

  if (/\b(?:sitting|watching|here)\s+in\s+pakistan\b|\bas\s+a\s+pakistani\b/i.test(clean)) {
    issues.push('self_announcing_cliche');
  }

  const lines = clean.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const firstBlock = clean.split(/\n\s*\n/)[0]?.trim() || clean;
  const lastBlock = clean.split(/\n\s*\n/).slice(-1)[0]?.trim() || clean;

  // 1. Thesis-contrast opener check
  if (
    /\bno\s+longer\b|\bnot\s+[^.!?\n]+\.\s*it\s+is\b|\bearlier\b[\s\S]{3,60}\bnow\b|\bif\s+[^.!?\n]+,\s*where\s+does\b|:\s*["“]/i.test(
      firstBlock
    )
  ) {
    strengths.push('thesis_contrast_opener');
  }

  // 2. Category-colon or Q&A punch check
  if (/\?[^.!?\n]{3,65}\./.test(clean) || /:\s*[^.\n]+,\s*[^.\n]+/.test(clean)) {
    strengths.push('qa_or_colon_punches');
  }

  // 3. Parallel triplets / escalating rhythm check
  if (
    /\btoday\b[\s\S]{3,50}\btomorrow\b|\bwhen\s+our\b[\s\S]{3,50}\bwhen\s+our\b|\bwho\s+[^.\n]+\.\s*[A-Z][^.\n]+\bwho\b|\bonly\s+if\b[\s\S]{5,80}\bonly\s+if\b|\bwhile\b[\s\S]{10,120},/i.test(
      clean
    )
  ) {
    strengths.push('parallel_rhythm');
  }

  // 4. Image vs reality contrast check
  if (
    /\bthis\s+is\s+not\b|\bit\s+is\s+not\b|\bsells\s+the\s+world\b|\bnot\s+punishing\b|\buntil\s+then\b|\bon\s+posters\b/i.test(
      clean
    )
  ) {
    strengths.push('image_vs_reality_contrast');
  }

  // 5. Symmetric antithesis or sharp closer check
  if (
    /\bonce\b[\s\S]{3,75}\bnow\b|\bwants\b[\s\S]{3,60}\bwants\b|\bnot\s+from\b[\s\S]{5,60}\bwill\s+come\s+when\b|\bchampion\s+of\b[\s\S]{3,60}\bprisoner\s+of\b|\b\?\s*$/i.test(
      lastBlock
    )
  ) {
    strengths.push('strong_closing_inversion');
  }

  if (lines.length >= 3) {
    strengths.push('clean_paragraph_stacking');
  }

  const penalty = issues.length * 25;
  const rawScore = 40 + strengths.length * 12 - penalty;
  const score = Math.max(0, Math.min(100, rawScore));

  return {
    score,
    compliant: issues.length === 0 && strengths.length >= 2,
    issues,
    strengths
  };
}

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

export function parseMussawerRss(xml = '', beatMeta = {}) {
  const results = [];
  const items = String(xml).match(/<item>[\s\S]*?<\/item>/g) || [];
  const defaultCat = beatMeta.id || 'SAFI_EMPIRE_GEOPOLITICS';

  for (const item of items.slice(0, 8)) {
    const rawTitle = (item.match(/<title><!\[CDATA\[(.*?)\]\]><\/title>/) || item.match(/<title>([\s\S]*?)<\/title>/))?.[1];
    if (!rawTitle) continue;
    let cleanTitle = decodeXmlEntities(rawTitle);
    let publisher = '';
    const dashIdx = cleanTitle.lastIndexOf(' - ');
    if (dashIdx > 15) {
      const tail = cleanTitle.slice(dashIdx + 3).trim();
      if (/^(?:news|opinion|editorial|explainer|analysis|video|podcast)$/i.test(tail)) {
        cleanTitle = cleanTitle.slice(0, dashIdx).trim();
      } else {
        publisher = tail;
        cleanTitle = cleanTitle.slice(0, dashIdx).trim();
      }
    }
    cleanTitle = cleanTitle.replace(/\s*[-–|]\s*(?:news|opinion|editorial|explainer|analysis|video|podcast)\s*$/i, '').replace(/[.!?]+$/, '').trim();
    if (cleanTitle.length < 22) continue;

    const category = classifyMussawerBeat(cleanTitle, publisher, defaultCat);
    results.push({
      topic: cleanTitle,
      context: `${beatMeta.label || category}${publisher ? ` (${publisher})` : ''}: ${cleanTitle}`,
      source: `daily_rss_${category.toLowerCase()}`,
      category,
      isIndiaTopic: false,
      isUsChinaWarTopic: false,
      isGlobalWarsTopic: false,
      isIndianPoliticsTopic: false,
      isMussawerSafiTopic: true
    });
  }
  return results;
}

function isSafiCacheValid(cache, now = new Date()) {
  if (!cache || !cache.fetchedAt || !Array.isArray(cache.liveTopics)) return false;
  const ageHours = (now.getTime() - new Date(cache.fetchedAt).getTime()) / 3_600_000;
  return Number.isFinite(ageHours) && ageHours >= 0 && ageHours <= CACHE_TTL_HOURS;
}

export async function getLiveMussawerBeatsSnapshot(forceRefresh = false) {
  if (!forceRefresh) {
    try {
      if (fs.existsSync(SAFI_CACHE_FILE)) {
        const cached = JSON.parse(fs.readFileSync(SAFI_CACHE_FILE, 'utf8'));
        if (isSafiCacheValid(cached)) {
          return cached;
        }
      }
    } catch {
      // ignore stale cache
    }
  }

  const settled = await Promise.allSettled(
    MUSSAWER_SAFI_BEATS.map(async (beat) => {
      const url = `https://news.google.com/rss/search?q=${encodeURIComponent(beat.query)}&hl=en-US&gl=US&ceid=US:en`;
      const res = await fetch(url, {
        redirect: 'follow',
        headers: { 'User-Agent': 'Mozilla/5.0 X_BOT/1.0' },
        signal: AbortSignal.timeout(4500)
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const xml = await res.text();
      return parseMussawerRss(xml, beat).slice(0, 2);
    })
  );

  const liveTopics = [];
  for (const r of settled) {
    if (r.status === 'fulfilled' && Array.isArray(r.value)) {
      liveTopics.push(...r.value);
    }
  }

  const snapshot = {
    fetchedAt: new Date().toISOString(),
    profile: MUSSAWER_SAFI_PROFILE,
    beats: MUSSAWER_SAFI_BEATS.map((b) => ({ id: b.id, label: b.label })),
    liveTopics,
    evergreenCount: MUSSAWER_SAFI_EVERGREEN_TOPICS.length
  };

  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(SAFI_CACHE_FILE, JSON.stringify(snapshot, null, 2), 'utf8');
  } catch {
    // non-fatal
  }

  return snapshot;
}

export function formatMussawerBrief(topic = '', snapshot = null) {
  const lower = String(topic || '').toLowerCase();
  const matched = [];

  if (snapshot && Array.isArray(snapshot.liveTopics)) {
    for (const item of snapshot.liveTopics) {
      if (!item?.topic) continue;
      const itemWords = item.topic.toLowerCase().split(/\s+/).filter((w) => w.length >= 4);
      if (itemWords.some((w) => lower.includes(w))) {
        matched.push(`- ${item.topic}: ${item.context}`);
      }
      if (matched.length >= 3) break;
    }
  }

  const exemplarLines = MUSSAWER_SAFI_EXEMPLARS.slice(0, 2)
    .map((ex) => `[${ex.patternName}]\n${ex.template}`)
    .join('\n\n');

  return [
    `STYLE BENCHMARK: ${MUSSAWER_SAFI_PROFILE.handle} (${MUSSAWER_SAFI_PROFILE.bio})`,
    matched.length > 0 ? `LIVE NARRATIVE SIGNALS:\n${matched.join('\n')}` : '',
    `RHETORICAL TEMPLATES TO EMULATE (NO VERBATIM COPYING):\n${exemplarLines}`
  ]
    .filter(Boolean)
    .join('\n\n');
}
