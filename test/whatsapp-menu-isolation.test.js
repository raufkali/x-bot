import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../src/config.js';
import { botSettings, FOCUS_MODES } from '../src/db/botSettings.js';
import { historyStore } from '../src/db/historyStore.js';
import { formatTrendsForWhatsApp } from '../src/generator/trendFetcher.js';
import { whatsappWorkflow } from '../src/whatsapp/workflow.js';
import { xService } from '../src/x/xService.js';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const SETTINGS_FILE = path.join(DATA_DIR, 'bot_settings.json');
const TRENDS_CACHE_FILE = path.join(DATA_DIR, 'trends_cache.json');
const HISTORY_FILE = path.join(DATA_DIR, 'post_history.json');

function snapshotTestEnv() {
  return {
    settingsRaw: fs.existsSync(SETTINGS_FILE) ? fs.readFileSync(SETTINGS_FILE, 'utf8') : null,
    trendsRaw: fs.existsSync(TRENDS_CACHE_FILE) ? fs.readFileSync(TRENDS_CACHE_FILE, 'utf8') : null,
    historyRaw: fs.existsSync(HISTORY_FILE) ? fs.readFileSync(HISTORY_FILE, 'utf8') : null,
    ownerPhoneNumber: config.ownerPhoneNumber,
    whatsappToken: config.whatsappToken,
    whatsappPhoneNumberId: config.whatsappPhoneNumberId,
    cfToken: config.cloudflareApiToken,
    cfAccount: config.cloudflareAccountId,
    envSnapshot: { ...process.env },
    origFetch: globalThis.fetch,
    origPublishTweet: xService.publishTweet,
    origGetStatus: xService.getStatus
  };
}

function restoreTestEnv(snap) {
  whatsappWorkflow.currentPendingPost = null;
  whatsappWorkflow.approvedPost = null;
  whatsappWorkflow.status = 'IDLE';
  whatsappWorkflow.resetTransientMenus();

  if (snap.settingsRaw === null) {
    if (fs.existsSync(SETTINGS_FILE)) fs.unlinkSync(SETTINGS_FILE);
  } else {
    fs.writeFileSync(SETTINGS_FILE, snap.settingsRaw);
  }
  botSettings.load();

  if (snap.trendsRaw === null) {
    if (fs.existsSync(TRENDS_CACHE_FILE)) fs.unlinkSync(TRENDS_CACHE_FILE);
  } else {
    fs.writeFileSync(TRENDS_CACHE_FILE, snap.trendsRaw);
  }

  if (snap.historyRaw === null) {
    historyStore.reset();
  } else {
    fs.writeFileSync(HISTORY_FILE, snap.historyRaw);
    historyStore.load();
  }

  config.ownerPhoneNumber = snap.ownerPhoneNumber;
  config.whatsappToken = snap.whatsappToken;
  config.whatsappPhoneNumberId = snap.whatsappPhoneNumberId;
  config.cloudflareApiToken = snap.cfToken;
  config.cloudflareAccountId = snap.cfAccount;
  globalThis.fetch = snap.origFetch;
  xService.publishTweet = snap.origPublishTweet;
  xService.getStatus = snap.origGetStatus;

  for (const key of ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID', 'GEMINI_API_KEY', 'GROK_API_KEY', 'XAI_API_KEY', 'GROQ_API_KEY']) {
    if (snap.envSnapshot[key] === undefined) delete process.env[key];
    else process.env[key] = snap.envSnapshot[key];
  }
}

