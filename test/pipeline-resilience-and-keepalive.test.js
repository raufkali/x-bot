import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { config } from '../src/config.js';
import { botSettings, FOCUS_MODES } from '../src/db/botSettings.js';
import { historyStore } from '../src/db/historyStore.js';
import { extractJsonFromAiPayload, getTrendingTopics } from '../src/generator/trendFetcher.js';
import { generateEnglishPost } from '../src/generator/aiService.js';
import { ensureMongoHistorySynced } from '../src/db/postModel.js';
import { KeepAliveService } from '../src/utils/keepAlive.js';
import app from '../src/whatsapp/server.js';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const TRENDS_CACHE_PATH = path.join(DATA_DIR, 'trends_cache.json');
const SETTINGS_PATH = path.join(DATA_DIR, 'bot_settings.json');

function snapshotEnv() {
  return {
    focusMode: botSettings.getFocusMode(),
    settingsRaw: fs.existsSync(SETTINGS_PATH) ? fs.readFileSync(SETTINGS_PATH, 'utf8') : null,
    trendsRaw: fs.existsSync(TRENDS_CACHE_PATH) ? fs.readFileSync(TRENDS_CACHE_PATH, 'utf8') : null,
    posts: [...historyStore.posts],
    seedTopics: Array.from(historyStore.seedTopics),
    fetch: globalThis.fetch,
    httpsRequest: https.request,
    cfToken: process.env.CLOUDFLARE_API_TOKEN,
    cfAccount: process.env.CLOUDFLARE_ACCOUNT_ID,
    cfgCfToken: config.cloudflareApiToken,
    cfgCfAccount: config.cloudflareAccountId,
    gemini: process.env.GEMINI_API_KEY,
    grok: process.env.GROK_API_KEY,
    xai: process.env.XAI_API_KEY,
    groq: process.env.GROQ_API_KEY
  };
}

function restoreEnv(snap) {
  globalThis.fetch = snap.fetch;
  https.request = snap.httpsRequest;
  if (snap.cfToken !== undefined) process.env.CLOUDFLARE_API_TOKEN = snap.cfToken; else delete process.env.CLOUDFLARE_API_TOKEN;
  if (snap.cfAccount !== undefined) process.env.CLOUDFLARE_ACCOUNT_ID = snap.cfAccount; else delete process.env.CLOUDFLARE_ACCOUNT_ID;
  config.cloudflareApiToken = snap.cfgCfToken;
  config.cloudflareAccountId = snap.cfgCfAccount;
  if (snap.gemini !== undefined) process.env.GEMINI_API_KEY = snap.gemini; else delete process.env.GEMINI_API_KEY;
  if (snap.grok !== undefined) process.env.GROK_API_KEY = snap.grok; else delete process.env.GROK_API_KEY;
  if (snap.xai !== undefined) process.env.XAI_API_KEY = snap.xai; else delete process.env.XAI_API_KEY;
  if (snap.groq !== undefined) process.env.GROQ_API_KEY = snap.groq; else delete process.env.GROQ_API_KEY;

  botSettings.focusMode = snap.focusMode;
  if (snap.settingsRaw !== null) {
    fs.writeFileSync(SETTINGS_PATH, snap.settingsRaw, 'utf8');
  } else if (fs.existsSync(SETTINGS_PATH)) {
    fs.unlinkSync(SETTINGS_PATH);
  }
  if (snap.trendsRaw !== null) {
    fs.writeFileSync(TRENDS_CACHE_PATH, snap.trendsRaw, 'utf8');
  } else if (fs.existsSync(TRENDS_CACHE_PATH)) {
    fs.unlinkSync(TRENDS_CACHE_PATH);
  }

  historyStore.posts = snap.posts;
  historyStore.seedTopics = new Set(snap.seedTopics);
  historyStore.rebuildIndexes();
  historyStore.save();
}

