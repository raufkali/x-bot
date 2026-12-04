/**
 * Keep-Alive Service for Free Cloud Hosting (Render, Railway, etc.)
 * Continuously pings the application public endpoint to prevent the container
 * from spinning down (sleeping).
 *
 * When the bot is awaiting owner response on WhatsApp, it pings aggressively
 * every 4 minutes (capped at 60 minutes) to guarantee the container stays
 * warm while waiting for the user.
 */

export class KeepAliveService {
  constructor(targetUrl = process.env.RENDER_EXTERNAL_URL || process.env.KEEP_ALIVE_URL || '') {
    this.targetUrl = targetUrl;
    this.intervalTimer = null;
    this.waitRevertTimer = null;
    this.isWaitingForResponse = false;
    this.waitingStartedAt = null;
    this.standardIntervalMs = 10 * 60 * 1000; // 10 minutes when idle
    this.activeWaitIntervalMs = 4 * 60 * 1000; // 4 minutes when awaiting owner response
    this.maxWaitDurationMs = 60 * 60 * 1000; // Auto-revert active mode after 60 minutes
    this.pingTimeoutMs = 10 * 1000;
  }

  getPingUrl() {
    if (!this.targetUrl) return '';
    return `${this.targetUrl.replace(/\/$/, '')}/health`;
  }

  clearWaitRevertTimer() {
    if (this.waitRevertTimer) {
      clearTimeout(this.waitRevertTimer);
      this.waitRevertTimer = null;
    }
  }

  setWaitingForResponse(waiting = true) {
    const nextState = Boolean(waiting);
    if (this.isWaitingForResponse === nextState) {
      if (nextState) {
        this.scheduleWaitAutoRevert();
      }
      return;
    }
    this.isWaitingForResponse = nextState;

    if (this.isWaitingForResponse) {
      this.waitingStartedAt = Date.now();
      console.log('⚡ [KeepAlive] Bot is AWAITING OWNER RESPONSE. Switching to 4-minute active keep-alive mode.');
      this.scheduleWaitAutoRevert();
    } else {
      this.waitingStartedAt = null;
      this.clearWaitRevertTimer();
      console.log('💤 [KeepAlive] User responded or session ended. Reverting to standard 10-minute keep-alive mode.');
    }

    // Restart timer with the updated interval
    if (this.intervalTimer) {
      this.stopIntervalOnly();
      this.start();
    }
  }

  scheduleWaitAutoRevert() {
    this.clearWaitRevertTimer();
    this.waitRevertTimer = setTimeout(() => {
      if (this.isWaitingForResponse) {
        console.log('⏱️ [KeepAlive] 60-minute owner-response wait window expired. Auto-reverting to idle interval.');
        this.setWaitingForResponse(false);
      }
    }, this.maxWaitDurationMs);
    if (typeof this.waitRevertTimer.unref === 'function') {
      this.waitRevertTimer.unref();
    }
  }

  async sendHealthPing(isImmediate = false) {
    const pingUrl = this.getPingUrl();
    if (!pingUrl) return null;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.pingTimeoutMs);
    if (typeof timeoutId.unref === 'function') timeoutId.unref();

    try {
      const res = await fetch(pingUrl, {
        method: 'GET',
        signal: controller.signal,
        headers: {
          'User-Agent': 'X_BOT-KeepAlive/1.0'
        }
      });
      if (res.ok) {
        if (isImmediate) {
          console.log(`[KeepAlive Ping] Immediate wake ping sent to ${pingUrl} (HTTP ${res.status}).`);
        } else {
          const modeStr = this.isWaitingForResponse ? '(Awaiting User Response)' : '(Idle)';
          console.log(`[KeepAlive Ping] ${pingUrl} (HTTP ${res.status}) ${modeStr}. Server kept awake.`);
        }
      }
      return res.status;
    } catch (err) {
      if (!isImmediate) {
        const msg = err?.name === 'AbortError' ? `Timeout after ${this.pingTimeoutMs}ms` : err.message;
        console.warn(`[KeepAlive Warning] Ping to ${this.targetUrl} failed:`, msg);
      }
      return null;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async triggerImmediatePing() {
    return this.sendHealthPing(true);
  }

  stopIntervalOnly() {
    if (this.intervalTimer) {
      clearInterval(this.intervalTimer);
      this.intervalTimer = null;
    }
  }

  start() {
    if (this.intervalTimer) return;
    if (!this.targetUrl) return;

    const intervalMs = this.isWaitingForResponse ? this.activeWaitIntervalMs : this.standardIntervalMs;
    const intervalMinutes = Math.round(intervalMs / 60000);

    console.log(`[KeepAlive] Service active. Auto-pinging ${this.getPingUrl()} every ${intervalMinutes} minutes.`);

    this.intervalTimer = setInterval(() => {
      void this.sendHealthPing(false);
    }, intervalMs);

    if (typeof this.intervalTimer.unref === 'function') {
      this.intervalTimer.unref();
    }
  }

  stop() {
    this.stopIntervalOnly();
    this.clearWaitRevertTimer();
  }

  getStatus() {
    return {
      configured: Boolean(this.targetUrl),
      pingUrl: this.getPingUrl() || null,
      active: Boolean(this.intervalTimer),
      isWaitingForResponse: this.isWaitingForResponse,
      intervalMinutes: Math.round((this.isWaitingForResponse ? this.activeWaitIntervalMs : this.standardIntervalMs) / 60000),
      waitingStartedAt: this.waitingStartedAt ? new Date(this.waitingStartedAt).toISOString() : null
    };
  }
}

export const keepAliveService = new KeepAliveService();
