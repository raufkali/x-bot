import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../src/config.js';
import { botSettings, FOCUS_MODES, normalizeFocusMode } from '../src/db/botSettings.js';
import { historyStore } from '../src/db/historyStore.js';
import {
  ONGOING_WAR_ZONES,
  GLOBAL_WARS_FACTS,
  getLiveGlobalWarsSnapshot,
  matchRelevantGlobalWarFactsForTopic,
  formatGlobalWarsFactsBrief,
  buildGlobalWarsDataTopics
} from '../src/integrations/globalWarsDataService.js';
import {
  GLOBAL_WARS_RULES,
  auditDraftForSimplification,
  hasSelfAnnouncingLocationCliche
} from '../src/utils/simpleEnglish.js';
import {
  getTodayDateKey,
  isCacheValidForToday,
  classifyGlobalWarCategory,
  parseGlobalWarsCategoryRss,
  interleaveTrendsByCategory,
  getTrendingTopics,
  formatTrendsForWhatsApp
} from '../src/generator/trendFetcher.js';
import {
  GLOBAL_WARS_BANK,
  GLOBAL_WARS_SYSTEM_PROMPT,
  createGlobalWarsPostPrompt,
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
const GLOBAL_WARS_CACHE_FILE = path.join(DATA_DIR, 'global_wars_data_cache.json');

const EXPECTED_WAR_CATEGORIES = [
  'WAR_YEMEN_RED_SEA',
  'WAR_SUDAN_CIVIL_WAR',
  'WAR_ISRAEL_LEBANON',
  'WAR_MYANMAR_CIVIL_WAR',
  'WAR_DR_CONGO',
  'WAR_ETHIOPIA_TIGRAY',
  'WAR_PAKISTAN_AFGHANISTAN'
];

function snapshotTestEnv() {
  return {
    settingsRaw: fs.existsSync(SETTINGS_FILE) ? fs.readFileSync(SETTINGS_FILE, 'utf8') : null,
    trendsCacheRaw: fs.existsSync(TRENDS_CACHE_FILE) ? fs.readFileSync(TRENDS_CACHE_FILE, 'utf8') : null,
    globalWarsCacheRaw: fs.existsSync(GLOBAL_WARS_CACHE_FILE) ? fs.readFileSync(GLOBAL_WARS_CACHE_FILE, 'utf8') : null,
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
    wfMenuState: whatsappWorkflow.menuState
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

  if (snap.globalWarsCacheRaw !== null) {
    fs.writeFileSync(GLOBAL_WARS_CACHE_FILE, snap.globalWarsCacheRaw, 'utf8');
  } else if (fs.existsSync(GLOBAL_WARS_CACHE_FILE)) {
    fs.unlinkSync(GLOBAL_WARS_CACHE_FILE);
  }
}

test('botSettings normalizes GLOBAL_WARS aliases, persists to disk, and keeps INDIA/US_CHINA_WAR intact', () => {
  const snap = snapshotTestEnv();

  try {
    botSettings.reset();
    assert.equal(botSettings.getFocusMode(), FOCUS_MODES.INDIA);
    assert.equal(botSettings.isGlobalWarsMode(), false);

    assert.equal(normalizeFocusMode('3'), FOCUS_MODES.GLOBAL_WARS);
    assert.equal(normalizeFocusMode('global_wars'), FOCUS_MODES.GLOBAL_WARS);
    assert.equal(botSettings.normalizeFocusMode('ongoing wars'), FOCUS_MODES.GLOBAL_WARS);
    assert.equal(botSettings.normalizeFocusMode('wars'), FOCUS_MODES.GLOBAL_WARS);
    assert.equal(botSettings.normalizeFocusMode('conflicts'), FOCUS_MODES.GLOBAL_WARS);

    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(TRENDS_CACHE_FILE, JSON.stringify({ focusMode: 'INDIA', trends: [] }), 'utf8');

    const switched = botSettings.setFocusMode('GLOBAL_WARS', 'test_runner');
    assert.equal(switched.focusMode, FOCUS_MODES.GLOBAL_WARS);
    assert.equal(switched.previousMode, FOCUS_MODES.INDIA);
    assert.equal(switched.changed, true);
    assert.equal(botSettings.isGlobalWarsMode(), true);
    assert.equal(fs.existsSync(TRENDS_CACHE_FILE), false);

    const persisted = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
    assert.equal(persisted.focusMode, FOCUS_MODES.GLOBAL_WARS);

    const modes = botSettings.listModes();
    assert.deepEqual(modes.map(m => m.id), ['INDIA', 'US_CHINA_WAR', 'GLOBAL_WARS', 'INDIAN_POLITICS', 'MUSSAWER_SAFI']);
  } finally {
    restoreTestEnv(snap);
  }
});

test('globalWarsDataService covers all 7 ongoing conflicts, fetches ReliefWeb updates safely, and matches facts', async () => {
  const snap = snapshotTestEnv();

  try {
    assert.equal(ONGOING_WAR_ZONES.length, 7);
    assert.deepEqual(ONGOING_WAR_ZONES.map(z => z.id), EXPECTED_WAR_CATEGORIES);
    assert.equal(GLOBAL_WARS_FACTS.length, 14);

    for (const warId of EXPECTED_WAR_CATEGORIES) {
      const factsForWar = GLOBAL_WARS_FACTS.filter(f => f.category === warId);
      assert.equal(factsForWar.length, 2, `Expected 2 facts for ${warId}`);
    }

    globalThis.fetch = async (url) => {
      if (String(url).includes('api.reliefweb.int')) {
        return new Response(JSON.stringify({
          data: [
            {
              fields: {
                title: 'Sudan Situation Report: Food access worsens in Darfur and Gezira',
                country: [{ name: 'Sudan' }],
                date: { created: '2026-11-29T10:00:00+00:00' }
              }
            },
            {
              fields: {
                title: 'Myanmar Displacement Snapshot: Over 3.5 million forced from homes',
                country: [{ name: 'Myanmar' }],
                date: { created: '2026-11-29T08:00:00+00:00' }
              }
            }
          ]
        }), { status: 200 });
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    const liveSnap = await getLiveGlobalWarsSnapshot(true);
    assert.equal(liveSnap.liveReports.length, 2);

    const sudanBrief = formatGlobalWarsFactsBrief('Sudan Army vs RSF Darfur hunger', liveSnap);
    assert.ok(sudanBrief.includes('25 million') || sudanBrief.includes('11 million'));
    assert.ok(sudanBrief.includes('Sudan Situation Report'));

    const pakAfghanFacts = matchRelevantGlobalWarFactsForTopic('Pakistan Afghanistan Torkham border closure', liveSnap);
    assert.ok(pakAfghanFacts.some(f => f.includes('Torkham')));

    const dataTopics = buildGlobalWarsDataTopics(liveSnap);
    assert.equal(dataTopics.length, 14);
    assert.ok(dataTopics.every(t => t.category === 'GLOBAL_WARS_DATA' && t.isGlobalWarsTopic === true));
  } finally {
    restoreTestEnv(snap);
  }
});

test('GLOBAL_WARS_RULES, prompts, and every GLOBAL_WARS_BANK entry cover all 7 wars in 400-600 easy-English 3-part layout', () => {
  assert.ok(GLOBAL_WARS_RULES.includes('Yemen–Red Sea'));
  assert.ok(GLOBAL_WARS_RULES.includes('Sudan civil war'));
  assert.ok(GLOBAL_WARS_RULES.includes('Israel–Lebanon'));
  assert.ok(GLOBAL_WARS_RULES.includes('Myanmar civil war'));
  assert.ok(GLOBAL_WARS_RULES.includes('DR Congo conflict'));
  assert.ok(GLOBAL_WARS_RULES.includes('Ethiopia–Tigray'));
  assert.ok(GLOBAL_WARS_RULES.includes('Pakistan–Afghanistan'));
  assert.ok(GLOBAL_WARS_SYSTEM_PROMPT.includes('400 and 560 characters'));

  const prompt = createGlobalWarsPostPrompt('Sudan fighting hits farm towns', '25M need food', [], '- Over 11 million displaced');
  assert.ok(prompt.includes('ONGOING GLOBAL WARS'));
  assert.ok(prompt.includes('Over 11 million displaced'));

  assert.equal(GLOBAL_WARS_BANK.length, 14);
  const categories = new Set();

  for (const item of GLOBAL_WARS_BANK) {
    categories.add(item.category);
    const engText = item.english.text;
    const blocks = engText.split(/\n\s*\n/);
    assert.equal(blocks.length, 3, `Entry "${item.topic}" must have 3 blocks`);
    assert.ok(engText.length >= 400 && engText.length <= 600, `English len ${engText.length} out of 400-600 for "${item.topic}"`);
    assert.equal(engText.includes('#'), false);
    assert.equal(hasSelfAnnouncingLocationCliche(engText), false);
    assert.equal(/\b(india|indian|indians)\b/i.test(engText), false, `Global war entry "${item.topic}" must not drift into India`);

    if (item.category !== 'WAR_PAKISTAN_AFGHANISTAN') {
      assert.equal(/\bpakistan\b/i.test(engText), false, `Non Pak-Afghan war "${item.topic}" must not mention Pakistan`);
    } else {
      assert.ok(/\bpakistan\b/i.test(engText) && /\bafghanistan\b/i.test(engText));
    }

    const audit = auditDraftForSimplification(engText);
    assert.equal(audit.needsPolish, false, `Entry "${item.topic}" failed audit: ${audit.reasons.join(', ')}`);

    if (item.romanUrdu?.text) {
      const ru = item.romanUrdu.text;
      assert.equal(ru.split(/\n\s*\n/).length, 3, `Roman Urdu "${item.topic}" must have 3 blocks`);
      assert.ok(ru.length >= 400 && ru.length <= 600, `Roman Urdu len ${ru.length} out of 400-600 for "${item.topic}"`);
      assert.equal(hasSelfAnnouncingLocationCliche(ru), false);
    }
    if (item.plainUrdu?.text) {
      const pu = item.plainUrdu.text;
      assert.equal(pu.split(/\n\s*\n/).length, 3, `Plain Urdu "${item.topic}" must have 3 blocks`);
      assert.ok(pu.length >= 400 && pu.length <= 600, `Plain Urdu len ${pu.length} out of 400-600 for "${item.topic}"`);
      assert.equal(hasSelfAnnouncingLocationCliche(pu), false);
    }
  }

  for (const warId of EXPECTED_WAR_CATEGORIES) {
    assert.ok(categories.has(warId), `Missing ${warId} in GLOBAL_WARS_BANK`);
  }
});

test('GLOBAL_WARS trendFetcher classifies all 7 wars, isolates cache, puts live war beats ahead of GLOBAL_WARS_DATA, and formats WhatsApp header', async () => {
  const snap = snapshotTestEnv();

  try {
    const now = new Date('2026-11-30T10:00:00.000Z');
    const indiaCache = {
      fetchedAt: now.toISOString(),
      fetchedDate: getTodayDateKey(now, 'Asia/Kolkata'),
      focusMode: FOCUS_MODES.INDIA,
      trends: [{ topic: 'India topic', category: 'INDIA_JOBS_YOUTH' }]
    };
    assert.equal(isCacheValidForToday(indiaCache, now, 'Asia/Kolkata', FOCUS_MODES.GLOBAL_WARS), false);

    assert.equal(classifyGlobalWarCategory('Houthi attacks force Red Sea cargo ships to reroute', ''), 'WAR_YEMEN_RED_SEA');
    assert.equal(classifyGlobalWarCategory('Sudanese Army and RSF clash near Khartoum', ''), 'WAR_SUDAN_CIVIL_WAR');
    assert.equal(classifyGlobalWarCategory('Israel Hezbollah strikes continue across southern Lebanon', ''), 'WAR_ISRAEL_LEBANON');
    assert.equal(classifyGlobalWarCategory('Myanmar military airstrikes hit resistance villages', ''), 'WAR_MYANMAR_CIVIL_WAR');
    assert.equal(classifyGlobalWarCategory('DR Congo M23 rebel clashes force camps around Goma', ''), 'WAR_DR_CONGO');
    assert.equal(classifyGlobalWarCategory('Ethiopia federal and Tigrayan forces report renewed clashes', ''), 'WAR_ETHIOPIA_TIGRAY');
    assert.equal(classifyGlobalWarCategory('Pakistan Afghanistan border forces trade fire near Torkham', ''), 'WAR_PAKISTAN_AFGHANISTAN');

    const rssXml = `<rss version="2.0"><channel>
      <item><title>Torkham border closure leaves cargo trucks and patients stranded - Dawn</title></item>
    </channel></rss>`;
    const parsed = parseGlobalWarsCategoryRss(rssXml, { category: 'WAR_PAKISTAN_AFGHANISTAN', source: 'daily_rss_war_pak_afghan' });
    assert.equal(parsed.length, 1);
    assert.equal(parsed[0].category, 'WAR_PAKISTAN_AFGHANISTAN');
    assert.equal(parsed[0].isGlobalWarsTopic, true);

    const mixed = [
      { topic: 'Static monitoring metric', category: 'GLOBAL_WARS_DATA', warCategory: 'WAR_YEMEN_RED_SEA', isGlobalWarsTopic: true },
      ...parsed,
      { topic: 'Sudan fighting blocks grain farms', category: 'WAR_SUDAN_CIVIL_WAR', isGlobalWarsTopic: true }
    ];
    const interleaved = interleaveTrendsByCategory(mixed, { daySeed: 0, maxItems: 10, focusMode: FOCUS_MODES.GLOBAL_WARS });
    assert.notEqual(interleaved[0].category, 'GLOBAL_WARS_DATA');
    assert.notEqual(interleaved[0].category, interleaved[1].category);

    const waText = formatTrendsForWhatsApp(interleaved, FOCUS_MODES.GLOBAL_WARS);
    assert.ok(waText.includes("Today's 7 Ongoing Wars"));
    assert.ok(waText.includes('Bot Settings'));

    botSettings.setFocusMode(FOCUS_MODES.GLOBAL_WARS, 'test');
    globalThis.fetch = async () => { throw new Error('Offline mode'); };
    const topics = await getTrendingTopics(true);
    assert.ok(topics.length >= 14);
    assert.ok(topics.every(t => t.isGlobalWarsTopic === true && t.isIndiaTopic === false && t.isUsChinaWarTopic === false));
    for (const warId of EXPECTED_WAR_CATEGORIES) {
      assert.ok(topics.some(t => t.category === warId), `Live/fallback trends missing ${warId}`);
    }
  } finally {
    restoreTestEnv(snap);
  }
});

test('GLOBAL_WARS generation: Cloudflare Pass 2 polish handles news/jargon, allows Pak-Afghan on-topic, rotates all 7 wars offline, and restores INDIA', async () => {
  const snap = snapshotTestEnv();
  historyStore.reset();

  try {
    botSettings.setFocusMode(FOCUS_MODES.GLOBAL_WARS, 'test');

    process.env.CLOUDFLARE_API_TOKEN = 'test-cf-token';
    process.env.CLOUDFLARE_ACCOUNT_ID = 'test-cf-acct';
    config.cloudflareApiToken = 'test-cf-token';
    config.cloudflareAccountId = 'test-cf-acct';
    delete process.env.GEMINI_API_KEY;
    delete process.env.GROK_API_KEY;
    delete process.env.XAI_API_KEY;
    delete process.env.GROQ_API_KEY;

    let cfCalls = 0;
    let pass1System = '';
    let pass2Prompt = '';

    globalThis.fetch = async (url, init = {}) => {
      const urlStr = String(url);
      if (urlStr.includes('api.reliefweb.int')) {
        return new Response(JSON.stringify({ data: [] }), { status: 200 });
      }
      if (urlStr.includes('news.google.com') || urlStr.includes('trends.google.com')) {
        return new Response('<rss version="2.0"><channel></channel></rss>', { status: 200 });
      }
      if (urlStr.includes('api.cloudflare.com')) {
        const body = JSON.parse(init.body || '{}');
        const sysMsg = body?.messages?.find(m => m.role === 'system')?.content || '';
        const userMsg = body?.messages?.find(m => m.role === 'user')?.content || '';
        if (userMsg.includes('7 BRAND-NEW, COMPLETELY DIFFERENT')) {
          return new Response(JSON.stringify({ success: true, result: { response: JSON.stringify({ trends: [] }) } }), { status: 200 });
        }
        cfCalls++;
        if (cfCalls === 1) {
          pass1System = sysMsg;
          return new Response(JSON.stringify({
            success: true,
            result: {
              response: JSON.stringify({
                topic: 'Yemen Red Sea shipping detours raise home food prices',
                text: 'According to a new report, Red Sea shipping disruptions hurt trade.\n\nDeteriorating maritime infrastructure around Yemen impacts global supply chains today.\n\nWhat happens next?'
              })
            }
          }), { status: 200 });
        }
        pass2Prompt = userMsg;
        return new Response(JSON.stringify({
          success: true,
          result: {
            response: JSON.stringify({
              topic: 'Red Sea missile strikes send cargo around Africa and lift kitchen food prices',
              subtopic: 'Yemen Red Sea shipping detours squeezing daily food bills',
              category: 'WAR_YEMEN_RED_SEA',
              text: 'Missiles launched off Yemen change what poor mothers pay for cooking oil far away.\n\nOngoing attacks by Houthi forces cut Red Sea cargo traffic by over 60% and force big supply ships fourteen extra days around Africa. That long sea detour lifts flour and fuel prices while dock workers in Yemen lose steady wages.\n\nWhen sea lanes freeze over regional fighting, why do hungry families always pay first?'
            })
          }
        }), { status: 200 });
      }
      throw new Error(`Unexpected fetch URL: ${urlStr}`);
    };

    const aiPost = await generateEnglishPost('', '');
    assert.equal(cfCalls, 2);
    assert.ok(pass1System.includes('7 ongoing wars'));
    assert.ok(pass2Prompt.includes('GLOBAL_WARS') || pass2Prompt.includes('ANALYTICAL') || pass2Prompt.includes('REMAINING REWRITE RULES'));
    assert.ok(aiPost.provider.includes('Global Wars Monitor'));
    assert.ok(aiPost.english.charCount >= 400 && aiPost.english.charCount <= 600);

    // Offline Urdu check specifically on Pakistan–Afghanistan entry (verifies non-India classification fix!)
    delete process.env.CLOUDFLARE_API_TOKEN;
    delete process.env.CLOUDFLARE_ACCOUNT_ID;
    config.cloudflareApiToken = '';
    config.cloudflareAccountId = '';
    globalThis.fetch = async () => { throw new Error('Offline mode'); };

    const pakAfghanBank = GLOBAL_WARS_BANK.find(e => e.category === 'WAR_PAKISTAN_AFGHANISTAN' && e.romanUrdu && e.plainUrdu);
    assert.ok(pakAfghanBank);
    const ruRes = await generateRomanUrduFromEnglish(pakAfghanBank.english, pakAfghanBank.topic);
    const puRes = await generatePlainUrduFromEnglish(pakAfghanBank.english, pakAfghanBank.topic);
    assert.equal(ruRes.text, pakAfghanBank.romanUrdu.text);
    assert.equal(puRes.text, pakAfghanBank.plainUrdu.text);

    // 7 consecutive offline runs must rotate across ALL 7 distinct ongoing wars without duplicates
    historyStore.reset();
    const seenCategories = new Set();
    const seenTopics = new Set();
    for (let i = 0; i < 7; i++) {
      const post = await generateEnglishPost('', '');
      assert.ok(post.english.charCount >= 400 && post.english.charCount <= 600, `Run ${i + 1} len=${post.english.charCount}`);
      assert.equal(post.english.text.includes('#'), false);
      seenCategories.add(post.category);
      seenTopics.add(post.topic);
    }
    assert.equal(seenTopics.size, 7, 'All 7 offline Global Wars runs must produce 7 unique posts');
    for (const warId of EXPECTED_WAR_CATEGORIES) {
      assert.ok(seenCategories.has(warId), `Consecutive 7-run rotation missed ${warId}`);
    }

    // Switching back to INDIA immediately restores India posts
    botSettings.setFocusMode(FOCUS_MODES.INDIA, 'test');
    historyStore.reset();
    const indiaPost = await generateEnglishPost('', '');
    assert.ok(/\b(india|indian|indians)\b/i.test(indiaPost.english.text));
  } finally {
    restoreTestEnv(snap);
  }
});

test('WhatsApp Option 4 -> 3, direct global wars commands, and HTTP API /settings /status /global-wars-data /trends work end-to-end', async () => {
  const snap = snapshotTestEnv();
  historyStore.reset();
  botSettings.reset();
  config.ownerPhoneNumber = '923001234567';
  delete process.env.CLOUDFLARE_API_TOKEN;
  delete process.env.CLOUDFLARE_ACCOUNT_ID;
  config.cloudflareApiToken = '';
  config.cloudflareAccountId = '';
  delete process.env.GEMINI_API_KEY;
  delete process.env.GROK_API_KEY;
  delete process.env.XAI_API_KEY;
  delete process.env.GROQ_API_KEY;

  let httpServer = null;

  try {
    whatsappWorkflow.currentPendingPost = null;
    whatsappWorkflow.status = 'IDLE';
    whatsappWorkflow.menuState = 'DEFAULT';

    const openSettings = await whatsappWorkflow.handleOwnerReply('4', config.ownerPhoneNumber);
    assert.equal(openSettings.action, 'AWAITING_BOT_SETTINGS');
    assert.ok(openSettings.message.includes('Ongoing Global Wars Mode'));

    const chooseWars = await whatsappWorkflow.handleOwnerReply('3', config.ownerPhoneNumber);
    assert.equal(chooseWars.action, 'BOT_MODE_UPDATED');
    assert.equal(chooseWars.focusMode, FOCUS_MODES.GLOBAL_WARS);
    assert.equal(botSettings.getFocusMode(), FOCUS_MODES.GLOBAL_WARS);

    const origFetch = globalThis.fetch;
    globalThis.fetch = async () => { throw new Error('Offline mode'); };
    const generated = await whatsappWorkflow.handleOwnerReply('1', config.ownerPhoneNumber);
    globalThis.fetch = origFetch;

    assert.equal(generated.success, true);
    assert.ok(generated.post.english.charCount >= 400 && generated.post.english.charCount <= 600);

    // Option 4 while pending post exists still discards cleanly
    const discarded = await whatsappWorkflow.handleOwnerReply('4', config.ownerPhoneNumber);
    assert.equal(discarded.action, 'DISCARDED');

    // Direct phrase switches back and forth
    const toIndia = await whatsappWorkflow.handleOwnerReply('mode india', config.ownerPhoneNumber);
    assert.equal(toIndia.focusMode, FOCUS_MODES.INDIA);

    const toWars = await whatsappWorkflow.handleOwnerReply('switch to global wars', config.ownerPhoneNumber);
    assert.equal(toWars.focusMode, FOCUS_MODES.GLOBAL_WARS);

    httpServer = startServer(0);
    await new Promise(resolve => {
      if (httpServer.listening) return resolve();
      httpServer.once('listening', resolve);
    });
    const { port } = httpServer.address();
    const baseUrl = `http://127.0.0.1:${port}`;

    const statusRes = await fetch(`${baseUrl}/status`);
    assert.equal(statusRes.status, 200);
    const statusJson = await statusRes.json();
    assert.equal(statusJson.botSettings.focusMode, FOCUS_MODES.GLOBAL_WARS);
    assert.equal(statusJson.contentEngine.focusMode, FOCUS_MODES.GLOBAL_WARS);
    assert.equal(statusJson.contentEngine.trackedWars.length, 7);

    const warsDataRes = await fetch(`${baseUrl}/global-wars-data`);
    assert.equal(warsDataRes.status, 200);
    const warsDataJson = await warsDataRes.json();
    assert.equal(warsDataJson.success, true);
    assert.equal(warsDataJson.snapshot.facts.length, 14);

    const trendsRes = await fetch(`${baseUrl}/trends?mode=GLOBAL_WARS`);
    assert.equal(trendsRes.status, 200);
    const trendsJson = await trendsRes.json();
    assert.equal(trendsJson.focusMode, FOCUS_MODES.GLOBAL_WARS);
    assert.ok(trendsJson.count >= 14);

    const setRes = await fetch(`${baseUrl}/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ focusMode: 'INDIA' })
    });
    assert.equal(setRes.status, 200);
    const setJson = await setRes.json();
    assert.equal(setJson.focusMode, FOCUS_MODES.INDIA);
  } finally {
    postScheduler.stop();
    keepAliveService.stop();
    if (httpServer) {
      await new Promise(resolve => httpServer.close(resolve));
    }
    restoreTestEnv(snap);
  }
});
