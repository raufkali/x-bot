/**
 * Persistent Bot Settings Store (data/bot_settings.json)
 *
 * Manages the active editorial focus mode of X_BOT:
 *   - 'INDIA' (default): India structural paradoxes, downsides & everyday effects
 *   - 'US_CHINA_WAR': US–China War & military/economic rivalry paradoxes (same rules)
 *
 * Switching focus mode automatically clears data/trends_cache.json so daily
 * trend fetching and generation immediately pivot without stale cross-mode leaks.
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
  INDIA: 'INDIA',
  US_CHINA_WAR: 'US_CHINA_WAR',
  GLOBAL_WARS: 'GLOBAL_WARS',
  INDIAN_POLITICS: 'INDIAN_POLITICS',
  MUSSAWER_SAFI: 'MUSSAWER_SAFI'
});

export const MODE_METADATA = Object.freeze({
  INDIA: {
    id: 'INDIA',
    shortLabel: 'India Trends',
    title: 'Independent India Digital Publication',
    description: 'Research-driven, independent editorial coverage of Indian politics, law, economy, society, tech, infrastructure, healthcare, environment, foreign policy, history, and achievements.',
    regionBias: 'India (12 Diverse Categories & 7 Editorial Formats)',
    persona: 'Independent, evidence-based India digital publication (non-partisan, topic-locked, zero clichés)'
  },
  US_CHINA_WAR: {
    id: 'US_CHINA_WAR',
    shortLabel: 'US–China War',
    title: 'US–China War & Rivalry Engine',
    description: 'Always-new daily US–China war, defense, Taiwan chips, supply-chain & chokepoint paradoxes under the same simplicity & length rules.',
    regionBias: 'US–China War & Rivalry (Global Multi-Sector Mix)',
    persona: 'Candid analytical observer on US–China conflict paradoxes & supply traps (zero news clichés)'
  },
  GLOBAL_WARS: {
    id: 'GLOBAL_WARS',
    shortLabel: 'Ongoing Global Wars',
    title: 'Ongoing Wars — Updates & Human Story Engine',
    description: 'Analytical updates & humanized easy-English posts across 7 ongoing wars: Yemen–Red Sea, Sudan, Israel–Lebanon, Myanmar, DR Congo, Ethiopia–Tigray, and Pakistan–Afghanistan.',
    regionBias: '7 Ongoing Conflict Zones (Conflict Monitoring + Human Impact)',
    persona: 'Analytical & humanized conflict observer sharing major updates and real family impacts in easy English'
  },
  INDIAN_POLITICS: {
    id: 'INDIAN_POLITICS',
    shortLabel: 'Indian Politics News',
    title: 'AI Political News Bot — Indian Politics',
    description: 'Autonomous multi-source-verified Indian political reporting across Modi/BJP, Congress/Rahul, AAP, Parliament, probes, elections, rights, India–Pakistan & public reactions in @MussawerSafi style (400–600 chars, zero URLs/hashtags/emojis).',
    regionBias: 'Indian Politics (10 Beats, Multi-Source Verified)',
    persona: 'Independent, non-partisan political news analyst in @MussawerSafi thesis-contrast voice distinguishing verified facts from allegations (zero URLs)'
  },
  MUSSAWER_SAFI: {
    id: 'MUSSAWER_SAFI',
    shortLabel: '@MussawerSafi Style',
    title: 'IR Analyst & Narrative Critique (@MussawerSafi Engine)',
    description: 'Direct thesis-contrast essays modeled on @MussawerSafi: media/Bollywood propaganda, Global South vs West climate hypocrisy, cricket diplomacy, capitalism & rights, security & democracy (400–600 chars, parallel triplets & antithesis closers, 0 URLs/hashtags/emojis).',
    regionBias: 'South Asia, IR Narratives, Media & Global South Security',
    persona: 'Abdul Mussawer Safi (@MussawerSafi) — sharp thesis-contrast IR & narrative critic exposing PR slogans vs ground reality'
  }
});

/**
 * Normalizes user/API inputs into a canonical focus mode constant, or null if invalid.
 * @param {string} rawMode
 * @returns {'INDIA' | 'US_CHINA_WAR' | 'GLOBAL_WARS' | 'INDIAN_POLITICS' | null}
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
    clean === 'india' ||
    clean === 'ind' ||
    clean === 'india_mode' ||
    clean === 'india_trends'
  ) {
    return FOCUS_MODES.INDIA;
  }

  if (
    clean === '2' ||
    clean === 'us_china_war' ||
    clean === 'us_china' ||
    clean === 'uschina' ||
    clean === 'uschinawar' ||
    clean === 'usa_china_war' ||
    clean === 'usa_china' ||
    clean === 'china_us' ||
    clean === 'china_us_war' ||
    clean === 'us_vs_china' ||
    clean === 'china_war' ||
    clean === 'us_china_conflict'
  ) {
    return FOCUS_MODES.US_CHINA_WAR;
  }

  if (
    clean === '3' ||
    clean === 'global_wars' ||
    clean === 'global_war' ||
    clean === 'ongoing_wars' ||
    clean === 'ongoing_global_wars' ||
    clean === 'world_wars' ||
    clean === 'wars' ||
    clean === 'war' ||
    clean === 'conflict' ||
    clean === 'conflicts' ||
    clean === 'conflict_monitor' ||
    clean === 'global_conflicts'
  ) {
    return FOCUS_MODES.GLOBAL_WARS;
  }

  if (
    clean === '4' ||
    clean === 'politics' ||
    clean === 'indian_politics' ||
    clean === 'india_politics' ||
    clean === 'political' ||
    clean === 'political_news' ||
    clean === 'politics_mode' ||
    clean === 'indian_politics_mode' ||
    clean === 'ai_political_news' ||
    clean === 'political_news_bot'
  ) {
    return FOCUS_MODES.INDIAN_POLITICS;
  }

  if (
    clean === '5' ||
    clean === 'safi' ||
    clean === 'mussawer' ||
    clean === 'mussawer_safi' ||
    clean === 'mussawersafi' ||
    clean === '@mussawersafi' ||
    clean === 'safi_mode' ||
    clean === 'safi_style' ||
    clean === 'mussawer_mode' ||
    clean === 'narrative' ||
    clean === 'ir_analyst' ||
    clean === 'style' ||
    clean === 'style_mode'
  ) {
    return FOCUS_MODES.MUSSAWER_SAFI;
  }

  return null;
}

class BotSettingsStore {
  constructor() {
    this.focusMode = normalizeFocusMode(process.env.BOT_FOCUS_MODE) || FOCUS_MODES.INDIA;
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
      if (!fs.existsSync(SETTINGS_FILE)) return;
      const raw = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
      const normalized = normalizeFocusMode(raw?.focusMode);
      if (normalized) {
        this.focusMode = normalized;
        this.updatedAt = raw.updatedAt || null;
        this.updatedBy = raw.updatedBy || 'persisted';
      }
    } catch (err) {
      console.warn('[BotSettings] Could not read settings file, using default INDIA mode:', err.message);
      this.focusMode = FOCUS_MODES.INDIA;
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
    return this.focusMode;
  }

  isUsChinaWarMode() {
    return this.focusMode === FOCUS_MODES.US_CHINA_WAR;
  }

  isGlobalWarsMode() {
    return this.focusMode === FOCUS_MODES.GLOBAL_WARS;
  }

  isIndianPoliticsMode() {
    return this.focusMode === FOCUS_MODES.INDIAN_POLITICS;
  }

  isMussawerSafiMode() {
    return this.focusMode === FOCUS_MODES.MUSSAWER_SAFI;
  }

  isIndiaMode() {
    return this.focusMode === FOCUS_MODES.INDIA;
  }

  getModeMetadata(mode = this.focusMode) {
    const resolved = normalizeFocusMode(mode) || FOCUS_MODES.INDIA;
    return MODE_METADATA[resolved];
  }

  listModes() {
    return [
      MODE_METADATA.INDIA,
      MODE_METADATA.US_CHINA_WAR,
      MODE_METADATA.GLOBAL_WARS,
      MODE_METADATA.INDIAN_POLITICS,
      MODE_METADATA.MUSSAWER_SAFI
    ];
  }

  getSettings() {
    return {
      focusMode: this.focusMode,
      updatedAt: this.updatedAt,
      updatedBy: this.updatedBy,
      meta: this.getModeMetadata(this.focusMode),
      availableModes: this.listModes()
    };
  }

  setFocusMode(rawMode, updatedBy = 'owner') {
    const targetMode = normalizeFocusMode(rawMode);
    if (!targetMode) {
      throw new Error(`Invalid bot focus mode "${rawMode}". Supported modes: INDIA, US_CHINA_WAR, GLOBAL_WARS, INDIAN_POLITICS, MUSSAWER_SAFI.`);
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
      meta: this.getModeMetadata(this.focusMode)
    };
  }

  reset() {
    this.focusMode = FOCUS_MODES.INDIA;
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
