import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../src/config.js';
import { calculateXCharacterCount } from '../src/utils/validation.js';
import { INDIAN_POLITICS_SYSTEM_PROMPT as RULES_SYSTEM_PROMPT } from '../src/utils/simpleEnglish.js';
import { botSettings, FOCUS_MODES, normalizeFocusMode } from '../src/db/botSettings.js';
import { historyStore } from '../src/db/historyStore.js';
import {
  INDIAN_POLITICS_BEATS,
  CREDIBLE_INDIAN_NEWS_SOURCES,
  VERIFIED_POLITICAL_BASELINE_STORIES,
  isCredibleNewsSource,
  cleanSourceUrl,
  classifyPoliticalBeat,
  clusterAndVerifyPoliticalStories,
  auditPoliticalDraft,
  getLivePoliticalSnapshot,
  buildPoliticsTopicsFromVerifiedStories,
  formatPoliticalResearchBrief
} from '../src/integrations/indianPoliticsService.js';
import {
  getTrendingTopics,
  formatTrendsForWhatsApp,
  interleaveTrendsByCategory
} from '../src/generator/trendFetcher.js';
import {
  INDIAN_POLITICS_SYSTEM_PROMPT,
  INDIAN_POLITICS_BANK,
  createIndianPoliticsPostPrompt,
  formatPoliticalEntry,
  generateEnglishPost,
  generateRomanUrduFromEnglish,
  generatePlainUrduFromEnglish
} from '../src/generator/aiService.js';
import { whatsappWorkflow } from '../src/whatsapp/workflow.js';
import { startServer } from '../src/whatsapp/server.js';
import { postScheduler } from '../src/utils/scheduler.js';
import { keepAliveService } from '../src/utils/keepAlive.js';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const SETTINGS_FILE = path.join(DATA_DIR, 'bot_settings.json');
const TRENDS_CACHE_FILE = path.join(DATA_DIR, 'trends_cache.json');
const POLITICS_CACHE_FILE = path.join(DATA_DIR, 'indian_politics_cache.json');

function snapshotTestEnv() {
  return {
    settingsRaw: fs.existsSync(SETTINGS_FILE) ? fs.readFileSync(SETTINGS_FILE, 'utf8') : null,
    trendsCacheRaw: fs.existsSync(TRENDS_CACHE_FILE) ? fs.readFileSync(TRENDS_CACHE_FILE, 'utf8') : null,
    politicsCacheRaw: fs.existsSync(POLITICS_CACHE_FILE) ? fs.readFileSync(POLITICS_CACHE_FILE, 'utf8') : null,
    focusMode: botSettings.getFocusMode(),
    updatedAt: botSettings.updatedAt,
    updatedBy: botSettings.updatedBy,
    posts: [...historyStore.posts],
    seedTopics: Array.from(historyStore.seedTopics),
    fetch: globalThis.fetch,
    cfToken: process.env.CLOUDFLARE_API_TOKEN,
    cfAccount: process.env.CLOUDFLARE_ACCOUNT_ID,
    cfgCfToken: config.cloudflareApiToken,
    cfgCfAccount: config.cloudflareAccountId,
    gemini: process.env.GEMINI_API_KEY,
    grok: process.env.GROK_API_KEY,
    xai: process.env.XAI_API_KEY,
    groq: process.env.GROQ_API_KEY,
    ownerPhone: config.ownerPhoneNumber,
    wfPending: whatsappWorkflow.currentPendingPost,
    wfStatus: whatsappWorkflow.status,
    wfMenuState: whatsappWorkflow.menuState,
    wfLastTrends: whatsappWorkflow.lastShownTrends
  };
}

