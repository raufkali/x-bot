import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../src/config.js';
import { botSettings, FOCUS_MODES } from '../src/db/botSettings.js';
import { historyStore } from '../src/db/historyStore.js';
import {
  MUSSAWER_SAFI_BEATS,
  MUSSAWER_SAFI_EVERGREEN_TOPICS,
  hasWeakFillerOpener,
  classifyMussawerBeat,
  auditMussawerStyle,
  parseMussawerRss
} from '../src/utils/mussawerStyle.js';
import {
  auditDraftForSimplification,
  MUSSAWER_SAFI_SYSTEM_PROMPT
} from '../src/utils/simpleEnglish.js';
import {
  FALLBACK_BANK,
  INDIA_EXTENDED_TREND_BANK,
  MUSSAWER_SAFI_BANK,
  formatSafiEntry,
  cleanWholeWordPhrase,
  hasPromptInstructionLeakage,
  splitSentences,
  generateEnglishPost,
  generateRomanUrduFromEnglish,
  generatePlainUrduFromEnglish
} from '../src/generator/aiService.js';
import { parseDailyCategoryRss } from '../src/generator/trendFetcher.js';
import { whatsappWorkflow } from '../src/whatsapp/workflow.js';
import { startServer } from '../src/whatsapp/server.js';
import { postScheduler } from '../src/utils/scheduler.js';
import { keepAliveService } from '../src/utils/keepAlive.js';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const SETTINGS_FILE = path.join(DATA_DIR, 'bot_settings.json');
const TRENDS_CACHE_FILE = path.join(DATA_DIR, 'trends_cache.json');
const SAFI_CACHE_FILE = path.join(DATA_DIR, 'mussawer_safi_cache.json');