function setupOfflineHarness() {
  historyStore.reset();
  botSettings.reset();
  whatsappWorkflow.currentPendingPost = null;
  whatsappWorkflow.approvedPost = null;
  whatsappWorkflow.status = 'IDLE';
  whatsappWorkflow.resetTransientMenus();
  config.ownerPhoneNumber = '923001234567';
  config.cloudflareApiToken = 'mock-cf-token';
  config.cloudflareAccountId = 'mock-cf-acct';
  process.env.CLOUDFLARE_API_TOKEN = 'mock-cf-token';
  process.env.CLOUDFLARE_ACCOUNT_ID = 'mock-cf-acct';
  delete process.env.GEMINI_API_KEY;
  delete process.env.GROK_API_KEY;
  delete process.env.XAI_API_KEY;
  delete process.env.GROQ_API_KEY;

  let mockSeq = 0;
  let lastGeneratedEnglish = '';
  globalThis.fetch = async (url, init = {}) => {
    const urlStr = String(url || '');
    if (urlStr.includes('api.cloudflare.com') && urlStr.includes('bge-')) {
      mockSeq += 1;
      const vec = [Math.cos(mockSeq * 0.9), Math.sin(mockSeq * 0.9), Math.cos(mockSeq * 1.7), Math.sin(mockSeq * 1.7)];
      const payload = { success: true, result: { data: [vec] } };
      return { ok: true, status: 200, json: async () => payload, text: async () => JSON.stringify(payload) };
    }
    if (urlStr.includes('api.cloudflare.com')) {
      mockSeq += 1;
      const bodyObj = JSON.parse(init.body || '{}');
      const userPrompt = bodyObj.messages?.find((m) => m.role === 'user')?.content || '';
      const sysPrompt = bodyObj.messages?.find((m) => m.role === 'system')?.content || '';

      const srcNums = Array.from(new Set((lastGeneratedEnglish.match(/\b\d+(?:[.,]\d+)?%?/g) || [])));
      const numClauseRoman = srcNums.length > 0 ? ` Is jaize mein ${srcNums.join(', ')} jaise ahem aidad-o-shumar ka hawala shamil hai.` : '';
      const numClauseUrdu = srcNums.length > 0 ? ` اس جائزے میں ${srcNums.join('، ')} جیسے اہم اعداد و شمار شامل ہیں۔` : '';

      // Translation requests (Roman Urdu or Plain Urdu) — 550-720 chars, 3 clean plain-text paragraphs
      if (/roman\s+urdu/i.test(sysPrompt) || /roman\s+urdu/i.test(userPrompt)) {
        const text =
          `Bharat ke is naye policy qadam ne wazeh taur par dikhaya hai ke sarkari idare zameeni satah par awaami sahuliyat aur rozmarra intizami nizam ko kis tarah manazam kar rahe hain.${numClauseRoman}\n\n` +
          `Riyasati mahkame, district engineers aur azad mahireen is mansoobe ki asal wajahon, raftaar, akhrajat ki wasooli aur local governance ke darmiyan tawazun ka bariki se jaiza le rahe hain, kyunke budget aur capacity mein farq seedha natayej par asar dalta hai.\n\n` +
          `Aane wale saalon mein aam shehriyon ke liye behtar services, musalsal financing aur shaffaf public audit hi is framework ki zameeni kamyabi aur chhote shehron tak phelav ka faisla karenge.`;
        const payload = { success: true, result: { response: { text, post: text } } };
        return { ok: true, status: 200, json: async () => payload, text: async () => JSON.stringify(payload) };
      }
      if (/plain\s+urdu|urdu\s+script|nastaliq/i.test(sysPrompt) || /urdu\s+script/i.test(userPrompt)) {
        const text =
          `بھارت کے اس نئے پالیسی اقدام نے واضح طور پر دکھایا ہے کہ سرکاری ادارے زمینی سطح پر عوامی سہولیات اور روزمرہ انتظامی نظام کو کس طرح منظم کر رہے ہیں، جس سے ریاستی اور ضلعی سطح پر نئے عملی تقاضے سامنے آئے ہیں۔${numClauseUrdu}\n\n` +
          `ریاستی محکمے، فیلڈ آڈیٹرز اور آزاد ماہرین اس منصوبے کے بنیادی اسباب، عملدرآمد کی رفتار، اخراجات کی وصولی اور مقامی گورننس کے درمیان توازن کا باریکی سے جائزہ لے رہے ہیں کیونکہ بجٹ اور ادارہ جاتی صلاحیت کا فرق براہِ راست نتائج کو متاثر کرتا ہے۔\n\n` +
          `آنے والے برسوں میں عام شہریوں کے لیے خدمات کا معیار، مستقل فنڈنگ اور شفاف عوامی آڈٹ ہی اس نظام کی حقیقی کامیابی اور چھوٹے شہروں تک پھیلاؤ کا فیصلہ کریں گے۔`;
        const payload = { success: true, result: { response: { text, post: text } } };
        return { ok: true, status: 200, json: async () => payload, text: async () => JSON.stringify(payload) };
      }

      // @MussawerSafi English essay grounded in the selected topic (520-680 chars, 3 stacked micro-paragraphs, zero links)
      const topicMatch = userPrompt.match(/(?:TOPIC\s*\/\s*ANGLE|LOCKED TOPIC[^:\n]*|SELECTED TOPIC[^:\n]*|TOPIC):\s*"?([^"\n]+)"?/i);
      const lockedTopic = topicMatch ? topicMatch[1].trim() : `Global Narrative Shift ${mockSeq}`;
      const openingVariants = [
        `${lockedTopic} is no longer about what official posters promise. It is about who holds leverage while ordinary citizens absorb the cost.`,
        `Earlier ${lockedTopic} was sold as shared progress. Now it works as a stage where power polishes its image and hides the ground bill.`,
        `If questioning ${lockedTopic} is now treated as disloyalty, where does this end for open debate and public accountability?`,
        `Power to the public on ${lockedTopic}: "Celebrate the headline and ignore the ground ledger."`
      ];
      const middleVariants = [
        `Glossy summits? Loud applause. Street reality? Quiet exhaustion. Critics who check records face smears. Workers who ask for fairness face silence. Insiders who flatter power collect contracts.`,
        `Official briefings promise reform. Budgets fund spectacle. Today it is one quiet rule change, tomorrow another closed door, and eventually no independent audit left standing.`,
        `Praise the script? You get airtime. Point to the gap? You get sidelined. The establishment sells the world an image of effortless control while everyday households pay every hidden fee.`,
        `Slogans promise speed. Courts face backlog. When institutions serve headlines instead of people, public trust drains faster than any press campaign can refill it.`
      ];
      const closingVariants = [
        `This is not accidental friction. It is power protecting its narrative. ${lockedTopic} once promised dignity. Now it teaches everyone how fast slogans outrun reality.`,
        `Real reform in ${lockedTopic} will not come from speeches, studios, or slogans. It will come when ordinary people hold institutions to account.`,
        `A system that cannot face honest scrutiny cannot claim to champion fairness — only remain a prisoner of its own PR.`,
        `The powerful want applause built on silence. Citizens want accountability built on truth.`
      ];
      const idx = (mockSeq - 1) % 4;
      const postText = `${openingVariants[idx]}\n\n${middleVariants[idx]}\n\n${closingVariants[idx]}`;
      lastGeneratedEnglish = postText;
      const payload = {
        success: true,
        result: {
          response: {
            topic: lockedTopic,
            subtopic: `Image vs reality in ${lockedTopic}`,
            category: 'SAFI_EMPIRE_GEOPOLITICS',
            text: postText
          }
        }
      };
      return { ok: true, status: 200, json: async () => payload, text: async () => JSON.stringify(payload) };
    }
    throw new Error('Offline test mode');
  };

  const publishedCalls = [];
  xService.publishTweet = async (text) => {
    publishedCalls.push(text);
    return { id: `mock-tweet-${publishedCalls.length}`, text };
  };
  xService.getStatus = async () => ({
    connected: true,
    user: { username: 'TestXHandle' }
  });
  return { publishedCalls };
}