function restoreTestEnv(snap) {
  globalThis.fetch = snap.fetch;
  if (snap.cfToken !== undefined) process.env.CLOUDFLARE_API_TOKEN = snap.cfToken; else delete process.env.CLOUDFLARE_API_TOKEN;
  if (snap.cfAccount !== undefined) process.env.CLOUDFLARE_ACCOUNT_ID = snap.cfAccount; else delete process.env.CLOUDFLARE_ACCOUNT_ID;
  config.cloudflareApiToken = snap.cfgCfToken;
  config.cloudflareAccountId = snap.cfgCfAccount;
  if (snap.gemini !== undefined) process.env.GEMINI_API_KEY = snap.gemini; else delete process.env.GEMINI_API_KEY;
  if (snap.grok !== undefined) process.env.GROK_API_KEY = snap.grok; else delete process.env.GROK_API_KEY;
  if (snap.xai !== undefined) process.env.XAI_API_KEY = snap.xai; else delete process.env.XAI_API_KEY;
  if (snap.groq !== undefined) process.env.GROQ_API_KEY = snap.groq; else delete process.env.GROQ_API_KEY;
  config.ownerPhoneNumber = snap.ownerPhone;

  whatsappWorkflow.currentPendingPost = snap.wfPending;
  whatsappWorkflow.status = snap.wfStatus;
  whatsappWorkflow.menuState = snap.wfMenuState;
  whatsappWorkflow.lastShownTrends = snap.wfLastTrends;

  historyStore.posts = snap.posts;
  historyStore.seedTopics = new Set(snap.seedTopics);
  historyStore.rebuildIndexes();
  historyStore.save();

  botSettings.focusMode = snap.focusMode;
  botSettings.updatedAt = snap.updatedAt;
  botSettings.updatedBy = snap.updatedBy;
  if (snap.settingsRaw !== null) {
    fs.writeFileSync(SETTINGS_FILE, snap.settingsRaw, 'utf8');
  } else if (fs.existsSync(SETTINGS_FILE)) {
    fs.unlinkSync(SETTINGS_FILE);
  }

  if (snap.trendsCacheRaw !== null) {
    fs.writeFileSync(TRENDS_CACHE_FILE, snap.trendsCacheRaw, 'utf8');
  } else if (fs.existsSync(TRENDS_CACHE_FILE)) {
    fs.unlinkSync(TRENDS_CACHE_FILE);
  }

  if (snap.politicsCacheRaw !== null) {
    fs.writeFileSync(POLITICS_CACHE_FILE, snap.politicsCacheRaw, 'utf8');
  } else if (fs.existsSync(POLITICS_CACHE_FILE)) {
    fs.unlinkSync(POLITICS_CACHE_FILE);
  }
}

test('calculateXCharacterCount weights HTTPS URLs at 23 chars on X and enforces configurable 280 limit', () => {
  const longUrl = 'https://www.thehindu.com/news/national/parliament-debate-committee-review-2026-article-with-very-long-slug/12345678.ece';
  const prose = 'PRS data shows fewer bills routed to House committees while parties clash on delays. #Parliament';
  const sample = `${prose} ${longUrl}`;
  const metrics = calculateXCharacterCount(sample, { maxChars: 280 });

  assert.equal(metrics.maxChars, 280);
  // prose + space + 23-char URL weight
  assert.equal(metrics.weightedCount, prose.length + 1 + 23);
  assert.equal(metrics.isOverLimit, false);

  const overSample = `${'A'.repeat(260)} https://reuters.com/world/india/long-report`;
  const overMetrics = calculateXCharacterCount(overSample, { maxChars: 280 });
  assert.equal(overMetrics.weightedCount, 260 + 1 + 23);
  assert.equal(overMetrics.isOverLimit, true);
});

