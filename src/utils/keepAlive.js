/**
 * Keep-Alive Service for Free Cloud Hosting (Render, Railway, etc.)
 * Pings the application public endpoint to help prevent idle sleep and
 * automatically reverts active-wait 4-minute polling back to idle cadence
 * if the owner does not reply within the configured wait window.
 */

export class KeepAliveService {
  constructor(
    targetUrl = process.env.RENDER_EXTERNAL_URL || process.env.KEEP_ALIVE_URL || '',
    options = {}
  ) {
    this.targetUrl = String(targetUrl || '').trim().replace(/\/+$/, '');
    this.intervalTimer = null;
    this.waitRevertTimer = null;
    this.isWaitingForResponse = false;
    this.standardIntervalMs = Number(options.standardIntervalMs || 10 * 60 * 1000); // 10 minutes when idle
    this.activeWaitIntervalMs = Number(options.activeWaitIntervalMs || 4 * 60 * 1000); // 4 minutes when awaiting owner response
    this.maxWaitDurationMs = Number(options.maxWaitDurationMs || 60 * 60 * 1000); // Auto-revert to idle after 60 minutes
    this.pingTimeoutMs = Number(options.pingTimeoutMs || 10000);
  }

  clearWaitRevertTimer() {
    if (this.waitRevertTimer) {
      clearTimeout(this.waitRevertTimer);
      this.waitRevertTimer = null;
    }
  }

  setWaitingForResponse(waiting = true) {
    const nextWaiting = Boolean(waiting);
    if (nextWaiting) {
      // Refresh the auto-revert window whenever a new post enters pending review
      this.clearWaitRevertTimer();
      if (this.maxWaitDurationMs > 0) {
        this.waitRevertTimer = setTimeout(() => {
          this.waitRevertTimer = null;
          if (this.isWaitingForResponse) {
            console.log('💤 [KeepAlive] No owner response within wait window. Auto-reverting to standard 10-minute keep-alive mode.');
            this.setWaitingForResponse(false);
          }
        }, this.maxWaitDurationMs);
        this.waitRevertTimer.unref?.();
      }
    } else {
      this.clearWaitRevertTimer();
    }

    if (this.isWaitingForResponse === nextWaiting) return;
    this.isWaitingForResponse = nextWaiting;

    if (this.isWaitingForResponse) {
      console.log('⚡ [KeepAlive] Bot is AWAITING OWNER RESPONSE. Switching to 4-minute active keep-alive mode.');
    } else {
      console.log('💤 [KeepAlive] User responded or session ended. Reverting to standard 10-minute keep-alive mode.');
    }

    // Restart timer with the updated interval
    if (this.intervalTimer) {
      this.stopIntervalOnly();
      this.start();
    }
  }

  async performHealthPing(label = 'Scheduled') {
    if (!this.targetUrl) return null;
    const pingUrl = `${this.targetUrl}/health`;
    const controller = new AbortController();
    const timeoutHandle = setTimeout(() => controller.abort(), this.pingTimeoutMs);
    timeoutHandle.unref?.();

    try {
      const res = await fetch(pingUrl, {
        method: 'GET',
        headers: { 'User-Agent': 'X_BOT-KeepAlive/1.0' },
        signal: controller.signal
      });
      if (res.ok) {
        const modeStr = this.isWaitingForResponse ? '(Awaiting User Response)' : '(Idle)';
        console.log(`[KeepAlive Ping] ${label} ${pingUrl} (HTTP ${res.status}) ${modeStr}.`);
      } else {
        console.warn(`[KeepAlive Warning] ${label} ${pingUrl} returned HTTP ${res.status}.`);
      }
      return res;
    } catch (err) {
      if (label !== 'Immediate') {
        console.warn(`[KeepAlive Warning] Ping to ${pingUrl} failed:`, err.message);
      }
      return null;
    } finally {
      clearTimeout(timeoutHandle);
    }
  }

  async triggerImmediatePing() {
    return this.performHealthPing('Immediate');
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
    const intervalMinutes = Math.max(1, Math.round(intervalMs / 60000));

    console.log(`[KeepAlive] Service active. Auto-pinging ${this.targetUrl}/health every ${intervalMinutes} minute(s).`);

    this.intervalTimer = setInterval(() => {
      this.performHealthPing('Scheduled');
    }, intervalMs);
    this.intervalTimer.unref?.();
  }

  stop() {
    this.stopIntervalOnly();
    this.clearWaitRevertTimer();
  }
}

export const keepAliveService = new KeepAliveService();