test('formatTrendsForWhatsApp uses non-colliding T1-T8 labels, @MussawerSafi header, zero links, and context-specific footers', () => {
  const sample = [
    { topic: 'Topic A', category: 'SAFI_MEDIA_PROPAGANDA', context: 'Context A', isMussawerSafiTopic: true },
    { topic: 'Topic B', category: 'SAFI_EMPIRE_GEOPOLITICS', context: 'Context B', isMussawerSafiTopic: true }
  ];

  const mainView = formatTrendsForWhatsApp(sample, FOCUS_MODES.MUSSAWER_SAFI);
  assert.ok(mainView.includes('@MussawerSafi Beats'));
  assert.ok(mainView.includes('*T1. ['));
  assert.ok(mainView.includes('*T2. ['));
  assert.ok(!mainView.includes('\n*1. ['));
  assert.ok(mainView.includes('*4* for Bot Settings'));
  assert.equal(/https?:\/\/|www\./i.test(mainView), false);

  const reviewView = formatTrendsForWhatsApp(sample, FOCUS_MODES.MUSSAWER_SAFI, { fromReview: true });
  assert.ok(reviewView.includes('Reply *0* to return to your pending post review'));
  assert.ok(!reviewView.includes('*3* for a custom topic'));
});

test('Menu 2 Option 6 (Trends) isolates VIEWING_TRENDS_REVIEW so 3/1/4 NEVER publish or discard pending post', async () => {
  const snap = snapshotTestEnv();
  const { publishedCalls } = setupOfflineHarness();

  try {
    const gen = await whatsappWorkflow.handleOwnerReply('1', config.ownerPhoneNumber);
    assert.equal(gen.success, true);
    const pendingTopic = whatsappWorkflow.currentPendingPost.topic;

    // Enter Trends view from Menu 2
    const trendsRes = await whatsappWorkflow.handleOwnerReply('6', config.ownerPhoneNumber);
    assert.equal(trendsRes.action, 'TRENDS_LIST');
    assert.equal(whatsappWorkflow.menuState, 'VIEWING_TRENDS_REVIEW');
    assert.ok(whatsappWorkflow.currentPendingPost, 'Pending post must stay intact while viewing trends');

    // Sending 3, 1, 4 while viewing trends MUST NOT publish, convert, or discard!
    const try3 = await whatsappWorkflow.handleOwnerReply('3', config.ownerPhoneNumber);
    assert.equal(try3.action, 'VIEWING_TRENDS_REVIEW');
    assert.equal(publishedCalls.length, 0, 'Replying 3 in Trends view must NEVER publish pending post to X');
    assert.equal(whatsappWorkflow.currentPendingPost.topic, pendingTopic);

    const try4 = await whatsappWorkflow.handleOwnerReply('4', config.ownerPhoneNumber);
    assert.equal(try4.action, 'VIEWING_TRENDS_REVIEW');
    assert.ok(whatsappWorkflow.currentPendingPost, 'Replying 4 in Trends view must NEVER discard pending post');

    const try1 = await whatsappWorkflow.handleOwnerReply('1', config.ownerPhoneNumber);
    assert.equal(try1.action, 'VIEWING_TRENDS_REVIEW');
    assert.equal(whatsappWorkflow.currentPendingPost.activeView, 'ENGLISH');

    // Replying 0 returns cleanly to pending Post Review
    const backRes = await whatsappWorkflow.handleOwnerReply('0', config.ownerPhoneNumber);
    assert.equal(backRes.action, 'RETURNED_TO_POST_REVIEW');
    assert.equal(whatsappWorkflow.menuState, 'DEFAULT');
    assert.equal(whatsappWorkflow.currentPendingPost.topic, pendingTopic);

    // Re-open Trends view and pick T2 -> generates new post and replaces paused draft
    await whatsappWorkflow.handleOwnerReply('6', config.ownerPhoneNumber);
    assert.equal(whatsappWorkflow.menuState, 'VIEWING_TRENDS_REVIEW');
    const pickT2 = await whatsappWorkflow.handleOwnerReply('T2', config.ownerPhoneNumber);
    assert.equal(pickT2.success, true);
    assert.equal(whatsappWorkflow.menuState, 'DEFAULT');
    assert.equal(publishedCalls.length, 0);

    // Re-open Trends view and type "menu" -> exits Post Review to Main Menu
    await whatsappWorkflow.handleOwnerReply('6', config.ownerPhoneNumber);
    const exitMenu = await whatsappWorkflow.handleOwnerReply('menu', config.ownerPhoneNumber);
    assert.equal(exitMenu.action, 'MAIN_MENU');
    assert.equal(whatsappWorkflow.currentPendingPost, null);
    assert.equal(whatsappWorkflow.menuState, 'DEFAULT');
  } finally {
    restoreTestEnv(snap);
  }
});

