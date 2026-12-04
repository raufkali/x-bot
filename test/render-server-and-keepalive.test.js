import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startServer } from '../src/whatsapp/server.js';
import { KeepAliveService, keepAliveService } from '../src/utils/keepAlive.js';
import { postScheduler } from '../src/utils/scheduler.js';

test('Express server serves /robots.txt (200), /favicon.ico (204), and /health cleanly without 404 crawler warnings', async () => {
  const server = startServer(0);
  await new Promise(resolve => {
    if (server.listening) return resolve();
    server.once('listening', resolve);
  });

  try {
    const addr = server.address();
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    const robotsRes = await fetch(`${baseUrl}/robots.txt`);
    assert.equal(robotsRes.status, 200);
    assert.match(robotsRes.headers.get('content-type') || '', /text\/plain/i);
    const robotsBody = await robotsRes.text();
    assert.match(robotsBody, /User-agent:\s*\*/i);
    assert.match(robotsBody, /Disallow:\s*\//i);

    const favRes = await fetch(`${baseUrl}/favicon.ico`);
    assert.equal(favRes.status, 204);

    const healthRes = await fetch(`${baseUrl}/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = await healthRes.json();
    assert.equal(healthJson.status, 'healthy');
    assert.equal(typeof healthJson.uptimeSeconds, 'number');
    assert.equal(typeof healthJson.awaitingUserResponse, 'boolean');
    assert.ok(healthJson.timestamp);
  } finally {
    await new Promise(resolve => server.close(resolve));
    postScheduler.stop();
    keepAliveService.stop();
  }
});

test('KeepAliveService switches intervals, auto-reverts Awaiting User Response after timeout, and sends User-Agent health pings safely', async () => {
  const origFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, opts) => {
    calls.push({ url: String(url), headers: opts?.headers || {} });
    return new Response(JSON.stringify({ status: 'healthy' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  };

  const service = new KeepAliveService('https://x-bot-7p2s.onrender.com/', {
    standardIntervalMs: 5000,
    activeWaitIntervalMs: 1000,
    maxWaitDurationMs: 60,
    pingTimeoutMs: 500
  });

  try {
    assert.equal(service.targetUrl, 'https://x-bot-7p2s.onrender.com');
    service.start();
    assert.ok(service.intervalTimer);

    await service.triggerImmediatePing();
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://x-bot-7p2s.onrender.com/health');
    assert.equal(calls[0].headers['User-Agent'], 'X_BOT-KeepAlive/1.0');

    service.setWaitingForResponse(true);
    assert.equal(service.isWaitingForResponse, true);

    // Wait past maxWaitDurationMs (60ms) so it auto-reverts cleanly to idle mode
    await new Promise(resolve => setTimeout(resolve, 110));
    assert.equal(service.isWaitingForResponse, false);
    assert.equal(service.waitRevertTimer, null);
  } finally {
    service.stop();
    globalThis.fetch = origFetch;
  }
});

test('External GitHub Actions keep-alive workflow targets /health every 10 minutes', () => {
  const wfPath = path.resolve(process.cwd(), '.github/workflows/keep-alive.yml');
  assert.equal(fs.existsSync(wfPath), true);
  const content = fs.readFileSync(wfPath, 'utf8');
  assert.match(content, /cron:\s*'\*\/10 \* \* \* \*'/);
  assert.match(content, /https:\/\/x-bot-7p2s\.onrender\.com\/health/);
});