test('extractJsonFromAiPayload handles pre-parsed Cloudflare objects, fenced JSON, and multiline strings without text.match crash', () => {
  const objPayload = {
    trends: [
      { topic: 'Indian college graduates face frozen entry IT pay', category: 'INDIA_JOBS_YOUTH' },
      { topic: 'City water tankers fill taps as rural paddy wells drop', category: 'INDIA_CITIES_AIR_WATER' }
    ]
  };
  const parsedObj = extractJsonFromAiPayload(objPayload, 'Cloudflare');
  assert.deepEqual(parsedObj, objPayload);

  const fenced = '```json\n{\n  "trends": [\n    { "topic": "Sample India trend",\n      "context": "line 1\nline 2" }\n  ]\n}\n```';
  const parsedFenced = extractJsonFromAiPayload(fenced, 'Gemini');
  assert.equal(parsedFenced.trends[0].topic, 'Sample India trend');
  assert.match(parsedFenced.trends[0].context, /line 1\nline 2/);

  assert.throws(() => extractJsonFromAiPayload('', 'Gemini'), /Empty Gemini response/);
  assert.throws(() => extractJsonFromAiPayload('plain non-json text', 'Gemini'), /No JSON in Gemini response/);
});

test('getTrendingTopics parses Cloudflare object result.response and surfaces clear Gemini HTTP 400 error instead of No JSON', async () => {
  const snap = snapshotEnv();
  try {
    botSettings.setFocusMode(FOCUS_MODES.INDIA, 'test');
    historyStore.reset();
    if (fs.existsSync(TRENDS_CACHE_PATH)) fs.unlinkSync(TRENDS_CACHE_PATH);

    config.cloudflareApiToken = 'cf-tok';
    config.cloudflareAccountId = 'cf-acc';
    process.env.CLOUDFLARE_API_TOKEN = 'cf-tok';
    process.env.CLOUDFLARE_ACCOUNT_ID = 'cf-acc';
    process.env.GEMINI_API_KEY = 'gem-key';

    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      text: async () => '<rss><channel></channel></rss>',
      json: async () => ({})
    });

    // Mock https.request returning an ALREADY-PARSED JS object in result.response from Cloudflare
    https.request = (_urlOrOpts, _optsOrCb, maybeCb) => {
      const cb = typeof _optsOrCb === 'function' ? _optsOrCb : maybeCb;
      const req = new EventEmitter();
      req.write = () => {};
      req.setTimeout = () => {};
      req.destroy = () => {};
      req.end = () => {
        const res = new EventEmitter();
        res.statusCode = 200;
        cb(res);
        res.emit('data', JSON.stringify({
          success: true,
          result: {
            response: {
              trends: [
                { topic: 'Indian engineers join clerk lines while tech towers expand', category: 'INDIA_JOBS_YOUTH', context: 'Jobs mismatch hurts graduates' },
                { topic: 'Indian families sell gold bangles as hospital bills surge', category: 'INDIA_HEALTH_FOOD', context: 'Private clinic bills squeeze pay' }
              ]
            }
          }
        }));
        res.emit('end');
      };
      return req;
    };

    const trends = await getTrendingTopics(true, { focusMode: FOCUS_MODES.INDIA });
    assert.ok(trends.some(t => t.source === 'ai_cloudflare_india_daily'), 'Should ingest AI trends when Cloudflare returns pre-parsed object');

    // Now simulate Cloudflare failing and Gemini returning HTTP 400 region block:
    // verify NO unhandled TypeError AND Gemini fast-fails cleanly without misreporting "No JSON in Gemini response"
    const geminiWarnings = [];
    const origWarn = console.warn;
    console.warn = (...args) => {
      geminiWarnings.push(args.join(' '));
      origWarn.apply(console, args);
    };

    https.request = (urlOrOpts, _optsOrCb, maybeCb) => {
      const cb = typeof _optsOrCb === 'function' ? _optsOrCb : maybeCb;
      const host = typeof urlOrOpts === 'string' ? urlOrOpts : (urlOrOpts?.hostname || '');
      const req = new EventEmitter();
      req.write = () => {};
      req.setTimeout = () => {};
      req.destroy = () => {};
      req.end = () => {
        const res = new EventEmitter();
        if (String(host).includes('cloudflare')) {
          res.statusCode = 500;
          cb(res);
          res.emit('data', '{"success":false,"errors":[{"message":"Internal error"}]}');
          res.emit('end');
        } else {
          res.statusCode = 400;
          cb(res);
          res.emit('data', JSON.stringify({
            error: {
              code: 400,
              message: 'User location is not supported for the API use.',
              status: 'FAILED_PRECONDITION'
            }
          }));
          res.emit('end');
        }
      };
      return req;
    };

    try {
      await getTrendingTopics(true, { focusMode: FOCUS_MODES.INDIA });
      assert.ok(
        geminiWarnings.some(w => w.includes('Gemini HTTP 400: User location is not supported')),
        `Expected crisp HTTP 400 location message, got: ${geminiWarnings.join(' | ')}`
      );
      assert.equal(geminiWarnings.some(w => w.includes('No JSON in Gemini response')), false);
    } finally {
      console.warn = origWarn;
    }
  } finally {
    restoreEnv(snap);
  }
});