test('Menu 2 prevents greedy substring bugs ("generate new post", "post english" from Roman/Plain Urdu)', async () => {
  const snap = snapshotTestEnv();
  const { publishedCalls } = setupOfflineHarness();

  try {
    await whatsappWorkflow.handleOwnerReply('1', config.ownerPhoneNumber);
    const firstTopic = whatsappWorkflow.currentPendingPost.topic;

    // 1. "generate new post" in English Post Review MUST regenerate (Option 5), NEVER approve/publish (Option 3)!
    const regen = await whatsappWorkflow.handleOwnerReply('generate new post', config.ownerPhoneNumber);
    assert.equal(regen.success, true);
    assert.equal(publishedCalls.length, 0, '"generate new post" must NOT publish to X');
    assert.ok(whatsappWorkflow.currentPendingPost, 'Fresh pending post must now be active');
    assert.notEqual(whatsappWorkflow.currentPendingPost.topic, firstTopic);

    // 2. Switch to ROMAN_URDU view and send "post english" -> MUST publish English, NOT Roman Urdu
    const toRoman = await whatsappWorkflow.handleOwnerReply('1', config.ownerPhoneNumber);
    assert.equal(toRoman.action, 'VIEW_ROMAN_URDU');
    const expectedEnglishText = whatsappWorkflow.currentPendingPost.english.text;
    const expectedRomanText = whatsappWorkflow.currentPendingPost.romanUrdu.text;
    assert.notEqual(expectedEnglishText, expectedRomanText);

    const postEngFromRoman = await whatsappWorkflow.handleOwnerReply('post english', config.ownerPhoneNumber);
    assert.equal(postEngFromRoman.action, 'APPROVED');
    assert.equal(postEngFromRoman.language, 'English');
    assert.equal(publishedCalls.length, 1);
    assert.ok(publishedCalls[0].includes(expectedEnglishText));

    // 3. Switch to PLAIN_URDU view and send "post english" -> MUST publish English, NOT Plain Urdu
    await whatsappWorkflow.handleOwnerReply('1', config.ownerPhoneNumber);
    const toUrdu = await whatsappWorkflow.handleOwnerReply('2', config.ownerPhoneNumber);
    assert.equal(toUrdu.action, 'VIEW_PLAIN_URDU');
    const engText2 = whatsappWorkflow.currentPendingPost.english.text;

    const postEngFromUrdu = await whatsappWorkflow.handleOwnerReply('post english', config.ownerPhoneNumber);
    assert.equal(postEngFromUrdu.action, 'APPROVED');
    assert.equal(postEngFromUrdu.language, 'English');
    assert.equal(publishedCalls.length, 2);
    assert.ok(publishedCalls[1].includes(engText2));
  } finally {
    restoreTestEnv(snap);
  }
});

