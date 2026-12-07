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
import { MUSSAWER_SAFI_SYSTEM_PROMPT } from '../src/utils/simpleEnglish.js';
import {
  MUSSAWER_SAFI_BANK,
  formatSafiEntry,
  cleanWholeWordPhrase,
  hasPromptInstructionLeakage,
  splitSentences,
  generateEnglishPost,
  generateRomanUrduFromEnglish,
  generatePlainUrduFromEnglish
} from '../src/generator/aiService.js';
import { whatsappWorkflow } from '../src/whatsapp/workflow.js';
import { whatsappClient } from '../src/whatsapp/client.js';
import { startServer } from '../src/whatsapp/server.js';
import { postScheduler } from '../src/utils/scheduler.js';
import { keepAliveService } from '../src/utils/keepAlive.js';
import { xService } from '../src/x/xService.js';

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
    wfLastTrends: whatsappWorkflow.lastShownTrends,
    origSendText: whatsappClient.sendText,
    origPublishTweet: xService.publishTweet,
    origGetStatus: xService.getStatus
  };
}

function restoreTestEnv(snap) {
  globalThis.fetch = snap.fetch;
  whatsappClient.sendText = snap.origSendText;
  xService.publishTweet = snap.origPublishTweet;
  xService.getStatus = snap.origGetStatus;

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

test('auditMussawerStyle & formatSafiEntry enforce @MussawerSafi voice and strip ALL links, domains, and reference lines', () => {
  const strongEssay = [
    'Cinema is no longer storytelling. It is loud state theater. Earlier scripts sold romance. Now scripts sell suspicion and fear.',
    'Love story? Hero and villain. History? Rewritten on posters. Actors who ask hard questions face boycotts. Directors who speak freely face silence. Studios that flatter power collect awards.',
    'This is not entertainment. It is consent engineering. Cinema once taught ordinary people how to question power. Now it teaches them whom to fear.'
  ].join('\n\n');

  const strongAudit = auditMussawerStyle(strongEssay, { minLength: 400, maxLength: 950 });
  assert.equal(strongAudit.compliant, true, `Expected compliant essay, got issues: ${strongAudit.issues.join(', ')}`);
  assert.ok(strongAudit.score >= 64);
  assert.ok(strongAudit.strengths.includes('thesis_contrast_opener'));
  assert.ok(strongAudit.strengths.includes('qa_or_colon_punches'));
  assert.ok(strongAudit.strengths.includes('strong_closing_inversion'));

  // Audit flags https://, www., and bare domain paths
  assert.ok(auditMussawerStyle(`${strongEssay} https://example.com/news`).issues.includes('contains_url'));
  assert.ok(auditMussawerStyle(`${strongEssay} www.example.org/story`).issues.includes('contains_url'));
  assert.ok(auditMussawerStyle(`${strongEssay} reuters.com/world/india-report`).issues.includes('contains_url'));

  // formatSafiEntry strips URLs, bare domains, Markdown links, hashtags, emojis, and Source:/Reference: lines
  const dirtyDraft =
    `${strongEssay}\n\nRead [more here](https://reuters.com/test) or www.thehindu.com/news and bbc.com/world/asia #India 🚨\nSource: https://example.com/ref\nReference: Reuters Desk`;
  const cleaned = formatSafiEntry(dirtyDraft);
  assert.equal(/https?:\/\/|www\.|reuters\.com|bbc\.com|example\.com/i.test(cleaned.text), false);
  assert.equal(/\b(?:Source|Reference)\s*:/i.test(cleaned.text), false);
  assert.equal(/#\w+/.test(cleaned.text), false);
  assert.equal(/\p{Extended_Pictographic}/u.test(cleaned.text), false);
  assert.equal(cleaned.hashtags, '');

  const weakFillers = [
    'It sounds unreal until you check the numbers in major cities today.',
    'Behind all the loud headlines, factories still struggle for steady power.',
    'Few people know why water tables fell so fast over ten years.',
    'One crazy rule changed how banks lend money.'
  ];
  for (const filler of weakFillers) {
    assert.equal(hasWeakFillerOpener(filler), true, `Expected weak filler match for: ${filler}`);
  }

  assert.equal(classifyMussawerBeat('Bollywood cinema censors critics'), 'SAFI_MEDIA_PROPAGANDA');
  assert.equal(classifyMussawerBeat('Cricket handshake controversy at Asia Cup'), 'SAFI_CRICKET_DIPLOMACY');
  assert.equal(classifyMussawerBeat('Coal treaty demands on the Global South'), 'SAFI_CLIMATE_WEST_HYPOCRISY');
  assert.equal(MUSSAWER_SAFI_BEATS.length, 8);
  assert.ok(MUSSAWER_SAFI_EVERGREEN_TOPICS.length >= 8);
});

test('botSettings locks MUSSAWER_SAFI as the sole primary genre and auto-migrates legacy settings', () => {
  const snap = snapshotTestEnv();
  try {
    assert.deepEqual(Object.keys(FOCUS_MODES), ['MUSSAWER_SAFI']);
    assert.equal(botSettings.listModes().length, 1);
    assert.equal(botSettings.listModes()[0].id, FOCUS_MODES.MUSSAWER_SAFI);

    // Valid @MussawerSafi aliases normalize to MUSSAWER_SAFI
    assert.equal(botSettings.normalizeFocusMode('1'), FOCUS_MODES.MUSSAWER_SAFI);
    assert.equal(botSettings.normalizeFocusMode('safi'), FOCUS_MODES.MUSSAWER_SAFI);
    assert.equal(botSettings.normalizeFocusMode('mussawer'), FOCUS_MODES.MUSSAWER_SAFI);
    assert.equal(botSettings.normalizeFocusMode('mussawesafi'), FOCUS_MODES.MUSSAWER_SAFI);
    assert.equal(botSettings.normalizeFocusMode('musawesafi'), FOCUS_MODES.MUSSAWER_SAFI);
    assert.equal(botSettings.normalizeFocusMode('ir analyst'), FOCUS_MODES.MUSSAWER_SAFI);

    // Removed categories return null and cannot be selected
    assert.equal(botSettings.normalizeFocusMode('INDIA'), null);
    assert.equal(botSettings.normalizeFocusMode('US_CHINA_WAR'), null);
    assert.equal(botSettings.normalizeFocusMode('GLOBAL_WARS'), null);
    assert.equal(botSettings.normalizeFocusMode('INDIAN_POLITICS'), null);
    assert.throws(() => botSettings.setFocusMode('INDIA', 'test'), /MUSSAWER_SAFI/);

    // Legacy saved settings file auto-migrates to MUSSAWER_SAFI on load()
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify({ focusMode: 'INDIA', updatedBy: 'legacy' }), 'utf8');
    botSettings.load();
    assert.equal(botSettings.getFocusMode(), FOCUS_MODES.MUSSAWER_SAFI);
    assert.equal(botSettings.isMussawerSafiMode(), true);
    assert.equal(botSettings.isIndiaMode(), false);
    const migrated = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
    assert.equal(migrated.focusMode, FOCUS_MODES.MUSSAWER_SAFI);
  } finally {
    restoreTestEnv(snap);
  }
});

test('MUSSAWER_SAFI_BANK passes @MussawerSafi style audit with ZERO URLs, hashtags, or emojis across English, Roman Urdu, and Plain Urdu', () => {
  assert.equal(MUSSAWER_SAFI_BANK.length, 8);
  const seenCats = new Set();
  for (const item of MUSSAWER_SAFI_BANK) {
    seenCats.add(item.category);
    const engEntry = formatSafiEntry(item.english.text);
    assert.ok(engEntry.charCount >= 420 && engEntry.charCount <= 950, `Safi essay out of range (${engEntry.charCount}): ${item.topic}`);
    assert.equal(engEntry.isLongFormX, true);
    const safiAudit = auditMussawerStyle(engEntry.text, { minLength: 420, maxLength: 950 });
    assert.equal(safiAudit.compliant, true, `Safi bank item failed audit (${safiAudit.issues.join(', ')}): ${item.topic}`);
    assert.equal(/(?:https?:\/\/|www\.)/i.test(item.english.text), false);
    assert.equal(/(?:https?:\/\/|www\.)/i.test(item.romanUrdu?.text || ''), false);
    assert.equal(/(?:https?:\/\/|www\.)/i.test(item.plainUrdu?.text || ''), false);
    assert.ok(item.romanUrdu?.text && item.romanUrdu.text.length >= 420, `Missing long Roman Urdu for ${item.topic}`);
    assert.ok(item.plainUrdu?.text && item.plainUrdu.text.length >= 420, `Missing long Plain Urdu for ${item.topic}`);
  }
  assert.equal(seenCats.size, 8);
});

test('Cloudflare AI routes BOTH auto-trends and custom topics through MUSSAWER_SAFI_SYSTEM_PROMPT + Pass 2 rewrite with ZERO links', async () => {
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

    // 1. Auto-trending weak/short draft -> triggers Pass 2 @MussawerSafi rewrite and strips any accidental URL
    let cfCallsTrend = [];
    globalThis.fetch = async (url, opts) => {
      if (String(url).includes('api.cloudflare.com')) {
        const body = JSON.parse(opts.body);
        cfCallsTrend.push(body);
        if (cfCallsTrend.length === 1) {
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
                text: 'Western powers to the Global South on green targets: "Shut down every coal plant right now."\n\nOur reply is clear: you burned centuries of cheap coal to build rich cities, warm homes, and modern electric grids — yet preach austerity while half our towns still sit in blackouts? No.\n\nClean air? Needed. Fair climate finance? Still missing. The North wants zero emissions built on our poverty. We want clean transitions built on real power.\n\nSource: https://example.com/climate-report'
              }
            }
          })
        };
      }
      return { ok: true, text: async () => '<rss><channel></channel></rss>' };
    };

    const trendPost = await generateEnglishPost();
    assert.equal(cfCallsTrend.length, 2, 'Weak/short draft must trigger Pass 2 @MussawerSafi rewrite');
    assert.equal(cfCallsTrend[0].messages[0].content, MUSSAWER_SAFI_SYSTEM_PROMPT);
    assert.equal(trendPost.english.isLongFormX, true);
    assert.equal(trendPost.english.maxChars, 950);
    assert.equal(/(?:https?:\/\/|www\.)/i.test(trendPost.english.text), false, 'Output must strip accidental URLs');
    assert.deepEqual(trendPost.sourceUrls, []);
    assert.equal(trendPost.primarySourceUrl, '');
    assert.equal(auditMussawerStyle(trendPost.english.text, { minLength: 420, maxLength: 950 }).compliant, true);

    // 2. Custom topic ALSO uses MUSSAWER_SAFI_SYSTEM_PROMPT and produces @MussawerSafi style with zero links
    let cfCallsCustom = [];
    globalThis.fetch = async (url, opts) => {
      if (String(url).includes('api.cloudflare.com')) {
        const body = JSON.parse(opts.body);
        cfCallsCustom.push(body);
        return {
          ok: true,
          json: async () => ({
            success: true,
            result: {
              response: {
                topic: 'AI governance and corporate monopolies',
                subtopic: 'Open slogans vs closed silicon gates',
                category: 'SAFI_EMPIRE_GEOPOLITICS',
                text: 'Big Tech AI is no longer an open laboratory. It is a fenced empire run by three cloud landlords.\n\nSafety summits? Polished speeches. Compute access? Locked behind billion-dollar tolls. Startups that comply get credits. Researchers who question monopolies lose access. Regulators who ask for audits get buried in lobbying.\n\nThis is not innovation for humanity. It is rent extraction dressed as futurism. Silicon Valley once promised open tools for everyone. Now it sells permission slips to use your own voice.'
              }
            }
          })
        };
      }
      return { ok: true, text: async () => '<rss><channel></channel></rss>' };
    };

    const customPost = await generateEnglishPost('AI regulation and big tech monopolies', '', null, true);
    assert.equal(cfCallsCustom.length, 1);
    assert.equal(cfCallsCustom[0].messages[0].content, MUSSAWER_SAFI_SYSTEM_PROMPT);
    assert.equal(auditMussawerStyle(customPost.english.text, { minLength: 420, maxLength: 950 }).compliant, true);
    assert.deepEqual(customPost.sourceUrls, []);
    assert.equal(customPost.primarySourceUrl, '');
  } finally {
    restoreTestEnv(snap);
  }
});