test('Indian politics service covers all 10 required beats and credible news source filtering', () => {
  assert.equal(INDIAN_POLITICS_BEATS.length, 10);
  assert.ok(CREDIBLE_INDIAN_NEWS_SOURCES.length >= 15);
  assert.equal(isCredibleNewsSource('The Hindu', 'https://www.thehindu.com/news/national/'), true);
  assert.equal(isCredibleNewsSource('Reuters', 'https://www.reuters.com/world/india/'), true);
  assert.equal(isCredibleNewsSource('WhatsApp Forward', 'https://whatsapp.com/channel/rumor'), false);
  assert.equal(isCredibleNewsSource('Random Blog', 'https://example.com/fake-scoop'), false);

  const cleaned = cleanSourceUrl('https://indianexpress.com/article/india/parliament-test/?utm_source=x&utm_medium=social&id=42');
  assert.equal(cleaned, 'https://indianexpress.com/article/india/parliament-test/?id=42');

  assert.equal(classifyPoliticalBeat('Rahul Gandhi demands national caste survey rollout'), 'POLITICS_CONGRESS_RAHUL');
  assert.equal(classifyPoliticalBeat('AAP faces Punjab fiscal deficit audit questions'), 'POLITICS_AAP_OPPOSITION');
  assert.equal(classifyPoliticalBeat('Election Commission hears Supreme Court petition on voter list'), 'POLITICS_ELECTIONS_PROMISES');
  assert.equal(classifyPoliticalBeat('India Pakistan Indus Waters treaty diplomatic exchange'), 'POLITICS_FOREIGN_POLICY');
  assert.equal(classifyPoliticalBeat('BJP chief ministers defend state cash welfare budget'), 'POLITICS_BJP');

  assert.match(RULES_SYSTEM_PROMPT, /Topics to Monitor/);
  assert.match(RULES_SYSTEM_PROMPT, /Verify information using multiple credible news sources/);
  assert.match(RULES_SYSTEM_PROMPT, /within 280 characters, including links/);
  assert.match(INDIAN_POLITICS_SYSTEM_PROMPT, /280 weighted characters/);
});