test('Cloudflare Pass 2 partial expansion (179 -> 344 chars) is preserved into Pass 3 (344 -> 445 chars) and Gemini HTTP 400 fails fast without extra model retries', async () => {
  const snap = snapshotEnv();
  try {
    botSettings.setFocusMode(FOCUS_MODES.INDIA, 'test');
    historyStore.reset();
    if (fs.existsSync(TRENDS_CACHE_PATH)) fs.unlinkSync(TRENDS_CACHE_PATH);

    config.cloudflareApiToken = 'cf-tok';
    config.cloudflareAccountId = 'cf-acc';
    process.env.CLOUDFLARE_API_TOKEN = 'cf-tok';
    process.env.CLOUDFLARE_ACCOUNT_ID = 'cf-acc';
    process.env.GEMINI_API_KEY = 'gem-key';
    delete process.env.GROK_API_KEY;
    delete process.env.XAI_API_KEY;
    delete process.env.GROQ_API_KEY;

    let cfCallCount = 0;
    const cfPrompts = [];
    globalThis.fetch = async (url, opts = {}) => {
      if (String(url).includes('api.cloudflare.com')) {
        cfCallCount++;
        const body = JSON.parse(opts.body || '{}');
        cfPrompts.push(body.messages?.[1]?.content || '');
        if (cfCallCount === 1) {
          // Pass 1: too short (179 chars, matching the production Render log bug)
          return {
            ok: true,
            json: async () => ({
              success: true,
              result: {
                response: {
                  topic: 'Indian IT freshers face stalled entry pay',
                  text: 'Entry IT pay in India stopped growing for over a decade.\n\nRent and grocery costs doubled across tech cities while starter offers stay flat.\n\nWho pays for the gap?'
                }
              }
            })
          };
        }
        if (cfCallCount === 2) {
          // Pass 2: improved to ~344 chars, STILL < 400 — must NOT be discarded!
          return {
            ok: true,
            json: async () => ({
              success: true,
              result: {
                response: {
                  topic: 'Indian IT freshers face stalled entry pay',
                  text: 'India sells billion-dollar tech growth while entry IT pay stayed stuck for fifteen straight years.\n\nFresh graduates move to crowded cities with costly rent, big upfront deposits, and slow hiring queues while 71.6% lack strong job safety nets.\n\nWhy do tech hubs sell shiny dreams while starter workers struggle daily?'
                }
              }
            })
          };
        }
        // Pass 3: sees the 344-char draft and expands cleanly past 400 chars
        return {
          ok: true,
          json: async () => ({
            success: true,
            result: {
              response: {
                topic: 'Indian IT freshers face stalled entry pay',
                text: 'India sells billion-dollar tech dreams abroad while starter IT pay stayed stuck for over fifteen straight years.\n\nWorld Bank data shows 71.6% of workers lack solid contracts or sick leave, yet fresh graduates still borrow family cash to afford steep metro deposits, crowded buses, and rising food bills on thin monthly wages.\n\nHow long can tech giants boast record profit while young builders fall behind daily?'
              }
            }
          })
        };
      }
      return { ok: true, status: 200, text: async () => '<rss><channel></channel></rss>', json: async () => ({}) };
    };

    // Mock https.request so TrendFetcher doesn't hit network
    https.request = (_u, _o, m) => {
      const cb = typeof _o === 'function' ? _o : m;
      const req = new EventEmitter();
      req.write = () => {};
      req.setTimeout = () => {};
      req.destroy = () => {};
      req.end = () => {
        const res = new EventEmitter();
        res.statusCode = 400;
        cb(res);
        res.emit('data', JSON.stringify({ error: { message: 'User location is not supported for the API use.' } }));
        res.emit('end');
      };
      return req;
    };

    const post = await generateEnglishPost();
    assert.equal(cfCallCount, 3, 'Expected Pass 1 (179 chars) -> Pass 2 (344 chars preserved) -> Pass 3 (400+ chars)');
    assert.ok(cfPrompts[2].includes('India sells billion-dollar tech growth'), 'Pass 3 prompt must build on Pass 2 improved 344-char draft, not revert to 179-char draft');
    assert.ok(post.english.charCount >= 400 && post.english.charCount <= 600);
    assert.match(post.provider, /Cloudflare Workers AI/);

    // Now test Gemini HTTP 400 fast-fail when Cloudflare is disabled (1 Gemini call, no 4-model stall)
    historyStore.reset();
    config.cloudflareApiToken = '';
    config.cloudflareAccountId = '';
    delete process.env.CLOUDFLARE_API_TOKEN;
    delete process.env.CLOUDFLARE_ACCOUNT_ID;

    let geminiHttpsCalls = 0;
    https.request = (_u, _o, m) => {
      geminiHttpsCalls++;
      const cb = typeof _o === 'function' ? _o : m;
      const req = new EventEmitter();
      req.write = () => {};
      req.setTimeout = () => {};
      req.destroy = () => {};
      req.end = () => {
        const res = new EventEmitter();
        res.statusCode = 400;
        cb(res);
        res.emit('data', JSON.stringify({ error: { code: 400, message: 'User location is not supported for the API use.' } }));
        res.emit('end');
      };
      return req;
    };

    const fallbackPost = await generateEnglishPost();
    assert.equal(geminiHttpsCalls, 1, 'Gemini HTTP 400 location block should abort model loop immediately on first 400');
    assert.equal(fallbackPost.provider, 'Engagement Fallback Bank');
    assert.ok(fallbackPost.english.charCount >= 400);
  } finally {
    restoreEnv(snap);
  }
});