test('Offline trending + custom topics rotate in @MussawerSafi style, translations stay clean, and WhatsApp/X emit ZERO links', async () => {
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

    const post1 = await generateEnglishPost();
    const post2 = await generateEnglishPost();
    const customOffline = await generateEnglishPost('Digital privacy and state surveillance', '', null, true);

    assert.notEqual(post1.topic, post2.topic);
    for (const p of [post1, post2, customOffline]) {
      assert.equal(p.english.isLongFormX, true);
      assert.ok(p.english.charCount >= 420 && p.english.charCount <= 950);
      assert.equal(auditMussawerStyle(p.english.text, { minLength: 420, maxLength: 950 }).compliant, true);
      assert.deepEqual(p.sourceUrls, []);
      assert.equal(p.primarySourceUrl, '');
      assert.equal(/(?:https?:\/\/|www\.)/i.test(p.english.text), false);
    }

    const roman = await generateRomanUrduFromEnglish(post1.english, post1.topic);
    const urdu = await generatePlainUrduFromEnglish(post1.english, post1.topic);
    assert.equal(roman.isLongFormX, true);
    assert.equal(urdu.isLongFormX, true);
    assert.ok(roman.charCount >= 420);
    assert.ok(urdu.charCount >= 420);
    assert.equal(/(?:https?:\/\/|www\.)/i.test(roman.text), false);
    assert.equal(/(?:https?:\/\/|www\.)/i.test(urdu.text), false);

    // WhatsApp review screen emits ZERO reference URLs even if legacy fields are passed
    let capturedWaBody = '';
    whatsappClient.sendText = async (_to, text) => {
      capturedWaBody = text;
      return { messages: [{ id: 'mock-wa-1' }] };
    };
    await whatsappClient.sendEnglishPostForReview('923001112233', {
      ...post1,
      sourceUrls: ['https://example.com/should-never-appear'],
      primarySourceUrl: 'https://example.com/hidden'
    });
    assert.equal(/https?:\/\/|www\.|Internal Source URLs/i.test(capturedWaBody), false, 'WhatsApp review card must contain ZERO links or references');
    assert.match(capturedWaBody, /@MussawerSafi Style/);

    // publishToX strips any accidental URL or Source line defensively
    let publishedToX = '';
    xService.publishTweet = async (text) => {
      publishedToX = text;
      return { id: 'tweet-clean-1', text };
    };
    xService.getStatus = async () => ({ connected: true, user: { username: 'MussawerSafi' } });
    await whatsappWorkflow.publishToX(
      'English',
      { fullPost: `${post1.english.text}\n\nSource: https://example.com/leak\nwww.leak.org/path` },
      post1.topic
    );
    assert.equal(/https?:\/\/|www\.|Source:/i.test(publishedToX), false, 'Published X post must contain ZERO URLs or reference lines');
  } finally {
    restoreTestEnv(snap);
  }
});

