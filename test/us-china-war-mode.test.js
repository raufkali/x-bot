import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../src/config.js';
import { botSettings, FOCUS_MODES, normalizeFocusMode } from '../src/db/botSettings.js';
import { historyStore } from '../src/db/historyStore.js';
import {
  US_CHINA_FACTS,
  matchRelevantUsChinaFactsForTopic,
  formatUsChinaFactsBrief,
  buildUsChinaDataTopics
} from '../src/integrations/usChinaDataService.js';
import {
  US_CHINA_WAR_RULES,
  auditDraftForSimplification,
  hasSelfAnnouncingLocationCliche
} from '../src/utils/simpleEnglish.js';
import {
  getTodayDateKey,
  isCacheValidForToday,
  classifyUsChinaCategory,
  parseUsChinaGoogleTrendsRss,
  parseUsChinaCategoryRss,
  interleaveTrendsByCategory,
  getTrendingTopics,
  formatTrendsForWhatsApp
} from '../src/generator/trendFetcher.js';
import {
  US_CHINA_WAR_BANK,
  US_CHINA_WAR_SYSTEM_PROMPT,
  createUsChinaWarPostPrompt,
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
const US_CHINA_CACHE_FILE = path.join(DATA_DIR, 'us_china_data_cache.json');

function snapshotTestEnv() {
  return {
    settingsRaw: fs.existsSync(SETTINGS_FILE) ? fs.readFileSync(SETTINGS_FILE, 'utf8') : null,
    trendsCacheRaw: fs.existsSync(TRENDS_CACHE_FILE) ? fs.readFileSync(TRENDS_CACHE_FILE, 'utf8') : null,
    usChinaCacheRaw: fs.existsSync(US_CHINA_CACHE_FILE) ? fs.readFileSync(US_CHINA_CACHE_FILE, 'utf8') : null,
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

  if (snap.usChinaCacheRaw !== null) {
    fs.writeFileSync(US_CHINA_CACHE_FILE, snap.usChinaCacheRaw, 'utf8');
  } else if (fs.existsSync(US_CHINA_CACHE_FILE)) {
    fs.unlinkSync(US_CHINA_CACHE_FILE);
  }
}

test('botSettings defaults to INDIA, normalizes aliases, persists US_CHINA_WAR, and clears stale trends cache on mode switch', () => {
  const snap = snapshotTestEnv();

  try {
    botSettings.reset();
    assert.equal(botSettings.getFocusMode(), FOCUS_MODES.INDIA);
    assert.equal(botSettings.isIndiaMode(), true);
    assert.equal(botSettings.isUsChinaWarMode(), false);

    // Module helper and singleton method both normalize aliases cleanly
    assert.equal(normalizeFocusMode('1'), FOCUS_MODES.INDIA);
    assert.equal(normalizeFocusMode('india'), FOCUS_MODES.INDIA);
    assert.equal(botSettings.normalizeFocusMode('2'), FOCUS_MODES.US_CHINA_WAR);
    assert.equal(botSettings.normalizeFocusMode('us-china'), FOCUS_MODES.US_CHINA_WAR);
    assert.equal(botSettings.normalizeFocusMode('us china war'), FOCUS_MODES.US_CHINA_WAR);
    assert.equal(botSettings.normalizeFocusMode('china_us_war'), FOCUS_MODES.US_CHINA_WAR);
    assert.equal(normalizeFocusMode('invalid-topic-mode'), null);
    assert.throws(() => botSettings.setFocusMode('invalid_xyz', 'test'), /Invalid bot focus mode/);

    // Write a fake trends cache file before switching mode
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(TRENDS_CACHE_FILE, JSON.stringify({ focusMode: 'INDIA', trends: [] }), 'utf8');
    assert.equal(fs.existsSync(TRENDS_CACHE_FILE), true);

    const switched = botSettings.setFocusMode('US_CHINA_WAR', 'test_runner');
    assert.equal(switched.focusMode, FOCUS_MODES.US_CHINA_WAR);
    assert.equal(switched.previousMode, FOCUS_MODES.INDIA);
    assert.equal(switched.changed, true);
    assert.equal(botSettings.isUsChinaWarMode(), true);
    assert.equal(fs.existsSync(TRENDS_CACHE_FILE), false, 'Switching mode must invalidate stale trends_cache.json');
    assert.equal(fs.existsSync(SETTINGS_FILE), true, 'Settings must persist to data/bot_settings.json');

    const persisted = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
    assert.equal(persisted.focusMode, FOCUS_MODES.US_CHINA_WAR);
    assert.equal(persisted.updatedBy, 'test_runner');

    // Verify reload reads persisted state
    botSettings.focusMode = FOCUS_MODES.INDIA;
    botSettings.load();
    assert.equal(botSettings.getFocusMode(), FOCUS_MODES.US_CHINA_WAR);

    botSettings.reset();
    assert.equal(botSettings.getFocusMode(), FOCUS_MODES.INDIA);
  } finally {
    restoreTestEnv(snap);
  }
});

test('usChinaDataService supplies matched strategic metrics, live FX brief, and US_CHINA_DATA trend seeds', () => {
  const mockSnapshot = {
    fetchedAt: '2026-11-27T08:00:00.000Z',
    liveFetchedAt: '2026-11-27T08:00:00.000Z',
    facts: US_CHINA_FACTS,
    exchangeRate: {
      usdToCny: 7.24,
      fetchedAt: '2026-11-27T08:00:00.000Z',
      source: 'ExchangeRate-API'
    }
  };

  const chipFacts = matchRelevantUsChinaFactsForTopic('Taiwan semiconductor blockade chips', mockSnapshot);
  assert.ok(chipFacts.some(f => f.includes('90%') && f.includes('sub-3nm')));

  const tariffBrief = formatUsChinaFactsBrief('US China tariff factory parts yuan', mockSnapshot);
  assert.ok(tariffBrief.includes('7.24'));
  assert.ok(tariffBrief.includes('Treasury') || tariffBrief.includes('components'));

  const dataTopics = buildUsChinaDataTopics(mockSnapshot);
  assert.ok(dataTopics.length >= US_CHINA_FACTS.length + 1);
  assert.ok(dataTopics.every(t => t.category === 'US_CHINA_DATA'));
  assert.ok(dataTopics.every(t => t.isUsChinaWarTopic === true && t.isIndiaTopic === false));
});

test('US_CHINA_WAR_RULES, prompts, and every US_CHINA_WAR_BANK entry follow identical simplicity, 3-part layout, 400-600 chars, and zero off-topic drift', () => {
  assert.ok(US_CHINA_WAR_RULES.includes('400+ characters'));
  assert.ok(US_CHINA_WAR_SYSTEM_PROMPT.includes('400 and 560 characters'));

  const prompt = createUsChinaWarPostPrompt('Cheap drone swarms vs $2M missiles', 'Drains warship magazines fast', [], '- $2,000 drone vs $2 million missile');
  assert.ok(prompt.includes('US–CHINA WAR & RIVALRY ANALYTICAL ENGINE'));
  assert.ok(prompt.includes('400+'));
  assert.ok(prompt.includes('NEVER use "Sitting in Pakistan"'));
  assert.ok(prompt.includes('$2 million missile'));

  assert.equal(US_CHINA_WAR_BANK.length >= 12, true);
  const categories = new Set();

  for (const item of US_CHINA_WAR_BANK) {
    categories.add(item.category);
    const engText = item.english.text;
    const blocks = engText.split(/\n\s*\n/);
    assert.equal(blocks.length, 3, `Entry "${item.topic}" must have exact 3 blocks`);
    assert.ok(engText.length >= 400 && engText.length <= 600, `English len ${engText.length} out of 400-600 for "${item.topic}"`);
    assert.equal(engText.includes('#'), false);
    assert.equal(hasSelfAnnouncingLocationCliche(engText), false);
    assert.equal(/\b(india|indian|indians|pakistan|pakistani)\b/i.test(engText), false, `US-China bank entry "${item.topic}" must not drift into India/Pakistan`);

    const audit = auditDraftForSimplification(engText);
    assert.equal(audit.needsPolish, false, `Entry "${item.topic}" failed audit: ${audit.reasons.join(', ')}`);

    if (item.romanUrdu?.text) {
      const ru = item.romanUrdu.text;
      assert.equal(ru.split(/\n\s*\n/).length, 3, `Roman Urdu "${item.topic}" must have 3 blocks`);
      assert.ok(ru.length >= 400 && ru.length <= 600, `Roman Urdu len ${ru.length} out of 400-600 for "${item.topic}"`);
      assert.equal(hasSelfAnnouncingLocationCliche(ru), false);
      assert.equal(/\b(india|indian|indians|pakistan|pakistani|bharti)\b/i.test(ru), false);
    }
    if (item.plainUrdu?.text) {
      const pu = item.plainUrdu.text;
      assert.equal(pu.split(/\n\s*\n/).length, 3, `Plain Urdu "${item.topic}" must have 3 blocks`);
      assert.ok(pu.length >= 400 && pu.length <= 600, `Plain Urdu len ${pu.length} out of 400-600 for "${item.topic}"`);
      assert.equal(hasSelfAnnouncingLocationCliche(pu), false);
      assert.equal(pu.includes('بھارت') || pu.includes('پاکستان'), false);
    }
  }

  assert.ok(categories.size >= 6, `Expected 6+ US-China sectors in bank, got ${categories.size}`);
});

test('US–China trend fetchers parse daily RSS, isolate trends_cache by focusMode, interleave sectors ahead of US_CHINA_DATA, and format WhatsApp header', async () => {
  const snap = snapshotTestEnv();

  try {
    const now = new Date('2026-11-27T10:00:00.000Z');
    const indiaCache = {
      fetchedAt: now.toISOString(),
      fetchedDate: getTodayDateKey(now, 'Asia/Kolkata'),
      focusMode: FOCUS_MODES.INDIA,
      trends: [{ topic: 'India topic', category: 'INDIA_JOBS_YOUTH' }]
    };
    assert.equal(isCacheValidForToday(indiaCache, now, 'Asia/Kolkata', FOCUS_MODES.INDIA), true);
    assert.equal(isCacheValidForToday(indiaCache, now, 'Asia/Kolkata', FOCUS_MODES.US_CHINA_WAR), false, 'INDIA cache must not be valid in US_CHINA_WAR mode');

    const sampleGoogleUsXml = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0" xmlns:ht="https://trends.google.com/trending/rss">
        <channel>
          <item>
            <title>Lakers vs Celtics highlight score</title>
            <ht:news_item_title>NBA thriller ends in overtime</ht:news_item_title>
          </item>
          <item>
            <title>Taiwan TSMC chip fab</title>
            <ht:approx_traffic>200,000+</ht:approx_traffic>
            <ht:news_item_title>Taiwan chip factories warn over Pacific shipping lanes</ht:news_item_title>
          </item>
          <item>
            <title>China rare earth export ban</title>
            <ht:approx_traffic>100,000+</ht:approx_traffic>
            <ht:news_item_title>China restricts gallium and rare earth magnets to defense plants</ht:news_item_title>
          </item>
        </channel>
      </rss>`;

    const parsedTrends = parseUsChinaGoogleTrendsRss(sampleGoogleUsXml, 'US');
    assert.equal(parsedTrends.length, 2, 'Should keep US–China signals and filter unrelated sports noise');
    assert.equal(parsedTrends[0].category, 'US_CHINA_TAIWAN_CHIPS');
    assert.equal(parsedTrends[0].isUsChinaWarTopic, true);
    assert.equal(parsedTrends[0].isIndiaTopic, false);
    assert.equal(parsedTrends[1].category, 'US_CHINA_MINERALS_SUPPLY');

    const catXml = `<rss version="2.0"><channel>
      <item><title>Pentagon tests cheap drone swarms against Chinese Pacific naval ships - Defense News</title></item>
    </channel></rss>`;
    const parsedCat = parseUsChinaCategoryRss(catXml, { category: 'US_CHINA_TECH_MILITARY', source: 'daily_rss_uschina_military' });
    assert.equal(parsedCat.length, 1);
    assert.equal(parsedCat[0].category, 'US_CHINA_TECH_MILITARY');
    assert.equal(classifyUsChinaCategory('Undersea seabed cable disruption across Pacific', ''), 'US_CHINA_CYBER_CABLES');

    const mixed = [
      { topic: 'Static US-China metric 1 on macro shelf', category: 'US_CHINA_DATA', isIndiaTopic: false, isUsChinaWarTopic: true },
      ...parsedTrends,
      ...parsedCat,
      { topic: 'US tariff hikes squeeze assembly lines', category: 'US_CHINA_TRADE_FINANCE', isIndiaTopic: false, isUsChinaWarTopic: true }
    ];
    const interleaved = interleaveTrendsByCategory(mixed, { daySeed: 0, maxItems: 10, focusMode: FOCUS_MODES.US_CHINA_WAR });
    assert.notEqual(interleaved[0].category, 'US_CHINA_DATA', 'Static US_CHINA_DATA must never hijack slot 0');
    assert.notEqual(interleaved[0].category, interleaved[1].category, 'Adjacent US–China slots must span distinct sectors');

    const waText = formatTrendsForWhatsApp(interleaved, FOCUS_MODES.US_CHINA_WAR);
    assert.ok(waText.includes('US–China War & Rivalry Trending Topics'));
    assert.ok(waText.includes('*4* for Bot Settings'));

    // Full getTrendingTopics under US_CHINA_WAR offline
    botSettings.setFocusMode(FOCUS_MODES.US_CHINA_WAR, 'test');
    globalThis.fetch = async () => { throw new Error('Offline mode'); };
    const topics = await getTrendingTopics(true);
    assert.ok(topics.length >= 6);
    assert.ok(topics.every(t => t.isUsChinaWarTopic === true && t.isIndiaTopic === false));
  } finally {
    restoreTestEnv(snap);
  }
});

test('US_CHINA_WAR generation: Cloudflare Pass 2 polish fixes drift/short drafts, 12 offline runs stay unique, and switching back to INDIA immediately restores India voice', async () => {
  const snap = snapshotTestEnv();
  historyStore.reset();

  try {
    botSettings.setFocusMode(FOCUS_MODES.US_CHINA_WAR, 'test');

    // 1. Cloudflare AI Pass 1 -> Pass 2 polish test in US_CHINA_WAR mode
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
      if (urlStr.includes('open.er-api.com')) {
        return new Response(JSON.stringify({ rates: { CNY: 7.21 } }), { status: 200 });
      }
      if (urlStr.includes('trends.google.com') || urlStr.includes('news.google.com')) {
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
          // Intentionally drift with India/jargon/short length so Pass 2 polish must fire
          return new Response(JSON.stringify({
            success: true,
            result: {
              response: JSON.stringify({
                topic: 'Cheap drones drain pricey missiles in Pacific clash',
                text: 'Sitting in Pakistan, look at India while US missiles hit cheap drones.\n\nDeteriorating infrastructure and macroeconomic expenditure show a $2M missile shooting a $2,000 drone.\n\nWho runs out first?'
              })
            }
          }), { status: 200 });
        }
        pass2Prompt = userMsg;
        return new Response(JSON.stringify({
          success: true,
          result: {
            response: JSON.stringify({
              topic: 'A $2 million missile is forced to shoot down $2,000 drones',
              subtopic: 'Interceptor magazine math in a US-China drone clash',
              category: 'US_CHINA_TECH_MILITARY',
              text: 'A $2 million US air missile is forced to shoot down tiny $2,000 attack drones in Pacific tests.\n\nChina builds simple swarm drones inside commercial lines far faster than Western plants replace complex defense missiles. Trading luxury rockets for cheap swarms drains warship racks in just days of heavy sea combat before supply ships even arrive.\n\nWhat happens when a billion-dollar destroyer runs out of missiles before cheap swarms stop flying?'
            })
          }
        }), { status: 200 });
      }
      throw new Error(`Unexpected fetch URL: ${urlStr}`);
    };

    const aiPost = await generateEnglishPost('', '');
    assert.equal(cfCalls, 2, 'Must trigger Pass 2 polish on US_CHINA_WAR draft with clichés/jargon/off-topic drift');
    assert.ok(pass1System.includes('US–China war'), 'Pass 1 must use US_CHINA_WAR_SYSTEM_PROMPT');
    assert.ok(pass2Prompt.includes('STAY 100% ON US–CHINA WAR & RIVALRY'));
    assert.ok(aiPost.provider.includes('US–China War'));
    assert.ok(aiPost.english.charCount >= 400 && aiPost.english.charCount <= 600);
    assert.equal(/\b(india|indian|indians|pakistan|pakistani)\b/i.test(aiPost.english.text), false);

    // Roman Urdu & Plain Urdu bank fallback should also work for US_CHINA_WAR_BANK topics offline
    delete process.env.CLOUDFLARE_API_TOKEN;
    delete process.env.CLOUDFLARE_ACCOUNT_ID;
    config.cloudflareApiToken = '';
    config.cloudflareAccountId = '';
    globalThis.fetch = async () => { throw new Error('Offline mode'); };

    const bankSample = US_CHINA_WAR_BANK[0];
    const ruRes = await generateRomanUrduFromEnglish(bankSample.english, bankSample.topic);
    const puRes = await generatePlainUrduFromEnglish(bankSample.english, bankSample.topic);
    assert.ok(ruRes.charCount >= 400 && ruRes.charCount <= 600);
    assert.ok(puRes.charCount >= 400 && puRes.charCount <= 600);

    // 2. 12 consecutive offline runs in US_CHINA_WAR mode produce 12 distinct US-China posts
    historyStore.reset();
    const seenTopics = [];
    for (let i = 0; i < 12; i++) {
      const post = await generateEnglishPost('', '');
      assert.ok(post.english.charCount >= 400 && post.english.charCount <= 600, `Run ${i + 1} len=${post.english.charCount}`);
      assert.equal(post.english.text.includes('#'), false);
      assert.equal(/\b(india|indian|indians|pakistan|pakistani)\b/i.test(post.english.text), false);
      assert.ok(post.seedTopic && post.trendCategory);
      seenTopics.push(post.topic);
    }
    assert.equal(new Set(seenTopics).size, 12, 'All 12 offline US-China runs must yield 12 unique topics');

    // 3. Switching back to INDIA immediately restores India posts and Pakistani-observer prompt
    botSettings.setFocusMode(FOCUS_MODES.INDIA, 'test');
    historyStore.reset();
    const indiaPost = await generateEnglishPost('', '');
    assert.ok(/\b(india|indian|indians)\b/i.test(indiaPost.english.text), 'Switching back to INDIA mode must restore India focus');
    assert.ok(indiaPost.english.charCount >= 400 && indiaPost.english.charCount <= 600);
  } finally {
    restoreTestEnv(snap);
  }
});

test('WhatsApp Settings menu (Option 4, direct commands) and HTTP API (/settings, /status, /us-china-data, /trends) control focus mode cleanly', async () => {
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
    // --- WhatsApp Workflow controls ---
    whatsappWorkflow.currentPendingPost = null;
    whatsappWorkflow.status = 'IDLE';
    whatsappWorkflow.menuState = 'DEFAULT';

    const greeting = await whatsappWorkflow.handleOwnerReply('hi', config.ownerPhoneNumber);
    assert.equal(greeting.action, 'GREETING_SENT');
    assert.ok(greeting.message.includes('Bot Settings'));

    // Press 4 -> enters AWAITING_BOT_SETTINGS
    const openSettings = await whatsappWorkflow.handleOwnerReply('4', config.ownerPhoneNumber);
    assert.equal(openSettings.action, 'AWAITING_BOT_SETTINGS');
    assert.equal(whatsappWorkflow.menuState, 'AWAITING_BOT_SETTINGS');
    assert.ok(openSettings.message.includes('US–China War Mode'));

    // Invalid option inside settings stays in AWAITING_BOT_SETTINGS
    const invalidSub = await whatsappWorkflow.handleOwnerReply('99', config.ownerPhoneNumber);
    assert.equal(invalidSub.action, 'AWAITING_BOT_SETTINGS');

    // Reply 2 -> activates US_CHINA_WAR
    const chooseUsChina = await whatsappWorkflow.handleOwnerReply('2', config.ownerPhoneNumber);
    assert.equal(chooseUsChina.action, 'BOT_MODE_UPDATED');
    assert.equal(chooseUsChina.focusMode, FOCUS_MODES.US_CHINA_WAR);
    assert.equal(botSettings.getFocusMode(), FOCUS_MODES.US_CHINA_WAR);
    assert.equal(whatsappWorkflow.menuState, 'DEFAULT');

    // Generate trending post via Option 1 under US_CHINA_WAR mode (offline)
    const origFetch = globalThis.fetch;
    globalThis.fetch = async () => { throw new Error('Offline mode'); };
    const generated = await whatsappWorkflow.handleOwnerReply('1', config.ownerPhoneNumber);
    globalThis.fetch = origFetch;

    assert.equal(generated.success, true);
    assert.equal(/\b(india|indian|indians)\b/i.test(generated.post.english.text), false);
    assert.ok(generated.post.english.charCount >= 400 && generated.post.english.charCount <= 600);

    // While pending post exists, Option 4 still discards post cleanly (no settings hijack!)
    const discarded = await whatsappWorkflow.handleOwnerReply('4', config.ownerPhoneNumber);
    assert.equal(discarded.action, 'DISCARDED');

    // Direct commands switch modes without opening menu
    const directIndia = await whatsappWorkflow.handleOwnerReply('mode india', config.ownerPhoneNumber);
    assert.equal(directIndia.action, 'BOT_MODE_UPDATED');
    assert.equal(botSettings.getFocusMode(), FOCUS_MODES.INDIA);

    const directUsChina = await whatsappWorkflow.handleOwnerReply('switch to us china war', config.ownerPhoneNumber);
    assert.equal(directUsChina.action, 'BOT_MODE_UPDATED');
    assert.equal(botSettings.getFocusMode(), FOCUS_MODES.US_CHINA_WAR);

    // Option 4 -> 0 cancels cleanly
    await whatsappWorkflow.handleOwnerReply('settings', config.ownerPhoneNumber);
    const backRes = await whatsappWorkflow.handleOwnerReply('0', config.ownerPhoneNumber);
    assert.equal(backRes.action, 'MENU_CANCELLED');
    assert.equal(whatsappWorkflow.menuState, 'DEFAULT');

    // --- HTTP API endpoints ---
    httpServer = startServer(0);
    await new Promise(resolve => {
      if (httpServer.listening) return resolve();
      httpServer.once('listening', resolve);
    });
    const { port } = httpServer.address();
    const baseUrl = `http://127.0.0.1:${port}`;

    const getSettingsRes = await fetch(`${baseUrl}/settings`);
    assert.equal(getSettingsRes.status, 200);
    const settingsJson = await getSettingsRes.json();
    assert.equal(settingsJson.focusMode, FOCUS_MODES.US_CHINA_WAR);

    const postBadRes = await fetch(`${baseUrl}/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ focusMode: 'MARS_COLONY' })
    });
    assert.equal(postBadRes.status, 400);

    const postIndiaRes = await fetch(`${baseUrl}/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ focusMode: 'INDIA' })
    });
    assert.equal(postIndiaRes.status, 200);
    const postIndiaJson = await postIndiaRes.json();
    assert.equal(postIndiaJson.focusMode, FOCUS_MODES.INDIA);

    await fetch(`${baseUrl}/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'us_china_war' })
    });

    const statusRes = await fetch(`${baseUrl}/status`);
    assert.equal(statusRes.status, 200);
    const statusJson = await statusRes.json();
    assert.equal(statusJson.botSettings.focusMode, FOCUS_MODES.US_CHINA_WAR);
    assert.equal(statusJson.contentEngine.focusMode, FOCUS_MODES.US_CHINA_WAR);

    const usChinaDataRes = await fetch(`${baseUrl}/us-china-data`);
    assert.equal(usChinaDataRes.status, 200);
    const usChinaDataJson = await usChinaDataRes.json();
    assert.equal(usChinaDataJson.success, true);
    assert.ok(Array.isArray(usChinaDataJson.snapshot.facts));
    assert.ok(usChinaDataJson.snapshot.facts.length >= 12);

    const trendsRes = await fetch(`${baseUrl}/trends?mode=US_CHINA_WAR`);
    assert.equal(trendsRes.status, 200);
    const trendsJson = await trendsRes.json();
    assert.equal(trendsJson.focusMode, FOCUS_MODES.US_CHINA_WAR);
    assert.ok(trendsJson.count >= 6);
  } finally {
    postScheduler.stop();
    keepAliveService.stop();
    if (httpServer) {
      await new Promise(resolve => httpServer.close(resolve));
    }
    restoreTestEnv(snap);
  }
});