test('clusterAndVerifyPoliticalStories enforces >= 2 credible sources and SKIPS unverified or single-source stories', () => {
  const articles = [
    // Verified Story 1: corroborated by 2 independent credible outlets (The Hindu + Indian Express)
    {
      title: 'Parliament Standing Committee reviews new digital regulation bill amid opposition dissent',
      publisher: 'The Hindu',
      url: 'https://www.thehindu.com/news/national/parliament-digital-bill-review/',
      summary: 'Opposition MPs sought tighter privacy safeguards while ruling party MPs backed compliance timelines.'
    },
    {
      title: 'Digital regulation bill sent to Parliament committee as opposition seeks privacy revisions',
      publisher: 'The Indian Express',
      url: 'https://indianexpress.com/article/india/digital-regulation-parliament-committee/'
    },
    // Unverified Story 2: single credible source only (must be skipped!)
    {
      title: 'Cabinet weighs surprise overhaul of regional railway board rules',
      publisher: 'NDTV',
      url: 'https://www.ndtv.com/india-news/cabinet-railway-board-draft'
    },
    // Uncredible / Fake rumor Story 3: non-credible domain (must be skipped!)
    {
      title: 'Unverified viral leak claims secret minister resignation tonight',
      publisher: 'WhatsApp Rumor',
      url: 'https://example.com/viral-leak'
    },
    // Duplicate same outlet (The Hindu reporting twice cannot verify a story by itself!)
    {
      title: 'State chief minister announces new municipal tax waiver committee',
      publisher: 'The Hindu',
      url: 'https://www.thehindu.com/news/cities/tax-waiver-1'
    },
    {
      title: 'Chief minister names officials to state municipal tax waiver committee',
      publisher: 'The Hindu',
      url: 'https://www.thehindu.com/news/cities/tax-waiver-2'
    }
  ];

  const result = clusterAndVerifyPoliticalStories(articles, { minCredibleSources: 2 });
  assert.equal(result.verifiedStories.length, 1);
  assert.equal(result.verifiedStories[0].isVerified, true);
  assert.equal(result.verifiedStories[0].credibleSourceCount, 2);
  assert.match(result.verifiedStories[0].primarySourceUrl, /^https:\/\/(?:www\.thehindu\.com|indianexpress\.com)\//);

  // Single-source, same-outlet duplicate, and uncredible rumor were all skipped
  assert.equal(result.skippedStories.length, 3);
  assert.ok(result.skippedStories.some(s => s.skippedReason === 'UNVERIFIED_SINGLE_SOURCE'));
  assert.ok(result.skippedStories.some(s => s.skippedReason === 'UNCREDIBLE_OR_UNVERIFIED_SOURCE'));
});

test('auditPoliticalDraft enforces <=280 weighted limit, zero emojis, source URL, and allegation vs fact rules', () => {
  const goodDraft = 'PRS data shows fewer bills routed to committees amid walkouts. Opposition alleges rushed laws; ruling coalition blames disruptions. https://prsindia.org/parliamenttrack #Parliament';
  const goodAudit = auditPoliticalDraft(goodDraft);
  assert.equal(goodAudit.compliant, true, `Expected compliant draft, got: ${goodAudit.reasons.join(', ')}`);
  assert.ok(goodAudit.metrics.weightedCount <= 280);

  const emojiDraft = `${goodDraft} 🚨🔥`;
  const emojiAudit = auditPoliticalDraft(emojiDraft);
  assert.equal(emojiAudit.compliant, false);
  assert.ok(emojiAudit.reasons.includes('contains_unnecessary_emoji'));

  const noLinkDraft = 'Parliament debate stalled over key legislation while BJP and Congress traded sharp remarks on House rules today. #IndianPolitics';
  const noLinkAudit = auditPoliticalDraft(noLinkDraft);
  assert.equal(noLinkAudit.compliant, false);
  assert.ok(noLinkAudit.reasons.includes('missing_credible_source_link'));

  const unhedgedAccusationDraft = 'Minister took bribery and money laundering cash in contract deal. https://www.thehindu.com/news/national/ #India';
  const unhedgedAudit = auditPoliticalDraft(unhedgedAccusationDraft);
  assert.equal(unhedgedAudit.compliant, false);
  assert.ok(unhedgedAudit.reasons.includes('unhedged_allegation_stated_as_fact'));

  const hedgedAccusationDraft = 'CBI probe investigates alleged bribery in excise policy row; accused leaders deny charges and await court ruling. https://www.thehindu.com/news/national/ #IndianPolitics';
  const hedgedAudit = auditPoliticalDraft(hedgedAccusationDraft);
  assert.equal(hedgedAudit.compliant, true, `Expected hedged draft compliant, got: ${hedgedAudit.reasons.join(', ')}`);
});

test('formatPoliticalEntry trims over-280 text cleanly while stripping emojis and keeping source link + hashtags', () => {
  const longText = '🔥 BREAKING: Parliament witnessed intense debate today as treasury and opposition benches clashed over whether key regulatory bills received proper standing committee review across Lok Sabha and Rajya Sabha sessions before passage. Opposition MPs demanded JPC scrutiny while ministers insisted amendments reflected consultation and urgent public priorities for citizens nationwide. https://www.thehindu.com/news/national/ #IndianPolitics #Parliament #ExtraIgnoredTag';
  const formatted = formatPoliticalEntry(longText);

  assert.equal(formatted.isOverLimit, false);
  assert.ok(formatted.weightedCount <= 280);
  assert.equal(/\p{Extended_Pictographic}/u.test(formatted.fullPost), false);
  assert.ok(formatted.fullPost.includes('https://www.thehindu.com/news/national/'));
  assert.ok(formatted.fullPost.includes('#IndianPolitics'));
  assert.equal(formatted.fullPost.includes('#ExtraIgnoredTag'), false);
});

test('Baseline political stories cover all 10 beats with zero emojis, <=280 weighted limit, and valid compliance', () => {
  const beatIdsSeen = new Set();
  for (const story of VERIFIED_POLITICAL_BASELINE_STORIES) {
    beatIdsSeen.add(story.beatCategory);
    const audit = auditPoliticalDraft(story.samplePost, { expectedSourceUrl: story.primarySourceUrl });
    assert.equal(audit.compliant, true, `Story ${story.storyId} failed compliance: ${audit.reasons.join(', ')}`);
    assert.ok(story.credibleSourceCount >= 2);
  }
  assert.equal(beatIdsSeen.size, 10, 'Expected all 10 monitored beats represented');
  assert.equal(INDIAN_POLITICS_BANK.length, VERIFIED_POLITICAL_BASELINE_STORIES.length);

  const topics = buildPoliticsTopicsFromVerifiedStories({ verifiedStories: VERIFIED_POLITICAL_BASELINE_STORIES });
  const interleaved = interleaveTrendsByCategory(topics, { focusMode: FOCUS_MODES.INDIAN_POLITICS });
  assert.equal(interleaved.length, 10);
  const cats = new Set(interleaved.map(t => t.category));
  assert.equal(cats.size, 10);
});

test('botSettings supports INDIAN_POLITICS Option 4 switching and prompt creation', () => {
  const snap = snapshotTestEnv();
  try {
    assert.equal(normalizeFocusMode('4'), FOCUS_MODES.INDIAN_POLITICS);
    assert.equal(normalizeFocusMode('politics'), FOCUS_MODES.INDIAN_POLITICS);
    assert.equal(normalizeFocusMode('indian politics'), FOCUS_MODES.INDIAN_POLITICS);

    const switched = botSettings.setFocusMode('4', 'test');
    assert.equal(switched.focusMode, FOCUS_MODES.INDIAN_POLITICS);
    assert.equal(botSettings.isIndianPoliticsMode(), true);

    const researchBrief = formatPoliticalResearchBrief('', null, VERIFIED_POLITICAL_BASELINE_STORIES[0]);
    const prompt = createIndianPoliticsPostPrompt(
      VERIFIED_POLITICAL_BASELINE_STORIES[0].title,
      VERIFIED_POLITICAL_BASELINE_STORIES[0].summary,
      ['Previous Old Story'],
      researchBrief,
      '#IndianPolitics',
      'POLITICS_MODI_GOVT'
    );
    assert.match(prompt, /280 characters/);
    assert.match(prompt, /CONFIRMED FACTS/);
    assert.match(prompt, /RESPONSES FROM POLITICIANS \/ PARTIES INVOLVED/);
  } finally {
    restoreTestEnv(snap);
  }
});

test('INDIAN_POLITICS generates non-duplicate, <=280 compliant posts across beats offline and skips unverified selected trends', async () => {
  const snap = snapshotTestEnv();
  try {
    delete process.env.CLOUDFLARE_API_TOKEN;
    delete process.env.CLOUDFLARE_ACCOUNT_ID;
    config.cloudflareApiToken = '';
    config.cloudflareAccountId = '';
    delete process.env.GEMINI_API_KEY;
    delete process.env.GROK_API_KEY;
    delete process.env.XAI_API_KEY;
    delete process.env.GROQ_API_KEY;

    // Mock fetch to simulate RSS returning 1 unverified single-source rumor + fallback to curated verified bank
    globalThis.fetch = async () => ({
      ok: true,
      text: async () => `
        <rss><channel>
          <item>
            <title>Single uncorroborated rumor about surprise poll date - Unknown Blog</title>
            <link>https://example.com/rumor</link>
            <source url="https://example.com">Unknown Blog</source>
          </item>
        </channel></rss>
      `
    });

    historyStore.posts = [];
    historyStore.seedTopics = new Set();
    historyStore.rebuildIndexes();
    historyStore.save();
    botSettings.setFocusMode(FOCUS_MODES.INDIAN_POLITICS, 'test');

    // Attempt with an explicitly unverified selectedTrend — bot MUST skip it and pick a verified story instead
    const unverifiedCandidate = {
      topic: 'Unverified single-source claim that should be skipped immediately',
      isVerified: false,
      isIndianPoliticsTopic: true,
      category: 'POLITICS_BJP'
    };

    const generatedTopics = new Set();
    const generatedBeats = new Set();

    for (let i = 0; i < 4; i++) {
      const res = await generateEnglishPost('', '', null, false, i === 0 ? { selectedTrend: unverifiedCandidate } : {});
      assert.notEqual(res.topic, unverifiedCandidate.topic, 'Unverified story must be skipped!');
      assert.ok(res.english.weightedCount <= 280, `Weighted X length exceeded 280: ${res.english.weightedCount}`);
      assert.ok(res.english.sourceUrl.startsWith('https://'), 'Must include credible source link');
      assert.equal(auditPoliticalDraft(res.english.fullPost, { expectedSourceUrl: res.english.sourceUrl }).compliant, true);
      assert.equal(generatedTopics.has(res.topic), false, `Duplicate topic generated: ${res.topic}`);
      generatedTopics.add(res.topic);
      generatedBeats.add(res.category);

      // Verify Roman Urdu & Plain Urdu translations for the <=280 political post also succeed offline within 280 X chars
      if (i === 0) {
        const roman = await generateRomanUrduFromEnglish(res.english, res.topic);
        assert.ok(roman.weightedCount <= 280);
        assert.ok(roman.fullPost.includes(res.english.sourceUrl));

        const urdu = await generatePlainUrduFromEnglish(res.english, res.topic);
        assert.ok(urdu.weightedCount <= 280);
        assert.ok(urdu.fullPost.includes(res.english.sourceUrl));
      }
    }

    assert.ok(generatedBeats.size >= 3, `Expected multiple political beats covered, got: ${Array.from(generatedBeats).join(', ')}`);

    // Snapshot endpoint helper check: unverified blog item was skipped
    const liveSnap = await getLivePoliticalSnapshot(true);
    assert.ok(liveSnap.liveSkippedUnverifiedCount >= 1);
  } finally {
    restoreTestEnv(snap);
  }
});

test('Cloudflare AI 2-pass compliance polish tightens over-280 emoji draft into compliant <=280 X political post', async () => {
  const snap = snapshotTestEnv();
  try {
    process.env.CLOUDFLARE_API_TOKEN = 'test-cf-token';
    process.env.CLOUDFLARE_ACCOUNT_ID = 'test-cf-account';
    config.cloudflareApiToken = 'test-cf-token';
    config.cloudflareAccountId = 'test-cf-account';

    historyStore.posts = [];
    historyStore.seedTopics = new Set();
    historyStore.rebuildIndexes();
    historyStore.save();
    botSettings.setFocusMode(FOCUS_MODES.INDIAN_POLITICS, 'test');

    let cfCallCount = 0;
    globalThis.fetch = async (url) => {
      const u = String(url);
      if (u.includes('api.cloudflare.com')) {
        cfCallCount += 1;
        if (cfCallCount === 1) {
          // Pass 1 returns a verbose, >280 draft with an emoji and no source link -> should trigger Pass 2 polish!
          return {
            ok: true,
            json: async () => ({
              success: true,
              result: {
                response: JSON.stringify({
                  topic: 'Parliament committee scrutiny declines amid heated sessions',
                  subtopic: 'Legislative oversight vs floor disruptions',
                  category: 'POLITICS_PARLIAMENT_LAWS',
                  text: '🚨 Parliament bills are facing far less standing committee scrutiny over the past year while walkouts and adjournments keep rising across Lok Sabha and Rajya Sabha sittings, sparking strong objections from opposition parties while ruling coalition leaders blame constant opposition disruptions on the House floor for delaying formal debates and policy revisions across ministries.'
                })
              }
            })
          };
        }
        // Pass 2 returns a crisp <= 280 compliant political post with credible source link & hashtag
        return {
          ok: true,
          json: async () => ({
            success: true,
            result: {
              response: JSON.stringify({
                topic: 'Parliament committee scrutiny declines amid heated sessions',
                subtopic: 'Legislative oversight vs floor disruptions',
                category: 'POLITICS_PARLIAMENT_LAWS',
                text: 'PRS data confirms fewer major bills sent to House committees. Opposition alleges rushed laws; ruling benches blame floor disruptions. Who wins when debate shrinks? https://prsindia.org/parliamenttrack #Parliament'
              })
            }
          })
        };
      }
      // RSS calls empty -> verified baseline stories used
      return { ok: true, text: async () => '<rss><channel></channel></rss>' };
    };

    const res = await generateEnglishPost('', '', null, false, {
      selectedTrend: buildPoliticsTopicsFromVerifiedStories(null).find(t => t.category === 'POLITICS_PARLIAMENT_LAWS')
    });

    assert.equal(cfCallCount, 2, 'Expected Pass 2 polish when Pass 1 violated <=280 / emoji / missing link rules');
    assert.ok(res.english.weightedCount <= 280);
    assert.equal(/\p{Extended_Pictographic}/u.test(res.english.fullPost), false);
    assert.ok(res.english.fullPost.includes('https://prsindia.org/parliamenttrack'));
    assert.ok(res.english.fullPost.includes('#Parliament'));
    assert.match(res.provider, /Indian Politics/);
  } finally {
    restoreTestEnv(snap);
  }
});

test('WhatsApp Bot Settings Option 4 & HTTP API switch seamlessly into INDIAN_POLITICS mode', async () => {
  const snap = snapshotTestEnv();
  let server = null;
  try {
    delete process.env.CLOUDFLARE_API_TOKEN;
    delete process.env.CLOUDFLARE_ACCOUNT_ID;
    config.cloudflareApiToken = '';
    config.cloudflareAccountId = '';
    delete process.env.GEMINI_API_KEY;
    delete process.env.GROK_API_KEY;
    delete process.env.XAI_API_KEY;
    delete process.env.GROQ_API_KEY;
    config.ownerPhoneNumber = '923001112233';

    globalThis.fetch = async () => ({ ok: true, text: async () => '<rss><channel></channel></rss>' });
    historyStore.posts = [];
    historyStore.seedTopics = new Set();
    historyStore.rebuildIndexes();
    historyStore.save();
    botSettings.reset();
    whatsappWorkflow.currentPendingPost = null;
    whatsappWorkflow.status = 'IDLE';
    whatsappWorkflow.resetTransientMenus();

    // 1. WhatsApp Menu 1 -> 4 (Bot Settings) -> 4 (Indian Politics News Bot)
    const openSettings = await whatsappWorkflow.handleOwnerReply('4', '923001112233');
    assert.equal(openSettings.action, 'AWAITING_BOT_SETTINGS');
    assert.match(openSettings.message, /Indian Politics News Bot/);

    const pickPolitics = await whatsappWorkflow.handleOwnerReply('4', '923001112233');
    assert.equal(pickPolitics.action, 'BOT_MODE_UPDATED');
    assert.equal(pickPolitics.focusMode, FOCUS_MODES.INDIAN_POLITICS);
    assert.equal(botSettings.getFocusMode(), FOCUS_MODES.INDIAN_POLITICS);

    // 2. View trends in WhatsApp (`2`) shows verified multi-source Indian politics stories
    const trendsReply = await whatsappWorkflow.handleOwnerReply('2', '923001112233');
    assert.equal(trendsReply.action, 'TRENDS_LIST');
    assert.match(trendsReply.message, /Indian Politics — Verified Multi-Source Stories/);
    const formatted = formatTrendsForWhatsApp(trendsReply.trends);
    assert.match(formatted, /sources\]/);

    // 3. Direct mode switch command returns cleanly back to India and back to Politics
    const backIndia = await whatsappWorkflow.handleOwnerReply('mode india', '923001112233');
    assert.equal(backIndia.focusMode, FOCUS_MODES.INDIA);
    const directPolitics = await whatsappWorkflow.handleOwnerReply('mode politics', '923001112233');
    assert.equal(directPolitics.focusMode, FOCUS_MODES.INDIAN_POLITICS);

    // 4. HTTP server API routes for /settings, /status, /politics-data, /trends
    server = startServer(0);
    await new Promise(resolve => {
      if (server.listening) return resolve();
      server.once('listening', resolve);
    });
    const addr = server.address();
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    // Restore original fetch locally for localhost HTTP test calls
    const realFetch = snap.fetch;
    const statusRes = await realFetch(`${baseUrl}/status`).then(r => r.json());
    assert.equal(statusRes.botSettings.focusMode, FOCUS_MODES.INDIAN_POLITICS);
    assert.equal(statusRes.contentEngine.mode, 'INDIAN_POLITICAL_NEWS_MULTI_SOURCE_280_ENGINE');
    assert.equal(statusRes.contentEngine.monitoredBeats.length, 10);

    const polDataRes = await realFetch(`${baseUrl}/politics-data`).then(r => r.json());
    assert.equal(polDataRes.success, true);
    assert.equal(polDataRes.snapshot.beats.length, 10);

    const trendsHttp = await realFetch(`${baseUrl}/trends?mode=INDIAN_POLITICS`).then(r => r.json());
    assert.equal(trendsHttp.success, true);
    assert.equal(trendsHttp.focusMode, FOCUS_MODES.INDIAN_POLITICS);
    assert.ok(trendsHttp.trends.every(t => t.isVerified === true));
  } finally {
    if (server) {
      await new Promise(resolve => server.close(resolve));
    }
    postScheduler.stop();
    keepAliveService.stop();
    restoreTestEnv(snap);
  }
});