test('WhatsApp Bot Settings (Option 4 -> 1), trends (2), and HTTP /status /settings /safi-data /trends lock strictly to MUSSAWER_SAFI', async () => {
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

    // 1. Open Bot Settings ("4") -> only @MussawerSafi option is listed (no India / US-China / Global Wars / Politics)
    const openSettings = await whatsappWorkflow.handleOwnerReply('4', '923001112233');
    assert.equal(openSettings.action, 'AWAITING_BOT_SETTINGS');
    assert.match(openSettings.message, /@MussawerSafi Style/);
    assert.equal(/US–China War Mode|Ongoing Global Wars Mode|Indian Politics News Bot/i.test(openSettings.message), false);

    // Selecting "2" inside Bot Settings stays in settings with guidance (removed mode rejected)
    const tryRemoved = await whatsappWorkflow.handleOwnerReply('2', '923001112233');
    assert.equal(tryRemoved.action, 'AWAITING_BOT_SETTINGS');
    assert.equal(botSettings.getFocusMode(), FOCUS_MODES.MUSSAWER_SAFI);

    // Selecting "1" confirms MUSSAWER_SAFI
    const confirmSafi = await whatsappWorkflow.handleOwnerReply('1', '923001112233');
    assert.equal(confirmSafi.action, 'BOT_MODE_UPDATED');
    assert.equal(confirmSafi.focusMode, FOCUS_MODES.MUSSAWER_SAFI);

    // 2. View trends (`2`) shows @MussawerSafi Beats with zero URLs
    const trendsReply = await whatsappWorkflow.handleOwnerReply('2', '923001112233');
    assert.equal(trendsReply.action, 'TRENDS_LIST');
    assert.match(trendsReply.message, /@MussawerSafi Beats/);
    assert.equal(/https?:\/\/|www\./i.test(trendsReply.message), false);

    // 3. HTTP Server endpoints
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

    const trendsHttp = await realFetch(`${baseUrl}/trends`).then(r => r.json());
    assert.equal(trendsHttp.success, true);
    assert.equal(trendsHttp.focusMode, FOCUS_MODES.MUSSAWER_SAFI);
    assert.ok(trendsHttp.trends.some(t => t.isMussawerSafiTopic === true));

    // Attempting to switch HTTP /settings to removed INDIA mode returns 400
    const badSettings = await realFetch(`${baseUrl}/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ focusMode: 'INDIA' })
    });
    assert.equal(badSettings.status, 400);

    const goodSettings = await realFetch(`${baseUrl}/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ focusMode: 'MUSSAWER_SAFI' })
    }).then(r => r.json());
    assert.equal(goodSettings.success, true);
    assert.equal(goodSettings.focusMode, FOCUS_MODES.MUSSAWER_SAFI);
  } finally {
    if (server) {
      await new Promise(resolve => server.close(resolve));
    }
    postScheduler.stop();
    keepAliveService.stop();
    restoreTestEnv(snap);
  }
});

test('Regression: @MussawerSafi RSS parsing strips "- news", avoids prompt leakage, and cleanWholeWordPhrase avoids mid-word truncation', () => {
  const safiXml = `<rss version="2.0"><channel>
    <item><title>Global South capitals push back against climate summit double standards - news</title></item>
  </channel></rss>`;
  const parsedSafi = parseMussawerRss(safiXml, { id: 'SAFI_CLIMATE_WEST_HYPOCRISY', label: 'Climate & West Hypocrisy' });
  assert.equal(parsedSafi.length, 1);
  assert.equal(parsedSafi[0].topic, 'Global South capitals push back against climate summit double standards');
  assert.equal(hasPromptInstructionLeakage(parsedSafi[0].context), false);
  assert.equal(parsedSafi[0].url, undefined);

  const truncatedPhrase = cleanWholeWordPhrase("On India's islands in the stream, farmers and elephants try to get along - news", 52);
  assert.equal(truncatedPhrase.includes('...'), false);
  assert.equal(truncatedPhrase.endsWith('alon'), false);

  const splitEllipsis = splitSentences('Some headline phrase... keeps running smoothly.');
  assert.equal(splitEllipsis.length, 1, 'Mid-sentence ellipsis followed by lowercase must not split across paragraphs');
});