function snapshotTestEnv() {
  return {
    settingsRaw: fs.existsSync(SETTINGS_FILE) ? fs.readFileSync(SETTINGS_FILE, 'utf8') : null,
    trendsCacheRaw: fs.existsSync(TRENDS_CACHE_FILE) ? fs.readFileSync(TRENDS_CACHE_FILE, 'utf8') : null,
    safiCacheRaw: fs.existsSync(SAFI_CACHE_FILE) ? fs.readFileSync(SAFI_CACHE_FILE, 'utf8') : null,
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

  if (snap.safiCacheRaw !== null) {
    fs.writeFileSync(SAFI_CACHE_FILE, snap.safiCacheRaw, 'utf8');
  } else if (fs.existsSync(SAFI_CACHE_FILE)) {
    fs.unlinkSync(SAFI_CACHE_FILE);
  }
}

test('auditMussawerStyle & hasWeakFillerOpener enforce @MussawerSafi thesis-contrast structure and reject bot fillers', () => {
  const strongEssay = [
    'Cinema is no longer storytelling. It is loud state theater. Earlier scripts sold romance. Now scripts sell suspicion and fear.',
    'Love story? Hero and villain. History? Rewritten on posters. Actors who ask hard questions face boycotts. Directors who speak freely face silence. Studios that flatter power collect awards.',
    'This is not entertainment. It is consent engineering. Cinema once taught ordinary people how to question power. Now it teaches them whom to fear.'
  ].join('\n\n');

  const strongAudit = auditMussawerStyle(strongEssay, { minLength: 400, maxLength: 600 });
  assert.equal(strongAudit.compliant, true, `Expected compliant essay, got issues: ${strongAudit.issues.join(', ')}`);
  assert.ok(strongAudit.score >= 64);
  assert.ok(strongAudit.strengths.includes('thesis_contrast_opener'));
  assert.ok(strongAudit.strengths.includes('qa_or_colon_punches'));
  assert.ok(strongAudit.strengths.includes('strong_closing_inversion'));

  const weakFillers = [
    'It sounds unreal until you check the numbers in major cities today.',
    'Behind all the loud headlines, factories still struggle for steady power.',
    'Few people know why water tables fell so fast over ten years.',
    'One crazy rule changed how banks lend money.'
  ];
  for (const filler of weakFillers) {
    assert.equal(hasWeakFillerOpener(filler), true, `Expected weak filler match for: ${filler}`);
  }

  const weakAudit = auditMussawerStyle(`${weakFillers[0]}\n\n${'A'.repeat(420)} #News 🚨 https://example.com`);
  assert.equal(weakAudit.compliant, false);
  assert.ok(weakAudit.issues.includes('weak_filler_opener'));
  assert.ok(weakAudit.issues.includes('contains_hashtag'));
  assert.ok(weakAudit.issues.includes('contains_emoji'));
  assert.ok(weakAudit.issues.includes('contains_url'));

  assert.equal(classifyMussawerBeat('Bollywood cinema censors critics'), 'SAFI_MEDIA_PROPAGANDA');
  assert.equal(classifyMussawerBeat('Cricket handshake controversy at Asia Cup'), 'SAFI_CRICKET_DIPLOMACY');
  assert.equal(classifyMussawerBeat('Coal treaty demands on the Global South'), 'SAFI_CLIMATE_WEST_HYPOCRISY');
  assert.equal(MUSSAWER_SAFI_BEATS.length, 8);
  assert.ok(MUSSAWER_SAFI_EVERGREEN_TOPICS.length >= 8);
});

test('botSettings supports MUSSAWER_SAFI focus mode normalization, persistence, and listModes', () => {
  const snap = snapshotTestEnv();
  try {
    assert.equal(botSettings.normalizeFocusMode('5'), FOCUS_MODES.MUSSAWER_SAFI);
    assert.equal(botSettings.normalizeFocusMode('safi'), FOCUS_MODES.MUSSAWER_SAFI);
    assert.equal(botSettings.normalizeFocusMode('mussawer'), FOCUS_MODES.MUSSAWER_SAFI);
    assert.equal(botSettings.normalizeFocusMode('mussawer_safi'), FOCUS_MODES.MUSSAWER_SAFI);
    assert.equal(botSettings.normalizeFocusMode('ir analyst'), FOCUS_MODES.MUSSAWER_SAFI);

    assert.ok(botSettings.listModes().some(m => m.id === FOCUS_MODES.MUSSAWER_SAFI));

    const updated = botSettings.setFocusMode(FOCUS_MODES.MUSSAWER_SAFI, 'unit_test');
    assert.equal(updated.focusMode, FOCUS_MODES.MUSSAWER_SAFI);
    assert.equal(botSettings.isMussawerSafiMode(), true);
    assert.equal(botSettings.isIndiaMode(), false);

    const raw = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
    assert.equal(raw.focusMode, FOCUS_MODES.MUSSAWER_SAFI);
  } finally {
    restoreTestEnv(snap);
  }
});

test('FALLBACK_BANK, INDIA_EXTENDED_TREND_BANK, and MUSSAWER_SAFI_BANK pass zero-weak-opener & style audits', () => {
  for (const item of [...FALLBACK_BANK, ...INDIA_EXTENDED_TREND_BANK]) {
    assert.equal(hasWeakFillerOpener(item.english.text), false, `Weak opener in India bank item: ${item.topic}`);
    const audit = auditDraftForSimplification(item.english.text);
    assert.equal(audit.needsPolish, false, `India bank item needs polish (${audit.reasons.join(', ')}): ${item.topic}`);
    assert.equal(/#[\p{L}\p{N}_]+/u.test(item.english.text), false);
    assert.equal(/\p{Extended_Pictographic}/u.test(item.english.text), false);
    assert.equal(/pakistan|پاکستان/i.test(item.english.text), false);
  }

  assert.equal(MUSSAWER_SAFI_BANK.length, 8);
  const seenCats = new Set();
  for (const item of MUSSAWER_SAFI_BANK) {
    seenCats.add(item.category);
    const engEntry = formatSafiEntry(item.english.text);
    assert.ok(engEntry.charCount >= 400 && engEntry.charCount <= 600, `Safi essay out of range (${engEntry.charCount}): ${item.topic}`);
    assert.equal(engEntry.isLongFormX, false);
    const safiAudit = auditMussawerStyle(engEntry.text, { minLength: 400, maxLength: 600 });
    assert.equal(safiAudit.compliant, true, `Safi bank item failed audit (${safiAudit.issues.join(', ')}): ${item.topic}`);
    assert.ok(item.romanUrdu?.text && item.romanUrdu.text.length >= 400 && item.romanUrdu.text.length <= 600, `Roman Urdu out of 400-600 range for ${item.topic}: ${item.romanUrdu?.text?.length}`);
    assert.ok(item.plainUrdu?.text && item.plainUrdu.text.length >= 400 && item.plainUrdu.text.length <= 600, `Plain Urdu out of 400-600 range for ${item.topic}: ${item.plainUrdu?.text?.length}`);
  }
  assert.equal(seenCats.size, 8);
});

test('Cloudflare Pass 1 weak-opener triggers Pass 2 @MussawerSafi rewrite in INDIA and MUSSAWER_SAFI modes', async () => {
  const snap = snapshotTestEnv();
  try {
    historyStore.posts = [];
    historyStore.seedTopics = new Set();
    historyStore.rebuildIndexes();
    config.cloudflareApiToken = 'mock-cf-token';
    config.cloudflareAccountId = 'mock-cf-account';
    delete process.env.GEMINI_API_KEY;
    delete process.env.GROK_API_KEY;
    delete process.env.XAI_API_KEY;
    delete process.env.GROQ_API_KEY;

    // 1. INDIA mode weak opener -> triggers Pass 2 polish
    botSettings.setFocusMode(FOCUS_MODES.INDIA, 'test');
    let cfCallsIndia = [];
    globalThis.fetch = async (url, opts) => {
      if (String(url).includes('api.cloudflare.com')) {
        const body = JSON.parse(opts.body);
        cfCallsIndia.push(body);
        if (cfCallsIndia.length === 1) {
          return {
            ok: true,
            json: async () => ({
              success: true,
              result: {
                response: {
                  topic: 'India Groundwater Drop',
                  subtopic: 'Farm export water drain',
                  category: 'TRENDING',
                  text: 'It sounds unreal until you check farm wells in dry towns across North India.\n\nData shows 90.4% of drawn water feeds farm pumps while city families still buy daily water tankers in heat waves.\n\nWhy do dry regions still send water abroad in cheap crops?'
                }
              }
            })
          };
        }
        return {
          ok: true,
          json: async () => ({
            success: true,
            result: {
              response: {
                topic: 'India Groundwater Drop',
                subtopic: 'Farm export water drain',
                category: 'TRENDING',
                text: 'India is no longer exporting extra grain — it is shipping away underground water in every dry town.\n\nRecords show 90.4% of drawn water goes to farms. Rivers fall low. Pumps dig deeper. Families in hot towns still line up at noon for tanker water.\n\nIf dry villages ship out water trapped in cheap rice, who fills tomorrow wells?'
              }
            }
          })
        };
      }
      return { ok: true, text: async () => '<rss><channel></channel></rss>' };
    };

    const indiaPost = await generateEnglishPost();
    assert.equal(cfCallsIndia.length, 2, 'Weak filler opener in INDIA mode must trigger Pass 2 polish');
    assert.equal(hasWeakFillerOpener(indiaPost.english.text), false);
    assert.match(indiaPost.english.text, /no longer/i);

    // 2. MUSSAWER_SAFI mode weak opener -> triggers Pass 2 @MussawerSafi rewrite using MUSSAWER_SAFI_SYSTEM_PROMPT
    botSettings.setFocusMode(FOCUS_MODES.MUSSAWER_SAFI, 'test');
    let cfCallsSafi = [];
    globalThis.fetch = async (url, opts) => {
      if (String(url).includes('api.cloudflare.com')) {
        const body = JSON.parse(opts.body);
        cfCallsSafi.push(body);
        if (cfCallsSafi.length === 1) {
          return {
            ok: true,
            json: async () => ({
              success: true,
              result: {
                response: {
                  topic: 'Western climate sermons vs historical carbon ledger',
                  subtopic: 'Climate double standards',
                  category: 'SAFI_CLIMATE_WEST_HYPOCRISY',
                  text: 'It sounds unreal until you compare old Western coal plants with speeches at climate summits.'
                }
              }
            })
          };
        }
        return {
          ok: true,
          json: async () => ({
            success: true,
            result: {
              response: {
                topic: 'Western climate sermons vs historical carbon ledger',
                subtopic: 'Climate hypocrisy vs industrial necessity',
                category: 'SAFI_CLIMATE_WEST_HYPOCRISY',
                text: 'Western powers to the Global South on green targets: "Shut down every coal plant now."\n\nOur reply is clear: you burned centuries of cheap coal to build rich cities, warm homes, and modern grids — yet preach austerity while half our towns sit in blackouts? No.\n\nClean air? Needed. Climate finance? Missing. The North wants zero emissions built on our poverty. We want clean transitions built on real power.'
              }
            }
          })
        };
      }
      return { ok: true, text: async () => '<rss><channel></channel></rss>' };
    };

    const safiPost = await generateEnglishPost();
    assert.equal(cfCallsSafi.length, 2, 'Weak/short draft in MUSSAWER_SAFI mode must trigger Pass 2 polish');
    assert.equal(cfCallsSafi[0].messages[0].content, MUSSAWER_SAFI_SYSTEM_PROMPT);
    assert.equal(safiPost.english.isLongFormX, false);
    assert.equal(safiPost.english.maxChars, 600);
    assert.ok(safiPost.english.charCount >= 400 && safiPost.english.charCount <= 600);
    assert.equal(/https?:\/\//i.test(safiPost.english.text), false);
    assert.equal(hasWeakFillerOpener(safiPost.english.text), false);
    assert.equal(auditMussawerStyle(safiPost.english.text, { minLength: 400, maxLength: 600 }).compliant, true);
  } finally {
    restoreTestEnv(snap);
  }
});

test('Offline MUSSAWER_SAFI mode rotates unique essays + generates Roman Urdu & Plain Urdu translations', async () => {
  const snap = snapshotTestEnv();
  try {
    config.cloudflareApiToken = '';
    config.cloudflareAccountId = '';
    delete process.env.CLOUDFLARE_API_TOKEN;
    delete process.env.CLOUDFLARE_ACCOUNT_ID;
    delete process.env.GEMINI_API_KEY;
    delete process.env.GROK_API_KEY;
    delete process.env.XAI_API_KEY;
    delete process.env.GROQ_API_KEY;
    globalThis.fetch = async () => { throw new Error('Offline test'); };

    historyStore.posts = [];
    historyStore.seedTopics = new Set();
    historyStore.rebuildIndexes();
    botSettings.setFocusMode(FOCUS_MODES.MUSSAWER_SAFI, 'test');

    const post1 = await generateEnglishPost();
    const post2 = await generateEnglishPost();
    const post3 = await generateEnglishPost();

    const uniqueTopics = new Set([post1.topic, post2.topic, post3.topic]);
    assert.equal(uniqueTopics.size, 3, 'Offline @MussawerSafi generation should rotate to unique topics');
    for (const p of [post1, post2, post3]) {
      assert.equal(p.english.isLongFormX, false);
      assert.ok(p.english.charCount >= 400 && p.english.charCount <= 600);
      assert.equal(/https?:\/\//i.test(p.english.text), false);
      assert.equal(auditMussawerStyle(p.english.text, { minLength: 400, maxLength: 600 }).compliant, true);
    }

    const roman = await generateRomanUrduFromEnglish(post1.english, post1.topic);
    const urdu = await generatePlainUrduFromEnglish(post1.english, post1.topic);
    assert.equal(roman.isLongFormX, false);
    assert.equal(urdu.isLongFormX, false);
    assert.ok(roman.charCount >= 400 && roman.charCount <= 600);
    assert.ok(urdu.charCount >= 400 && urdu.charCount <= 600);
    assert.equal(/https?:\/\//i.test(roman.text), false);
    assert.equal(/https?:\/\//i.test(urdu.text), false);
  } finally {
    restoreTestEnv(snap);
  }
});

test('WhatsApp Option 4 -> 5, direct "mode safi", Main Menu isolation, and HTTP /settings /status /safi-data /trends work end-to-end', async () => {
  const snap = snapshotTestEnv();
  let server = null;
  try {
    config.cloudflareApiToken = '';
    config.cloudflareAccountId = '';
    delete process.env.CLOUDFLARE_API_TOKEN;
    delete process.env.CLOUDFLARE_ACCOUNT_ID;
    delete process.env.GEMINI_API_KEY;
    delete process.env.GROK_API_KEY;
    delete process.env.XAI_API_KEY;
    delete process.env.GROQ_API_KEY;
    config.ownerPhoneNumber = '923001112233';

    globalThis.fetch = async () => ({ ok: true, text: async () => '<rss><channel></channel></rss>' });
    historyStore.posts = [];
    historyStore.seedTopics = new Set();
    historyStore.rebuildIndexes();
    botSettings.reset();
    whatsappWorkflow.currentPendingPost = null;
    whatsappWorkflow.status = 'IDLE';
    whatsappWorkflow.resetTransientMenus();

    // 1. Main Menu bare "5" stays safely on Main Menu (does NOT switch to Safi mode directly)
    const bare5 = await whatsappWorkflow.handleOwnerReply('5', '923001112233');
    assert.equal(bare5.action, 'MAIN_MENU');
    assert.equal(botSettings.getFocusMode(), FOCUS_MODES.INDIA);

    // 2. Open Bot Settings ("4") -> Select Option "5" (@MussawerSafi Style)
    const openSettings = await whatsappWorkflow.handleOwnerReply('4', '923001112233');
    assert.equal(openSettings.action, 'AWAITING_BOT_SETTINGS');
    assert.match(openSettings.message, /@MussawerSafi Style/);

    const pickSafi = await whatsappWorkflow.handleOwnerReply('5', '923001112233');
    assert.equal(pickSafi.action, 'BOT_MODE_UPDATED');
    assert.equal(pickSafi.focusMode, FOCUS_MODES.MUSSAWER_SAFI);
    assert.equal(botSettings.getFocusMode(), FOCUS_MODES.MUSSAWER_SAFI);

    // 3. View trends (`2`) shows @MussawerSafi Editorial Beats
    const trendsReply = await whatsappWorkflow.handleOwnerReply('2', '923001112233');
    assert.equal(trendsReply.action, 'TRENDS_LIST');
    assert.match(trendsReply.message, /@MussawerSafi Beats/);

    // 4. Direct switch back to India and back via "mode safi"
    const toIndia = await whatsappWorkflow.handleOwnerReply('mode india', '923001112233');
    assert.equal(toIndia.focusMode, FOCUS_MODES.INDIA);
    const toSafi = await whatsappWorkflow.handleOwnerReply('mode safi', '923001112233');
    assert.equal(toSafi.focusMode, FOCUS_MODES.MUSSAWER_SAFI);

    // 5. HTTP Server endpoints
    server = startServer(0);
    await new Promise(resolve => {
      if (server.listening) return resolve();
      server.once('listening', resolve);
    });
    const addr = server.address();
    const baseUrl = `http://127.0.0.1:${addr.port}`;
    const realFetch = snap.fetch;

    const statusRes = await realFetch(`${baseUrl}/status`).then(r => r.json());
    assert.equal(statusRes.botSettings.focusMode, FOCUS_MODES.MUSSAWER_SAFI);
    assert.equal(statusRes.contentEngine.mode, 'MUSSAWER_SAFI_IR_NARRATIVE_ESSAY_ENGINE');
    assert.equal(statusRes.contentEngine.monitoredBeats.length, 8);

    const safiDataRes = await realFetch(`${baseUrl}/safi-data`).then(r => r.json());
    assert.equal(safiDataRes.success, true);
    assert.equal(safiDataRes.snapshot.beats.length, 8);

    const trendsHttp = await realFetch(`${baseUrl}/trends?mode=MUSSAWER_SAFI`).then(r => r.json());
    assert.equal(trendsHttp.success, true);
    assert.equal(trendsHttp.focusMode, FOCUS_MODES.MUSSAWER_SAFI);
    assert.ok(trendsHttp.trends.some(t => t.isMussawerSafiTopic === true));

    const settingsPost = await realFetch(`${baseUrl}/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ focusMode: 'INDIA' })
    }).then(r => r.json());
    assert.equal(settingsPost.success, true);
    assert.equal(settingsPost.focusMode, FOCUS_MODES.INDIA);
  } finally {
    if (server) {
      await new Promise(resolve => server.close(resolve));
    }
    postScheduler.stop();
    keepAliveService.stop();
    restoreTestEnv(snap);
  }
});

test('Regression: RSS feeds strip "- news" and wildlife noise, and fallback synthesis never leaks prompt context or truncates mid-word', async () => {
  const snap = snapshotTestEnv();
  try {
    // 1. RSS cleaning + noise rejection for Mongabay wildlife & trailing "- news"
    const rssXml = `<rss version="2.0"><channel>
      <item><title>On India’s islands in the stream, farmers and elephants try to get along - news</title></item>
      <item><title>Coaching fees in Kota rise steeply while engineering seat odds shrink - news - The Hindu</title></item>
    </channel></rss>`;
    const parsed = parseDailyCategoryRss(rssXml, { category: 'INDIA_EDUCATION_MIGRATION', source: 'daily_rss_india_education' });
    assert.equal(parsed.length, 1, 'Wildlife elephant headline should be filtered out');
    assert.equal(parsed[0].topic, 'Coaching fees in Kota rise steeply while engineering seat odds shrink');
    assert.equal(hasPromptInstructionLeakage(parsed[0].context), false, 'RSS context must never embed prompt instructions');

    const safiXml = `<rss version="2.0"><channel>
      <item><title>Global South capitals push back against climate summit double standards - news</title></item>
    </channel></rss>`;
    const parsedSafi = parseMussawerRss(safiXml, { id: 'SAFI_CLIMATE_WEST_HYPOCRISY', label: 'Climate & West Hypocrisy' });
    assert.equal(parsedSafi.length, 1);
    assert.equal(parsedSafi[0].topic, 'Global South capitals push back against climate summit double standards');
    assert.equal(hasPromptInstructionLeakage(parsedSafi[0].context), false);

    // 2. Whole-word phrase truncation & sentence splitting guard
    const truncatedPhrase = cleanWholeWordPhrase("On India's islands in the stream, farmers and elephants try to get along - news", 52);
    assert.equal(truncatedPhrase.includes('...'), false);
    assert.equal(truncatedPhrase.endsWith('alon'), false);

    const splitEllipsis = splitSentences('Some headline phrase... keeps running smoothly.');
    assert.equal(splitEllipsis.length, 1, 'Mid-sentence ellipsis followed by lowercase must not split across paragraphs');

    // 3. Exhaust ALL 16 curated India banks and force offline synthesis from a long live trend topic
    botSettings.setFocusMode(FOCUS_MODES.INDIA, 'regression_test');
    historyStore.posts = [...FALLBACK_BANK, ...INDIA_EXTENDED_TREND_BANK].map((item, idx) => ({
      id: idx + 1,
      topic: item.topic,
      subtopic: item.subtopic,
      seedTopic: item.topic,
      englishText: item.english.text,
      createdAt: new Date().toISOString()
    }));
    historyStore.seedTopics = new Set(historyStore.posts.map(p => p.topic.toLowerCase()));
    historyStore.rebuildIndexes();

    delete process.env.CLOUDFLARE_API_TOKEN;
    delete process.env.CLOUDFLARE_ACCOUNT_ID;
    config.cloudflareApiToken = '';
    config.cloudflareAccountId = '';
    delete process.env.GEMINI_API_KEY;
    delete process.env.GROK_API_KEY;
    delete process.env.XAI_API_KEY;
    delete process.env.GROQ_API_KEY;

    const synthesized = await generateEnglishPost('', '', null, false, {
      focusMode: FOCUS_MODES.INDIA,
      selectedTrend: {
        topic: 'Indian gig riders face rising fuel bills and harsh loan penalties across crowded metro routes',
        context: 'Live India daily trend (Mint): Explain the surprising hidden cause and real effect on everyday Indians—never write like a news bulletin.',
        category: 'INDIA_TECH_SCAMS_GIG',
        source: 'daily_rss_india_tech_gig',
        isIndiaTopic: true
      }
    });

    const text = synthesized.english.text;
    assert.equal(synthesized.topic, 'Indian gig riders face rising fuel bills and harsh loan penalties across crowded metro routes');
    assert.ok(synthesized.english.charCount >= 400 && synthesized.english.charCount <= 600, `Unexpected length: ${synthesized.english.charCount}`);
    assert.equal(hasPromptInstructionLeakage(text), false, `Prompt leaked into synthesized post: ${text}`);
    assert.equal(text.includes('...'), false, `Unexpected dangling ellipsis in synthesized post: ${text}`);
    assert.equal(hasWeakFillerOpener(text), false);
    assert.equal(auditDraftForSimplification(text).needsPolish, false);
    assert.equal(text.split(/\n\s*\n/).length, 3, 'Must preserve exact 3-paragraph layout');
  } finally {
    restoreTestEnv(snap);
  }
});