test('Menu 1 & Submenus: Bot Settings, Custom Topic, T1-T8 pick, and Sleep isolation work without leaks', async () => {
  const snap = snapshotTestEnv();
  const { publishedCalls } = setupOfflineHarness();

  try {
    // 1. Open Bot Settings from Main Menu, then send "sleep" -> clears menuState cleanly
    await whatsappWorkflow.handleOwnerReply('4', config.ownerPhoneNumber);
    assert.equal(whatsappWorkflow.menuState, 'AWAITING_BOT_SETTINGS');
    const sleepRes = await whatsappWorkflow.handleOwnerReply('sleep', config.ownerPhoneNumber);
    assert.equal(sleepRes.action, 'SLEEPING');
    assert.equal(whatsappWorkflow.menuState, 'DEFAULT');

    // Waking up and sending "3" must trigger Main Menu Option 3 (Custom Topic) while staying in MUSSAWER_SAFI primary genre
    await whatsappWorkflow.handleOwnerReply('hi', config.ownerPhoneNumber);
    const opt3AfterSleep = await whatsappWorkflow.handleOwnerReply('3', config.ownerPhoneNumber);
    assert.equal(opt3AfterSleep.action, 'AWAITING_CUSTOM_TOPIC');
    assert.equal(botSettings.getFocusMode(), FOCUS_MODES.MUSSAWER_SAFI);

    // 2. Sending bare menu number "3" inside AWAITING_CUSTOM_TOPIC must warn instead of writing a post about "3"
    const numInCustom = await whatsappWorkflow.handleOwnerReply('3', config.ownerPhoneNumber);
    assert.equal(numInCustom.action, 'AWAITING_CUSTOM_TOPIC');
    assert.equal(whatsappWorkflow.currentPendingPost, null);
    await whatsappWorkflow.handleOwnerReply('0', config.ownerPhoneNumber);
    assert.equal(whatsappWorkflow.menuState, 'DEFAULT');

    // 3. Main Menu invalid number like "7" must stay on Main Menu with warning (not pretend to mark used)
    const invalidMain7 = await whatsappWorkflow.handleOwnerReply('7', config.ownerPhoneNumber);
    assert.equal(invalidMain7.action, 'MAIN_MENU');
    assert.ok(invalidMain7.message.includes('No post is currently open for review'));

    // 4. Open Trends from Main Menu and pick T1 directly
    const mainTrends = await whatsappWorkflow.handleOwnerReply('2', config.ownerPhoneNumber);
    assert.equal(mainTrends.action, 'TRENDS_LIST');
    assert.equal(whatsappWorkflow.menuState, 'VIEWING_TRENDS_MAIN');
    const pickT1 = await whatsappWorkflow.handleOwnerReply('T1', config.ownerPhoneNumber);
    assert.equal(pickT1.success, true);
    assert.equal(whatsappWorkflow.menuState, 'DEFAULT');
    assert.ok(whatsappWorkflow.currentPendingPost);

    // 5. While in Menu 2 (Post Review), typing "settings" opens Bot Settings and "0" returns cleanly to Post Review without losing the post
    const reviewTopic = whatsappWorkflow.currentPendingPost.topic;
    const openSettingsFromReview = await whatsappWorkflow.handleOwnerReply('settings', config.ownerPhoneNumber);
    assert.equal(openSettingsFromReview.action, 'AWAITING_BOT_SETTINGS');
    assert.equal(whatsappWorkflow.settingsReturnToReview, true);

    const backFromSettings = await whatsappWorkflow.handleOwnerReply('0', config.ownerPhoneNumber);
    assert.equal(backFromSettings.action, 'RETURNED_TO_POST_REVIEW');
    assert.equal(whatsappWorkflow.currentPendingPost.topic, reviewTopic);

    // 6. While in Menu 2, typing "menu" exits cleanly back to Menu 1 and discards pending state
    const exitToMain = await whatsappWorkflow.handleOwnerReply('menu', config.ownerPhoneNumber);
    assert.equal(exitToMain.action, 'MAIN_MENU');
    assert.equal(whatsappWorkflow.currentPendingPost, null);
    assert.equal(publishedCalls.length, 0);
  } finally {
    restoreTestEnv(snap);
  }
});