test('ensureMongoHistorySynced returns cleanly offline and Render server /robots.txt, /favicon.ico, /health + KeepAliveService 60m auto-revert work', async () => {
  assert.equal(await ensureMongoHistorySynced(), 0);

  // Test KeepAliveService 60-min auto-revert, ping URL, status & immediate ping
  const ka = new KeepAliveService('https://example.onrender.com/');
  ka.maxWaitDurationMs = 25;
  ka.setWaitingForResponse(true);
  assert.equal(ka.isWaitingForResponse, true);
  assert.equal(ka.getPingUrl(), 'https://example.onrender.com/health');
  assert.equal(ka.getStatus().intervalMinutes, 4);

  await new Promise(r => setTimeout(r, 50));
  assert.equal(ka.isWaitingForResponse, false, 'KeepAlive should auto-revert to idle 10m interval after maxWaitDurationMs');
  assert.equal(ka.getStatus().intervalMinutes, 10);
  ka.stop();

  // Test Express server /robots.txt, /favicon.ico, /health endpoints
  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  try {
    const robotsRes = await fetch(`http://127.0.0.1:${port}/robots.txt`);
    assert.equal(robotsRes.status, 200);
    const robotsTxt = await robotsRes.text();
    assert.match(robotsTxt, /Disallow: \/webhook/);

    const favRes = await fetch(`http://127.0.0.1:${port}/favicon.ico`);
    assert.equal(favRes.status, 204);

    const healthRes = await fetch(`http://127.0.0.1:${port}/health`, {
      headers: { 'User-Agent': 'X_BOT-KeepAlive/1.0' }
    });
    assert.equal(healthRes.status, 200);
    const healthJson = await healthRes.json();
    assert.equal(healthJson.status, 'healthy');
    assert.equal(typeof healthJson.uptimeSeconds, 'number');
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
