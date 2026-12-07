/**
 * Persistent Bot Settings Store (data/bot_settings.json)
 *
 * Primary & sole active genre of X_BOT:
 *   - 'MUSSAWER_SAFI': @MussawerSafi IR Analyst & Narrative Critique style
 *     (bold thesis-contrast openers, rapid Q&A/colon punches, parallel triplets,
 *     image vs ground reality dissection, symmetric antithesis closers —
 *     strictly zero links, zero reference URLs, zero hashtags, zero emojis).
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../../data');
const SETTINGS_FILE = path.join(DATA_DIR, 'bot_settings.json');
const TRENDS_CACHE_FILE = path.join(DATA_DIR, 'trends_cache.json');

export const FOCUS_MODES = Object.freeze({
  MUSSAWER_SAFI: 'MUSSAWER_SAFI'
});

export const MODE_METADATA = Object.freeze({
  MUSSAWER_SAFI: {
    id: 'MUSSAWER_SAFI',
    shortLabel: '@MussawerSafi Style',
    title: 'IR Analyst & Narrative Critique (@MussawerSafi Primary Genre)',
    description: 'Direct thesis-contrast essays modeled on @MussawerSafi: media/state narratives, Global South vs West hypocrisy, cricket diplomacy, capitalism & rights, security & democracy (stacked micro-paragraphs, parallel triplets & antithesis closers, zero links/references/hashtags/emojis).',
    regionBias: 'South Asia, IR Narratives, Media & Global South Security',
    persona: 'Abdul Mussawer Safi (@MussawerSafi) — sharp thesis-contrast IR & narrative critic exposing PR slogans vs ground reality'
  }
});

/**
 * Normalizes user/API inputs into the canonical MUSSAWER_SAFI mode, or null if invalid.
 * @param {string} rawMode
 * @returns {'MUSSAWER_SAFI' | null}
 */
export function normalizeFocusMode(rawMode = '') {
  const clean = String(rawMode || '')
    .trim()
    .toLowerCase()
    .replace(/[\u2013\u2014]+/g, '-')
    .replace(/[\s-]+/g, '_');

  if (!clean) return null;

  if (
    clean === '1' ||
    clean === 'safi' ||
    clean === 'mussawer' ||
    clean === 'mussawer_safi' ||
    clean === 'mussawersafi' ||
    clean === 'mussawesafi' ||
    clean === 'musawesafi' ||
    clean === '@mussawersafi' ||
    clean === 'safi_mode' ||
    clean === 'safi_style' ||
    clean === 'mussawer_mode' ||
    clean === 'narrative' ||
    clean === 'ir_analyst' ||
    clean === 'style' ||
    clean === 'style_mode' ||
    clean === 'primary' ||
    clean === 'default'
  ) {
    return FOCUS_MODES.MUSSAWER_SAFI;
  }

  return null;
}

class BotSettingsStore {
  constructor() {
    this.focusMode = FOCUS_MODES.MUSSAWER_SAFI;
    this.updatedAt = null;
    this.updatedBy = 'default';
    this.load();
  }

  ensureDataDir() {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
  }

  invalidateTrendsCache() {
    try {
      if (fs.existsSync(TRENDS_CACHE_FILE)) {
        fs.unlinkSync(TRENDS_CACHE_FILE);
      }
    } catch (err) {
      console.warn('[BotSettings] Failed clearing trends cache:', err.message);
    }
  }

  load() {
    try {
      if (!fs.existsSync(SETTINGS_FILE)) {
        this.focusMode = FOCUS_MODES.MUSSAWER_SAFI;
        return;
      }
      const raw = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
      const normalized = normalizeFocusMode(raw?.focusMode);
      if (normalized) {
        this.focusMode = normalized;
        this.updatedAt = raw.updatedAt || null;
        this.updatedBy = raw.updatedBy || 'persisted';
      } else {
        // Automatically migrate any legacy removed mode to MUSSAWER_SAFI primary genre
        this.focusMode = FOCUS_MODES.MUSSAWER_SAFI;
        this.updatedAt = new Date().toISOString();
        this.updatedBy = 'migrated_primary_genre';
        this.save();
        this.invalidateTrendsCache();
      }
    } catch (err) {
      console.warn('[BotSettings] Could not read settings file, using default MUSSAWER_SAFI mode:', err.message);
      this.focusMode = FOCUS_MODES.MUSSAWER_SAFI;
    }
  }

  save() {
    try {
      this.ensureDataDir();
      fs.writeFileSync(
        SETTINGS_FILE,
        JSON.stringify(
          {
            focusMode: this.focusMode,
            updatedAt: this.updatedAt,
            updatedBy: this.updatedBy
          },
          null,
          2
        ),
        'utf8'
      );
    } catch (err) {
      console.warn('[BotSettings] Failed persisting settings:', err.message);
    }
  }

  normalizeFocusMode(rawMode) {
    return normalizeFocusMode(rawMode);
  }

  getFocusMode() {
    return FOCUS_MODES.MUSSAWER_SAFI;
  }

  isUsChinaWarMode() {
    return false;
  }

  isGlobalWarsMode() {
    return false;
  }

  isIndianPoliticsMode() {
    return false;
  }

  isMussawerSafiMode() {
    return true;
  }

  isIndiaMode() {
    return false;
  }

  getModeMetadata() {
    return MODE_METADATA.MUSSAWER_SAFI;
  }

  listModes() {
    return [MODE_METADATA.MUSSAWER_SAFI];
  }

  getSettings() {
    return {
      focusMode: FOCUS_MODES.MUSSAWER_SAFI,
      updatedAt: this.updatedAt,
      updatedBy: this.updatedBy,
      meta: this.getModeMetadata(),
      availableModes: this.listModes()
    };
  }

  setFocusMode(rawMode, updatedBy = 'owner') {
    const targetMode = normalizeFocusMode(rawMode);
    if (!targetMode) {
      throw new Error(`Invalid bot focus mode "${rawMode}". Only MUSSAWER_SAFI (@MussawerSafi primary genre) is supported.`);
    }

    const previousMode = this.focusMode;
    const changed = previousMode !== targetMode;
    this.focusMode = targetMode;
    this.updatedAt = new Date().toISOString();
    this.updatedBy = updatedBy;
    this.save();

    if (changed) {
      this.invalidateTrendsCache();
    }

    return {
      focusMode: this.focusMode,
      previousMode,
      changed,
      meta: this.getModeMetadata()
    };
  }

  reset() {
    this.focusMode = FOCUS_MODES.MUSSAWER_SAFI;
    this.updatedAt = null;
    this.updatedBy = 'default';
    this.invalidateTrendsCache();
    try {
      if (fs.existsSync(SETTINGS_FILE)) {
        fs.unlinkSync(SETTINGS_FILE);
      }
    } catch {
      // ignore cleanup failures
    }
  }
}

export const botSettings = new BotSettingsStore();
