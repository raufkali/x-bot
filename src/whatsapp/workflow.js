/**
 * WhatsApp Approval Workflow Orchestrator
 * Links AI content generation with WhatsApp Cloud API messaging and handles owner decisions in memory.
 */

import { EventEmitter } from 'events';
import {
  generateEnglishPost,
  generateRomanUrduFromEnglish,
  generatePlainUrduFromEnglish
} from '../generator/aiService.js';
import { whatsappClient } from './client.js';
import { config } from '../config.js';
import { ansi } from '../utils/ansi.js';
import { keepAliveService } from '../utils/keepAlive.js';
import { markPostApproved, markPostDiscarded, markPostPublished, markPostUsed } from '../db/postModel.js';
import { historyStore } from '../db/historyStore.js';
import { xService } from '../x/xService.js';
import { getTrendingTopics, formatTrendsForWhatsApp } from '../generator/trendFetcher.js';
import { botSettings, FOCUS_MODES } from '../db/botSettings.js';

class WhatsAppWorkflowManager extends EventEmitter {
  constructor() {
    super();
    this.currentPendingPost = null; // { topic, category, english, romanUrdu, plainUrdu, activeView }
    this.approvedPost = null;
    this.status = 'IDLE'; // IDLE | AWAITING_GENERATE | AWAITING_APPROVAL | APPROVED | DISCARDED
    this.menuState = 'DEFAULT'; // DEFAULT | AWAITING_CUSTOM_TOPIC | AWAITING_BOT_SETTINGS | VIEWING_TRENDS_MAIN | VIEWING_TRENDS_REVIEW
    this.lastShownTrends = null;
    this.settingsReturnToReview = false;
  }

  resetTransientMenus() {
    this.menuState = 'DEFAULT';
    this.lastShownTrends = null;
    this.settingsReturnToReview = false;
  }

  parseTrendPickIndex(input) {
    const match = String(input || '')
      .trim()
      .toLowerCase()
      .match(/^(?:t|trend\s*#?|pick\s*#?)\s*([1-8])$/);
    if (!match) return -1;
    const idx = Number(match[1]) - 1;
    if (!Array.isArray(this.lastShownTrends) || idx < 0 || idx >= Math.min(8, this.lastShownTrends.length)) {
      return -1;
    }
    return idx;
  }

  parseDirectFocusMode(input) {
    const clean = String(input || '').trim().toLowerCase();
    const modeSwitchMatch = clean.match(
      /^(?:(?:switch|change|set)(?:\s+mode)?\s+to\s+|mode\s*[:=]?\s*)(.+)$/i
    );
    if (modeSwitchMatch?.[1]) {
      return botSettings.normalizeFocusMode(modeSwitchMatch[1]);
    }
    if (/^(?:india\s+mode|us[\s_-]*china(?:\s+war)?\s+mode|(?:ongoing\s+)?(?:global\s*)?wars?\s+mode|(?:indian\s+)?politic(?:s|al)(?:\s+news)?\s+mode|(?:mussawer(?:[\s_-]*safi)?|safi|narrative|ir[\s_-]*analyst)\s+(?:mode|style))$/i.test(clean)) {
      return botSettings.normalizeFocusMode(clean.replace(/\s+(?:mode|style)$/i, ''));
    }
    return null;
  }

  async resendActiveReviewScreen(post, fromNumber = '') {
    if (!whatsappClient.isConfigured() || !fromNumber) return;
    try {
      if (post.activeView === 'ROMAN_URDU' && post.romanUrdu) {
        await whatsappClient.sendRomanUrduVersion(fromNumber, post);
      } else if (post.activeView === 'PLAIN_URDU' && post.plainUrdu) {
        await whatsappClient.sendPlainUrduVersion(fromNumber, post);
      } else {
        await whatsappClient.sendEnglishPostForReview(fromNumber, post);
      }
    } catch (e) {
      console.warn('[WhatsApp Send Warning]', e.message);
    }
  }

  buildReviewHelpMessage(post) {
    const topicLine = post?.topic ? `📌 *Pending Post:* ${post.topic}\n\n` : '';
    if (post?.activeView === 'ROMAN_URDU') {
      return (
        `🤖 *X ASSISTANT — POST REVIEW (MENU 2: ROMAN URDU)*\n` +
        topicLine +
        `Reply with:\n` +
        `• *1* ➔ Approve & Post Roman Urdu to X\n` +
        `• *2* ➔ Generate in Urdu (اردو)\n` +
        `• *3* ➔ Post English directly to X\n` +
        `• *4* ➔ Discard post\n` +
        `• *5* ➔ Generate a NEW fresh post\n` +
        `• *6* ➔ 📈 View today's trending topics\n` +
        `• *7* ➔ 🔒 Mark post as used (never reuse)\n` +
        `• *menu* ➔ Exit review to Main Menu\n` +
        `• *settings* ➔ Switch Focus Mode`
      );
    }
    if (post?.activeView === 'PLAIN_URDU') {
      return (
        `🤖 *X ASSISTANT — POST REVIEW (MENU 2: URDU)*\n` +
        topicLine +
        `Reply with:\n` +
        `• *1* ➔ Approve & Post Urdu to X\n` +
        `• *2* ➔ Generate in Roman Urdu\n` +
        `• *3* ➔ Post English directly to X\n` +
        `• *4* ➔ Discard post\n` +
        `• *5* ➔ Generate a NEW fresh post\n` +
        `• *6* ➔ 📈 View today's trending topics\n` +
        `• *7* ➔ 🔒 Mark post as used (never reuse)\n` +
        `• *menu* ➔ Exit review to Main Menu\n` +
        `• *settings* ➔ Switch Focus Mode`
      );
    }
    return (
      `🤖 *X ASSISTANT — POST REVIEW (MENU 2)*\n` +
      topicLine +
      `Reply with:\n` +
      `• *1* ➔ Generate in Roman Urdu\n` +
      `• *2* ➔ Generate in Urdu (اردو)\n` +
      `• *3* ➔ Post directly to X\n` +
      `• *4* ➔ Discard post\n` +
      `• *5* ➔ Generate a NEW fresh post\n` +
      `• *6* ➔ 📈 View today's trending topics\n` +
      `• *7* ➔ 🔒 Mark post as used (never reuse)\n` +
      `• *menu* ➔ Exit review to Main Menu\n` +
      `• *settings* ➔ Switch Focus Mode`
    );
  }

  buildMainMenuLines() {
    const modeLabel = botSettings.getModeMetadata().shortLabel;
    return (
      `📋 *MAIN MENU (MENU 1)* — Active Mode: *${modeLabel}*\n\n` +
      `• *1* ➔ Generate post about today's trend\n` +
      `• *2* ➔ View today's trending topics\n` +
      `• *3* ➔ Write about a custom topic (or just type any topic directly!)\n` +
      `• *4* ➔ ⚙️ Bot Settings (Switch: India / US–China / Global Wars / Politics / @MussawerSafi)`
    );
  }

  buildBotSettingsMessage() {
    const meta = botSettings.getModeMetadata();
    const backHint = this.settingsReturnToReview && this.currentPendingPost
      ? `• *0* ➔ Back to pending post review (or *menu* for Main Menu)`
      : `• *0* ➔ Back to main menu`;
    return (
      `⚙️ *BOT SETTINGS — FOCUS MODE*\n\n` +
      `Currently Active: *${meta.shortLabel}*\n` +
      `_${meta.description}_\n\n` +
      `Reply to switch focus mode:\n` +
      `• *1* ➔ 🇮🇳 *India Mode* (Default — daily India trends & paradoxes in @MussawerSafi style, 400–600 chars)\n` +
      `• *2* ➔ 🌐 *US–China War Mode* (Daily US–China war, chips, defense & supply-chain paradoxes, 400–600 chars)\n` +
      `• *3* ➔ 🌍 *Ongoing Global Wars Mode* (7 ongoing wars: Yemen–Red Sea, Sudan, Israel–Lebanon, Myanmar, DR Congo, Ethiopia–Tigray, Pakistan–Afghanistan)\n` +
      `• *4* ➔ 🏛️ *Indian Politics News Bot* (Multi-source verified news across 10 beats, @MussawerSafi style, 400–600 chars, 0 URLs/hashtags)\n` +
      `• *5* ➔ ✍️ *@MussawerSafi Style* (IR Analyst & Narrative Critique — thesis-contrast & antithesis voice, 400–600 chars, 0 URLs/hashtags)\n` +
      `${backHint}`
    );
  }

  async applyFocusModeChange(rawMode, fromNumber = '') {
    const updated = botSettings.setFocusMode(rawMode, 'whatsapp_owner');
    this.resetTransientMenus();
    if (this.currentPendingPost && updated.changed) {
      this.currentPendingPost = null;
      keepAliveService.setWaitingForResponse(false);
      this.status = 'AWAITING_GENERATE';
    } else if (this.status === 'IDLE') {
      this.status = 'AWAITING_GENERATE';
    }
    const msg =
      `✅ *Bot Focus Mode Updated!*\n\n` +
      `Active Mode: *${updated.meta.shortLabel}*\n` +
      `_${updated.meta.description}_\n\n` +
      `${this.buildMainMenuLines()}`;

    if (whatsappClient.isConfigured() && fromNumber) {
      try {
        await whatsappClient.sendText(fromNumber, msg);
      } catch (e) {
        console.warn('[WhatsApp Send Warning]', e.message);
      }
    }

    return {
      action: 'BOT_MODE_UPDATED',
      focusMode: updated.focusMode,
      previousMode: updated.previousMode,
      changed: updated.changed,
      status: this.status,
      message: msg
    };
  }

  /**
   * Generates 1 good English post and dispatches it to owner's WhatsApp with 7 options
   * @param {string} [customTopic]
   * @param {string} [excludedTopic]
   * @param {object} [excludedContext]
   * @param {boolean} [isUserForcedTopic] - When true the topic is exactly what the user typed (bypasses trend fetch)
   * @param {object} [options] - Additional generation options (e.g., selectedTrend)
   */
  async generateAndSend(customTopic = '', excludedTopic = '', excludedContext = null, isUserForcedTopic = false, options = {}) {
    if (isUserForcedTopic && customTopic) {
      console.log(ansi.emeraldText(`⚡ Generating high-impact post for custom topic: "${customTopic}"...`));
    } else {
      console.log(ansi.emeraldText('⚡ Researching today\'s trending topic & generating high-impact post...'));
    }

    const gen = await generateEnglishPost(customTopic, excludedTopic, excludedContext, isUserForcedTopic, options);
    this.currentPendingPost = {
      dbId: gen.dbId || null,
      topic: gen.topic,
      seedTopic: gen.seedTopic || gen.topic,
      subtopic: gen.subtopic || gen.subcategory || gen.topic,
      category: gen.category || 'POLITICS_GOVERNANCE',
      subcategory: gen.subcategory || gen.subtopic || 'general',
      trendCategory: gen.trendCategory || gen.category || 'DAILY_TRENDS',
      genreId: gen.genreId || gen.category || 'TRENDING',
      editorialFormat: gen.editorialFormat || 'BREAKING_NEWS',
      angle: gen.angle || '',
      writingPattern: gen.writingPattern || '',
      eventId: gen.eventId || '',
      openingHook: gen.openingHook || '',
      mainBody: gen.mainBody || '',
      conclusion: gen.conclusion || '',
      mainSubject: gen.mainSubject || gen.topic,
      specificEventOrIssue: gen.specificEventOrIssue || gen.eventId || '',
      centralArgument: gen.centralArgument || gen.coreMessage || '',
      analyticalAngle: gen.analyticalAngle || gen.angle || '',
      importantStatistics: gen.importantStatistics || gen.statisticsUsed || [],
      statisticsUsed: gen.statisticsUsed || [],
      sourceUrls: gen.sourceUrls || [],
      keywords: gen.keywords || [],
      namedEntities: gen.namedEntities || [],
      semanticEmbedding: gen.semanticEmbedding || null,
      qualityScore: gen.qualityScore ?? null,
      researchSummary: gen.researchSummary || null,
      primarySourceUrl: gen.primarySourceUrl || gen.english?.sourceUrl || '',
      verifiedSources: gen.verifiedSources || [],
      credibleSourceCount: gen.credibleSourceCount || 0,
      english: gen.english,
      romanUrdu: null,
      plainUrdu: null,
      activeView: 'ENGLISH', // ENGLISH | ROMAN_URDU | PLAIN_URDU
      generatedAt: new Date().toISOString()
    };
    this.status = 'AWAITING_APPROVAL';
    this.resetTransientMenus();
    keepAliveService.setWaitingForResponse(true);

    console.log(`Topic: ${gen.topic}`);
    console.log(`Sending to owner WhatsApp: ${config.ownerPhoneNumber || '[NOT CONFIGURED]'}`);

    if (!config.ownerPhoneNumber) {
      console.log(ansi.yellowText('[Notice] OWNER_PHONE_NUMBER is not set in .env. Post generated and waiting in memory.'));
      return { success: true, post: this.currentPendingPost, sent: false, reason: 'OWNER_PHONE_NOT_SET' };
    }

    if (!whatsappClient.isConfigured()) {
      console.log(ansi.yellowText('[Notice] WhatsApp credentials not configured yet. Post generated and stored in memory.'));
      return { success: true, post: this.currentPendingPost, sent: false, reason: 'WHATSAPP_NOT_CONFIGURED' };
    }

    let sendResult = null;
    let sendError = null;
    try {
      sendResult = await whatsappClient.sendEnglishPostForReview(config.ownerPhoneNumber, this.currentPendingPost);
      console.log(ansi.emeraldText('✓ English post sent to WhatsApp with action options!'));
    } catch (err) {
      sendError = err.message;
      console.error(ansi.yellowText(`[WhatsApp Send Notice] ${err.message}`));
    }

    return {
      success: true,
      post: this.currentPendingPost,
      sent: !sendError,
      messageId: sendResult?.messages?.[0]?.id,
      error: sendError
    };
  }

  /**
   * Generates post, sends it, and waits for owner's response
   * @param {string} [customTopic]
   * @param {number} [timeoutMs=300000]
   */
  async generateSendAndWait(customTopic = '', timeoutMs = 300000) {
    return new Promise(async (resolve) => {
      let timer = null;
      let genResult = null;

      const onDecision = (decision) => {
        if (timer) clearTimeout(timer);
        this.removeListener('owner_decision', onDecision);
        resolve({
          ...decision,
          topic: decision.topic || genResult?.post?.topic,
          post: genResult?.post,
          sent: genResult?.sent,
          sendError: genResult?.error
        });
      };

      // Attach listener first so we don't miss early replies
      this.on('owner_decision', onDecision);

      genResult = await this.generateAndSend(customTopic, '', null, Boolean(customTopic && customTopic.trim()));

      // If owner decision already arrived during generation
      if (this.status === 'APPROVED' || this.status === 'DISCARDED') {
        if (timer) clearTimeout(timer);
        this.removeListener('owner_decision', onDecision);
        return resolve({
          action: this.status,
          status: this.status,
          topic: genResult?.post?.topic,
          post: genResult?.post,
          sent: genResult?.sent,
          sendError: genResult?.error
        });
      }

      if (timeoutMs > 0) {
        timer = setTimeout(() => {
          this.removeListener('owner_decision', onDecision);
          resolve({
            action: 'TIMEOUT',
            status: 'TIMEOUT',
            message: `Owner did not reply within ${Math.round(timeoutMs / 1000)}s.`,
            post: genResult?.post,
            sent: genResult?.sent,
            sendError: genResult?.error
          });
        }, timeoutMs);
      }
    });
  }

  /**
   * Publishes approved post directly to live X (Twitter) account
   * @param {string} language - English | Roman Urdu | Plain Urdu
   * @param {object} versionObj - Approved language object
   * @param {string} topic
   */
  async publishToX(language, versionObj, topic) {
    // Publish ONLY the clean post text (never internal metadata like qualityScore, angle, or writingPattern)
    const tweetText = (versionObj.fullPost || `${versionObj.text}${versionObj.hashtags ? `\n\n${versionObj.hashtags}` : ''}`).trim();
    const idempotencyKey = historyStore.hashText(`${language}::${tweetText}`);
    if (!this._publishedIdempotencyMap) this._publishedIdempotencyMap = new Map();
    if (!this._inFlightPublishSet) this._inFlightPublishSet = new Set();

    if (this._publishedIdempotencyMap.has(idempotencyKey)) {
      console.log(`[WhatsAppAssistant] Skipping duplicate publish for already-published content hash=${idempotencyKey.slice(0, 12)}`);
      return this._publishedIdempotencyMap.get(idempotencyKey);
    }
    if (this._inFlightPublishSet.has(idempotencyKey)) {
      console.log(`[WhatsAppAssistant] Publish already in flight for hash=${idempotencyKey.slice(0, 12)}`);
      return { error: 'Publish already in progress for this post.', duplicatePrevented: true };
    }

    this._inFlightPublishSet.add(idempotencyKey);
    let tweetDetails = null;

    try {
      console.log(ansi.boldText(`\n🚀 [Publishing to X] Posting ${language} version to live X account...`));
      console.log(`   Text preview: "${tweetText.slice(0, 100)}..."`);

      const tweetResult = await xService.publishTweet(tweetText, { idempotencyKey });
      const xStatus = await xService.getStatus();
      const username = xStatus?.user?.username || 'MussawerSafi';
      const tweetUrl = `https://x.com/${username}/status/${tweetResult.id}`;

      console.log(ansi.emeraldText(`✓ [X Published] Successfully posted to X! Tweet ID: ${tweetResult.id}`));
      console.log(ansi.cyanText(`   Live Tweet URL: ${tweetUrl}`));

      // Permanently mark as published in database so it is never reused or regenerated
      await markPostPublished(topic, language, tweetResult.id, tweetUrl).catch(() => {});

      tweetDetails = {
        id: tweetResult.id,
        username,
        url: tweetUrl,
        publishedAt: new Date().toISOString()
      };
      this._publishedIdempotencyMap.set(idempotencyKey, tweetDetails);
      return tweetDetails;
    } catch (err) {
      console.error(ansi.redText(`✕ [X Publish Error] ${err.message}`));
      const isRecharge =
        Boolean(err.isRechargeNeeded) ||
        err.message?.toLowerCase().includes('recharge') ||
        err.message?.toLowerCase().includes('usage') ||
        err.message?.toLowerCase().includes('cap') ||
        err.message?.toLowerCase().includes('credit') ||
        err.message?.toLowerCase().includes('limit') ||
        err.status === 429;

      return {
        error: err.message,
        isRechargeNeeded: isRecharge
      };
    } finally {
      this._inFlightPublishSet.delete(idempotencyKey);
    }
  }

  /**
   * Returns normalized list of authorized owner phone numbers from environment
   */
  getAllowedOwnerNumbers() {
    const rawList = [
      config.ownerPhoneNumber,
      process.env.OWNER_PHONE_NUMBER,
      process.env.OWNER_PHONE_NUMBERS
    ].filter(Boolean).join(',');

    const set = new Set();
    rawList.split(/[,\s;]+/).forEach(num => {
      const clean = String(num).replace(/[^0-9]/g, '');
      if (clean) {
        set.add(clean);
      }
    });

    return Array.from(set);
  }

  /**
   * Strictly validates if the incoming phone number belongs to the owner.
   * If sender is NOT owner, the bot ignores it completely so normal WhatsApp
   * functionality is preserved for other contacts.
   * @param {string} fromNumber 
   * @returns {boolean}
   */
  isOwner(fromNumber) {
    if (!fromNumber) {
      // Internal call without sender context
      return true;
    }

    const cleanSender = String(fromNumber).replace(/[^0-9]/g, '');
    if (!cleanSender) return false;

    const allowedOwners = this.getAllowedOwnerNumbers();
    return allowedOwners.some(owner => {
      const cleanOwner = String(owner).replace(/[^0-9]/g, '');
      if (!cleanOwner) return false;
      if (cleanSender === cleanOwner) return true;
      if (
        cleanSender.length >= 10 &&
        cleanOwner.length >= 10 &&
        cleanSender.slice(-10) === cleanOwner.slice(-10)
      ) {
        return true;
      }
      return false;
    });
  }

  /**
   * Processes incoming reply from the owner's WhatsApp
   * @param {string} rawInput - Text message or interactive button ID
   * @param {string} fromNumber - Sender phone number
   */
  async handleOwnerReply(rawInput = '', fromNumber = '') {
    // STRICT OWNER SECURITY GUARD:
    if (!this.isOwner(fromNumber)) {
      console.log(
        ansi.dimText(`[WhatsApp Shield] Ignored message from non-owner (${fromNumber}). Bot is only active for owner. Normal WhatsApp preserved.`)
      );
      return {
        action: 'IGNORED_NON_OWNER',
        status: this.status,
        sender: fromNumber,
        message: 'Non-owner message ignored. Preserving normal WhatsApp.'
      };
    }

    const input = String(rawInput).trim().toLowerCase();

    // Self-heal menuState if external caller/test cleared or replaced currentPendingPost
    if (this.menuState === 'VIEWING_TRENDS_REVIEW' && !this.currentPendingPost) {
      this.menuState = 'DEFAULT';
    }
    if (this.menuState === 'VIEWING_TRENDS_MAIN' && this.currentPendingPost) {
      this.menuState = 'DEFAULT';
    }

    // GLOBAL COMMAND: EXIT / SLEEP
    if (input === 'exit' || input === 'quit' || input === 'sleep' || input === 'stop') {
      this.status = 'IDLE';
      this.currentPendingPost = null;
      this.resetTransientMenus();
      keepAliveService.setWaitingForResponse(false);
      console.log(ansi.dimText('\n😴 [WhatsApp Action] Bot entered SLEEP mode by owner command.'));
      const sleepMsg = '😴 X Assistant is now sleeping. Send any message whenever you want to wake me up again!';
      if (whatsappClient.isConfigured() && fromNumber) {
        try {
          await whatsappClient.sendText(fromNumber, sleepMsg);
        } catch (e) {
          console.warn('[WhatsApp Send Warning]', e.message);
        }
      }
      return { action: 'SLEEPING', status: 'IDLE', message: sleepMsg };
    }

    // --- SUB-STATE: AWAITING CUSTOM TOPIC ---
    if (this.menuState === 'AWAITING_CUSTOM_TOPIC') {
      if (input === '0' || input === 'cancel' || input === 'back' || input === 'menu' || input === 'main menu') {
        this.resetTransientMenus();
        this.currentPendingPost = null;
        this.status = 'AWAITING_GENERATE';
        const backMsg = `👋 *Main Menu:*\n\n${this.buildMainMenuLines()}`;
        if (whatsappClient.isConfigured() && fromNumber) {
          try { await whatsappClient.sendText(fromNumber, backMsg); } catch (e) {}
        }
        return { action: 'MENU_CANCELLED', message: backMsg };
      }

      if (input === 'settings' || input === 'bot settings') {
        this.menuState = 'AWAITING_BOT_SETTINGS';
        this.settingsReturnToReview = false;
        const settingsMsg = this.buildBotSettingsMessage();
        if (whatsappClient.isConfigured() && fromNumber) {
          try { await whatsappClient.sendText(fromNumber, settingsMsg); } catch (e) {}
        }
        return {
          action: 'AWAITING_BOT_SETTINGS',
          focusMode: botSettings.getFocusMode(),
          message: settingsMsg
        };
      }

      // Guard bare numbers ("1", "3", "4", etc.) so a stale menu number doesn't generate a topic named "3"
      if (/^\d+$/.test(input)) {
        const retryTopicMsg =
          `✍️ *Custom Topic Mode is active.*\n\n` +
          `Please reply with the topic words you want to write about (not a menu number *${input}*).\n\n` +
          `_Or reply *0* / *menu* to go back to Main Menu._`;
        if (whatsappClient.isConfigured() && fromNumber) {
          try { await whatsappClient.sendText(fromNumber, retryTopicMsg); } catch (e) {}
        }
        return { action: 'AWAITING_CUSTOM_TOPIC', message: retryTopicMsg };
      }

      const userTopic = rawInput.trim();
      this.resetTransientMenus();
      this.status = 'AWAITING_GENERATE';
      console.log(ansi.emeraldText(`\n✍️ [WhatsApp Action] Owner requested custom topic: "${userTopic}"`));
      if (whatsappClient.isConfigured() && fromNumber) {
        try {
          await whatsappClient.sendText(fromNumber, `✍️ Writing a post about: *"${userTopic}"*\n⚡ Generating... Please wait.`);
        } catch (e) {}
      }
      return await this.generateAndSend(userTopic, '', null, true); // isUserForcedTopic = true
    }

    // --- SUB-STATE: AWAITING BOT SETTINGS ---
    if (this.menuState === 'AWAITING_BOT_SETTINGS') {
      if (input === 'menu' || input === 'main menu') {
        this.resetTransientMenus();
        this.currentPendingPost = null;
        keepAliveService.setWaitingForResponse(false);
        this.status = 'AWAITING_GENERATE';
        const menuMsg = `👋 *Main Menu:*\n\n${this.buildMainMenuLines()}`;
        if (whatsappClient.isConfigured() && fromNumber) {
          try { await whatsappClient.sendText(fromNumber, menuMsg); } catch (e) {}
        }
        return { action: 'MAIN_MENU', status: this.status, message: menuMsg };
      }

      if (input === '0' || input === 'cancel' || input === 'back') {
        const returnToReview = this.settingsReturnToReview && Boolean(this.currentPendingPost);
        this.resetTransientMenus();
        if (returnToReview) {
          await this.resendActiveReviewScreen(this.currentPendingPost, fromNumber);
          return { action: 'RETURNED_TO_POST_REVIEW', post: this.currentPendingPost };
        }
        this.status = 'AWAITING_GENERATE';
        const backMsg = `👋 *Main Menu:*\n\n${this.buildMainMenuLines()}`;
        if (whatsappClient.isConfigured() && fromNumber) {
          try { await whatsappClient.sendText(fromNumber, backMsg); } catch (e) {}
        }
        return { action: 'MENU_CANCELLED', message: backMsg };
      }

      if (input === '1' || input === 'india' || input === 'india mode') {
        return await this.applyFocusModeChange(FOCUS_MODES.INDIA, fromNumber);
      }

      if (
        input === '2' ||
        /^(?:us[\s_-]*china(?:\s*war)?(?:\s*mode)?|china\s*war)$/.test(input)
      ) {
        return await this.applyFocusModeChange(FOCUS_MODES.US_CHINA_WAR, fromNumber);
      }

      if (
        input === '3' ||
        /^(?:global\s*wars?|ongoing\s*(?:global\s*)?wars?|wars?|war|conflicts?|world\s*wars?)(?:\s*mode)?$/.test(input)
      ) {
        return await this.applyFocusModeChange(FOCUS_MODES.GLOBAL_WARS, fromNumber);
      }

      if (
        input === '4' ||
        /^(?:(?:indian\s+)?politic(?:s|al)(?:\s*news)?(?:\s*bot)?)(?:\s*mode)?$/.test(input)
      ) {
        return await this.applyFocusModeChange(FOCUS_MODES.INDIAN_POLITICS, fromNumber);
      }

      if (
        input === '5' ||
        /^(?:mussawer(?:[\s_-]*safi)?|safi|narrative|ir[\s_-]*analyst)(?:\s*(?:mode|style))?$/.test(input)
      ) {
        return await this.applyFocusModeChange(FOCUS_MODES.MUSSAWER_SAFI, fromNumber);
      }

      const retrySettingsMsg = `⚠️ You are inside *Bot Settings*.\nReply *1* for India Mode, *2* for US–China War Mode, *3* for Ongoing Global Wars Mode, *4* for Indian Politics News Bot, *5* for @MussawerSafi Style, or *0* to go back.\n\n${this.buildBotSettingsMessage()}`;
      if (whatsappClient.isConfigured() && fromNumber) {
        try { await whatsappClient.sendText(fromNumber, retrySettingsMsg); } catch (e) {}
      }
      return {
        action: 'AWAITING_BOT_SETTINGS',
        focusMode: botSettings.getFocusMode(),
        message: retrySettingsMsg
      };
    }

    // --- SUB-STATE: VIEWING TRENDS FROM POST REVIEW (STRICT MENU ISOLATION) ---
    if (this.menuState === 'VIEWING_TRENDS_REVIEW' && this.currentPendingPost) {
      const post = this.currentPendingPost;

      if (input === '0' || input === 'back' || input === 'resume' || input === 'review') {
        this.menuState = 'DEFAULT';
        await this.resendActiveReviewScreen(post, fromNumber);
        return { action: 'RETURNED_TO_POST_REVIEW', post };
      }

      if (input === 'menu' || input === 'main menu' || input === 'exit review') {
        this.resetTransientMenus();
        this.currentPendingPost = null;
        keepAliveService.setWaitingForResponse(false);
        this.status = 'AWAITING_GENERATE';
        const menuMsg = `👋 *Exited Post Review — Main Menu:*\n\n${this.buildMainMenuLines()}`;
        if (whatsappClient.isConfigured() && fromNumber) {
          try { await whatsappClient.sendText(fromNumber, menuMsg); } catch (e) {}
        }
        return { action: 'MAIN_MENU', status: this.status, message: menuMsg };
      }

      if (input === 'settings' || input === 'bot settings' || input === 'change mode' || input === 'focus mode') {
        this.menuState = 'AWAITING_BOT_SETTINGS';
        this.settingsReturnToReview = true;
        const settingsMsg = this.buildBotSettingsMessage();
        if (whatsappClient.isConfigured() && fromNumber) {
          try { await whatsappClient.sendText(fromNumber, settingsMsg); } catch (e) {}
        }
        return { action: 'AWAITING_BOT_SETTINGS', focusMode: botSettings.getFocusMode(), message: settingsMsg };
      }

      const directMode = this.parseDirectFocusMode(input);
      if (directMode) {
        return await this.applyFocusModeChange(directMode, fromNumber);
      }

      const trendIdx = this.parseTrendPickIndex(input);
      if (trendIdx >= 0) {
        const chosenTrend = this.lastShownTrends[trendIdx];
        this.currentPendingPost = null;
        this.resetTransientMenus();
        if (whatsappClient.isConfigured() && fromNumber) {
          try {
            await whatsappClient.sendText(fromNumber, `⚡ Generating post for trend *T${trendIdx + 1}*: "${chosenTrend.topic}"...`);
          } catch (e) {}
        }
        return await this.generateAndSend('', '', null, false, { selectedTrend: chosenTrend });
      }

      // CRITICAL GUARD: Never allow bare 1..7 or "post"/"discard" to fire hidden Post Review actions while user is looking at Trends!
      const guardMsg =
        `⏸️ *You are currently viewing Trending Topics* (Pending post paused: _"${post.topic}"_).\n\n` +
        `Menu numbers *1–7* are locked while viewing trends so nothing is accidentally published or discarded.\n\n` +
        `Reply with:\n` +
        `• *0* ➔ Return to pending post review\n` +
        `• *T1*–*T8* ➔ Generate a post about one of those trends\n` +
        `• *menu* ➔ Exit review to Main Menu`;
      if (whatsappClient.isConfigured() && fromNumber) {
        try { await whatsappClient.sendText(fromNumber, guardMsg); } catch (e) {}
      }
      return {
        action: 'VIEWING_TRENDS_REVIEW',
        pendingTopic: post.topic,
        message: guardMsg
      };
    }

    // --- SUB-STATE: VIEWING TRENDS FROM MAIN MENU ---
    if (this.menuState === 'VIEWING_TRENDS_MAIN' && !this.currentPendingPost) {
      if (input === '0' || input === 'back' || input === 'cancel' || input === 'menu' || input === 'main menu') {
        this.resetTransientMenus();
        this.status = 'AWAITING_GENERATE';
        const backMsg = `👋 *Main Menu:*\n\n${this.buildMainMenuLines()}`;
        if (whatsappClient.isConfigured() && fromNumber) {
          try { await whatsappClient.sendText(fromNumber, backMsg); } catch (e) {}
        }
        return { action: 'MENU_CANCELLED', message: backMsg };
      }

      const trendIdx = this.parseTrendPickIndex(input);
      if (trendIdx >= 0) {
        const chosenTrend = this.lastShownTrends[trendIdx];
        this.resetTransientMenus();
        if (whatsappClient.isConfigured() && fromNumber) {
          try {
            await whatsappClient.sendText(fromNumber, `⚡ Generating post for trend *T${trendIdx + 1}*: "${chosenTrend.topic}"...`);
          } catch (e) {}
        }
        return await this.generateAndSend('', '', null, false, { selectedTrend: chosenTrend });
      }

      // Clear VIEWING_TRENDS_MAIN cleanly before handling Main Menu actions (1, 2, 3, 4, settings, direct topic)
      this.menuState = 'DEFAULT';
    }

    // ------------------------------------------------------------
    // SCENARIO 1: NO PENDING POST (MENU 1: MAIN MENU)
    // ------------------------------------------------------------
    if (!this.currentPendingPost) {
      // Option 1: Generate post about today's trend
      if (input === '1' || input === 'new' || input === 'generate' || input === 'start' || input === 'trend') {
        this.resetTransientMenus();
        console.log(ansi.emeraldText('\n⟳ [WhatsApp Action] Owner pressed 1 to generate trending post...'));
        if (whatsappClient.isConfigured() && fromNumber) {
          try {
            await whatsappClient.sendText(fromNumber, '⚡ Researching today\'s trending topic & generating 1 good post. Stand by...');
          } catch (e) {
            console.warn('[WhatsApp Send Warning]', e.message);
          }
        }
        return await this.generateAndSend();
      }

      // Option 2: View today's trending topics
      if (input === '2' || input === 'trends' || input === 'trending' || input === 'view trends') {
        console.log(ansi.emeraldText('\n📈 [WhatsApp Action] Owner requested today\'s trending topics...'));
        const trends = await getTrendingTopics();
        this.lastShownTrends = Array.isArray(trends) ? trends.slice(0, 8) : [];
        this.menuState = 'VIEWING_TRENDS_MAIN';
        const trendsMsg = formatTrendsForWhatsApp(trends);
        if (whatsappClient.isConfigured() && fromNumber) {
          try { await whatsappClient.sendText(fromNumber, trendsMsg); } catch (e) {}
        }
        return { action: 'TRENDS_LIST', trends, message: trendsMsg };
      }

      // Option 3: Open custom topic mode OR direct prefixed custom topic ("topic: ...", "write about ...", "3 <topic>")
      const prefixedMatch = rawInput.trim().match(/^(?:topic\s*:|write\s+about\s+|post\s+about\s+|custom\s*:\s*|3\s+)(.+)$/i);
      if (prefixedMatch && prefixedMatch[1] && prefixedMatch[1].trim().length >= 3) {
        const directTopic = prefixedMatch[1].trim();
        this.resetTransientMenus();
        console.log(ansi.emeraldText(`\n✍️ [WhatsApp Action] Owner provided direct custom topic: "${directTopic}"`));
        if (whatsappClient.isConfigured() && fromNumber) {
          try {
            await whatsappClient.sendText(fromNumber, `✍️ Writing a post about: *"${directTopic}"*\n⚡ Generating... Please wait.`);
          } catch (e) {}
        }
        return await this.generateAndSend(directTopic, '', null, true);
      }

      if (input === '3' || input === 'custom topic' || input === 'write about a custom topic' || input === 'custom') {
        this.resetTransientMenus();
        this.menuState = 'AWAITING_CUSTOM_TOPIC';
        console.log(ansi.emeraldText('\n✍️ [WhatsApp Action] Owner opened custom topic mode...'));
        const askMsg =
          `✍️ *Custom Topic Post*\n\n` +
          `Reply with any topic you want the bot to write about.\n\n` +
          `_Or reply *0* to cancel._`;
        if (whatsappClient.isConfigured() && fromNumber) {
          try { await whatsappClient.sendText(fromNumber, askMsg); } catch (e) {}
        }
        return { action: 'AWAITING_CUSTOM_TOPIC', message: askMsg };
      }

      // Option 4: Open Bot Settings menu
      if (
        input === '4' ||
        input === 'setting' ||
        input === 'settings' ||
        input === 'bot setting' ||
        input === 'bot settings' ||
        input === 'focus mode' ||
        input === 'change mode' ||
        input === 'mode'
      ) {
        this.resetTransientMenus();
        this.menuState = 'AWAITING_BOT_SETTINGS';
        console.log(ansi.emeraldText('\n⚙️ [WhatsApp Action] Owner opened Bot Settings menu...'));
        const settingsMsg = this.buildBotSettingsMessage();
        if (whatsappClient.isConfigured() && fromNumber) {
          try { await whatsappClient.sendText(fromNumber, settingsMsg); } catch (e) {}
        }
        return {
          action: 'AWAITING_BOT_SETTINGS',
          focusMode: botSettings.getFocusMode(),
          message: settingsMsg
        };
      }

      // Direct mode switch commands ("mode us china", "switch to us china war", "india mode", etc.)
      const normalizedDirectMode = this.parseDirectFocusMode(input);
      if (normalizedDirectMode) {
        return await this.applyFocusModeChange(normalizedDirectMode, fromNumber);
      }

      // Guard invalid menu numbers (5, 6, 7, 8, 9, 0) in Main Menu instead of falling into GREETING silently without context
      if (/^[05-9]\d*$/.test(input)) {
        this.status = 'AWAITING_GENERATE';
        this.resetTransientMenus();
        const invalidMainMsg =
          `⚠️ *No post is currently open for review.* Option *${input}* is not on the Main Menu.\n\n` +
          `${this.buildMainMenuLines()}`;
        if (whatsappClient.isConfigured() && fromNumber) {
          try { await whatsappClient.sendText(fromNumber, invalidMainMsg); } catch (e) {}
        }
        return {
          action: 'MAIN_MENU',
          status: 'AWAITING_GENERATE',
          focusMode: botSettings.getFocusMode(),
          message: invalidMainMsg
        };
      }

      // Direct topic input without pressing 3 first (ignore greetings/wake-ups/menu commands so "Hi"/"Hello there!" still shows menu, while even short topics like "ai" trigger directly)
      const strippedInput = input.replace(/[!?.]+$/g, '').trim();
      const isGreetingOrWake = /^(?:hi+|he+y+|hello(?:\s+there|\s+bot|\s+assistant)?|yo|sup|salam|assalam(?:\s*o?\s*alaikum)?|asalam|aoa|good\s+(?:morning|afternoon|evening|night)|how\s+are\s+you|menu|main\s+menu|help|status|wake(?:\s+up)?|ok|okay|thanks|thank\s+you|please|\?+)$/i.test(
        strippedInput
      );
      const isMenuOrControlWord = /^(?:\d+|yes|no|y|n|cancel|back|exit|quit|sleep|stop|new|generate|start|trend|trends|trending|view trends|custom|custom topic|write about a custom topic|setting|settings|bot setting|bot settings|mode|focus mode|change mode)$/i.test(
        strippedInput
      );
      const hasTopicLetters = /[\p{L}]{2,}/u.test(strippedInput);
      const looksLikeDirectCustomTopic = !isGreetingOrWake && !isMenuOrControlWord && hasTopicLetters;

      if (looksLikeDirectCustomTopic) {
        const directTopic = rawInput.trim();
        this.resetTransientMenus();
        console.log(ansi.emeraldText(`\n✍️ [WhatsApp Action] Owner typed custom topic directly: "${directTopic}"`));
        if (whatsappClient.isConfigured() && fromNumber) {
          try {
            await whatsappClient.sendText(fromNumber, `✍️ Writing about current trends in: *"${directTopic}"*\n⚡ Generating... Please wait.`);
          } catch (e) {}
        }
        return await this.generateAndSend(directTopic, '', null, true);
      }

      // Greetings or wake-up messages send the welcome menu
      this.status = 'AWAITING_GENERATE';
      this.resetTransientMenus();
      console.log(ansi.emeraldText('\n👋 [WhatsApp Action] Bot woken up by owner! Sending welcome greeting...'));
      const welcomeMsg =
        `HI, welcome to your X Assistant press 1 to generate new post or 2 to view trends\n\n` +
        `${this.buildMainMenuLines()}`;

      if (whatsappClient.isConfigured() && fromNumber) {
        try {
          await whatsappClient.sendText(fromNumber, welcomeMsg);
        } catch (e) {
          console.warn('[WhatsApp Send Warning]', e.message);
        }
      }

      return {
        action: 'GREETING_SENT',
        status: 'AWAITING_GENERATE',
        focusMode: botSettings.getFocusMode(),
        message: welcomeMsg
      };
    }

    // ------------------------------------------------------------
    // SCENARIO 2: PENDING POST EXISTS (MENU 2: POST REVIEW)
    // ------------------------------------------------------------
    const post = this.currentPendingPost;

    // Explicit escape commands out of Post Review -> Main Menu or Bot Settings
    if (input === 'menu' || input === 'main menu' || input === 'home' || input === 'exit review' || input === 'back to menu') {
      this.resetTransientMenus();
      this.currentPendingPost = null;
      this.status = 'AWAITING_GENERATE';
      keepAliveService.setWaitingForResponse(false);
      const exitMsg = `👋 *Exited Post Review — Main Menu:*\n\n${this.buildMainMenuLines()}`;
      if (whatsappClient.isConfigured() && fromNumber) {
        try { await whatsappClient.sendText(fromNumber, exitMsg); } catch (e) {}
      }
      return { action: 'MAIN_MENU', status: this.status, message: exitMsg };
    }

    if (
      input === 'setting' ||
      input === 'settings' ||
      input === 'bot setting' ||
      input === 'bot settings' ||
      input === 'focus mode' ||
      input === 'change mode' ||
      input === 'mode'
    ) {
      this.menuState = 'AWAITING_BOT_SETTINGS';
      this.settingsReturnToReview = true;
      const settingsMsg = this.buildBotSettingsMessage();
      if (whatsappClient.isConfigured() && fromNumber) {
        try { await whatsappClient.sendText(fromNumber, settingsMsg); } catch (e) {}
      }
      return {
        action: 'AWAITING_BOT_SETTINGS',
        focusMode: botSettings.getFocusMode(),
        message: settingsMsg
      };
    }

    const reviewDirectMode = this.parseDirectFocusMode(input);
    if (reviewDirectMode) {
      return await this.applyFocusModeChange(reviewDirectMode, fromNumber);
    }

    // Shared Post Review intents across ENGLISH / ROMAN_URDU / PLAIN_URDU
    // NOTE: Check regenerate/new/discard/trends/mark-used BEFORE any publish keyword so "generate new post" never approves & posts!
    const wantsRegenerate =
      input === '5' ||
      /\b(?:retry|regen(?:erate)?|fresh)\b/.test(input) ||
      /\bnew\s*(?:post|trend|one|draft)?\b/.test(input) ||
      input === 'another';
    const wantsDiscard =
      input === '4' ||
      input === 'cancel' ||
      /\b(?:discard|delete|drop|reject|trash)\b/.test(input);
    const wantsTrends =
      input === '6' ||
      /\btrend(?:s|ing)?\b/.test(input);
    const wantsMarkUsed =
      input === '7' ||
      /\b(?:mark|used|never\s*reuse)\b/.test(input);
    const wantsReturnToReview = input === '0' || input === 'back' || input === 'review';

    // Option 4: Discard post (same across all views)
    if (wantsDiscard) {
      this.status = 'DISCARDED';
      this.currentPendingPost = null;
      this.resetTransientMenus();
      keepAliveService.setWaitingForResponse(false);
      markPostDiscarded(post.topic).catch(() => {});
      console.log(ansi.dimText('\n✕ [WhatsApp Action] Owner DISCARDED the post.'));

      const discardMsg = `🗑️ Post discarded.\n\n${this.buildMainMenuLines()}`;
      if (whatsappClient.isConfigured() && fromNumber) {
        try {
          await whatsappClient.sendText(fromNumber, discardMsg);
        } catch (e) {
          console.warn('[WhatsApp Send Warning]', e.message);
        }
      }

      const decision = { action: 'DISCARDED', status: 'DISCARDED', topic: post.topic, message: discardMsg };
      this.emit('owner_decision', decision);
      return decision;
    }

    // Option 5: Generate a brand NEW fresh post (same across all views)
    if (wantsRegenerate) {
      console.log(ansi.yellowText('\n⟳ [WhatsAppAssistant] Owner requested a completely NEW fresh post...'));
      const oldTopic = post.topic;
      const oldSeedTopic = post.seedTopic || oldTopic;
      const oldContext = {
        seedTopic: oldSeedTopic,
        category: post.category,
        trendCategory: post.trendCategory || post.category,
        eventId: post.eventId || '',
        angle: post.angle || post.analyticalAngle || '',
        writingPattern: post.writingPattern || '',
        subject: post.mainSubject || oldTopic,
        argument: post.centralArgument || '',
        statistics: post.statisticsUsed || post.importantStatistics || []
      };
      markPostDiscarded(post.dbId || oldTopic).catch(() => {});
      historyStore.markDiscarded(oldTopic, {
        category: post.category,
        eventId: post.eventId,
        writingPattern: post.writingPattern,
        completePost: post.english?.text || ''
      });
      if (oldSeedTopic && oldSeedTopic !== oldTopic) {
        historyStore.markDiscarded(oldSeedTopic);
      }
      this.currentPendingPost = null;
      this.resetTransientMenus();
      if (whatsappClient.isConfigured() && fromNumber) {
        try {
          await whatsappClient.sendText(fromNumber, '⚡ Researching another topic & generating a fresh post for you. Stand by...');
        } catch (e) {
          console.warn('[WhatsApp Send Warning]', e.message);
        }
      }
      return await this.generateAndSend('', oldTopic, oldContext, false, { forceFresh: true });
    }

    // Option 6: View today's trending topics (isolated in VIEWING_TRENDS_REVIEW state!)
    if (wantsTrends) {
      console.log(ansi.emeraldText('\n📈 [WhatsAppAssistant] Owner requested today\'s trending topics from post review...'));
      const trends = await getTrendingTopics();
      this.lastShownTrends = Array.isArray(trends) ? trends.slice(0, 8) : [];
      this.menuState = 'VIEWING_TRENDS_REVIEW';
      const trendsMsg = formatTrendsForWhatsApp(trends, null, { fromReview: true });
      if (whatsappClient.isConfigured() && fromNumber) {
        try { await whatsappClient.sendText(fromNumber, trendsMsg); } catch (e) {}
      }
      return { action: 'TRENDS_LIST', trends, message: trendsMsg };
    }

    // Option 7: Mark post as used — permanently excludes event, angle, semantic embedding, and topic
    if (wantsMarkUsed) {
      console.log(ansi.emeraldText('\n🔒 [WhatsAppAssistant] Owner MARKED POST AS USED (permanently excluded)...'));
      const usedPost = { ...post };
      this.status = 'MARKED_USED';
      this.currentPendingPost = null;
      this.resetTransientMenus();
      keepAliveService.setWaitingForResponse(false);

      const exclusionPayload = {
        dbId: usedPost.dbId || null,
        topic: usedPost.topic,
        originalTopic: usedPost.topic,
        category: usedPost.category,
        subcategory: usedPost.subcategory || usedPost.subtopic,
        genreId: usedPost.genreId || usedPost.category,
        seedTopic: usedPost.seedTopic || usedPost.topic,
        trendCategory: usedPost.trendCategory || usedPost.category,
        subtopic: usedPost.subtopic || usedPost.topic,
        editorialFormat: usedPost.editorialFormat,
        eventId: usedPost.eventId || '',
        angle: usedPost.angle || usedPost.analyticalAngle || '',
        writingPattern: usedPost.writingPattern || '',
        mainSubject: usedPost.mainSubject || usedPost.topic,
        specificEventOrIssue: usedPost.specificEventOrIssue || usedPost.eventId || '',
        centralArgument: usedPost.centralArgument || '',
        coreArgument: usedPost.centralArgument || '',
        analyticalAngle: usedPost.analyticalAngle || usedPost.angle || '',
        importantStatistics: usedPost.statisticsUsed || usedPost.importantStatistics || [],
        statisticsUsed: usedPost.statisticsUsed || [],
        sourceUrls: usedPost.sourceUrls || [],
        keywords: usedPost.keywords || [],
        namedEntities: usedPost.namedEntities || [],
        semanticEmbedding: usedPost.semanticEmbedding || null,
        english: usedPost.english,
        completePost: usedPost.english?.text || '',
        excludedPermanently: true
      };

      historyStore.markUsed(usedPost.topic, exclusionPayload);
      markPostUsed(exclusionPayload).catch(() => {});

      const confirmMsg =
        `🔒 Post marked as USED permanently. Its topic, event, angle, and semantic meaning will never be reused or regenerated.\n\n` +
        `${this.buildMainMenuLines()}`;
      if (whatsappClient.isConfigured() && fromNumber) {
        try {
          await whatsappClient.sendText(fromNumber, confirmMsg);
        } catch (e) {
          console.warn('[WhatsApp Send Warning]', e.message);
        }
      }
      const decision = { action: 'MARKED_USED', status: 'MARKED_USED', topic: usedPost.topic, post: usedPost, message: confirmMsg };
      this.emit('owner_decision', decision);
      return decision;
    }

    // Option 0: Resend active post review view
    if (wantsReturnToReview) {
      await this.resendActiveReviewScreen(post, fromNumber);
      return { action: 'RETURNED_TO_POST_REVIEW', post };
    }

    // --- VIEW: ENGLISH POST ACTIVE ---
    if (!post.activeView || post.activeView === 'ENGLISH') {
      // Option 1: Generate in Roman Urdu
      if (input === '1' || /\broman(?:\s*urdu)?\b/.test(input)) {
        console.log(ansi.emeraldText('\n⟳ [WhatsApp Action] Generating Roman Urdu from English post...'));
        if (!post.romanUrdu) {
          post.romanUrdu = await generateRomanUrduFromEnglish(post.english, post.topic);
        }
        post.activeView = 'ROMAN_URDU';

        if (whatsappClient.isConfigured() && fromNumber) {
          try {
            await whatsappClient.sendRomanUrduVersion(fromNumber, post);
          } catch (e) {
            console.warn('[WhatsApp Send Warning]', e.message);
          }
        }
        return { action: 'VIEW_ROMAN_URDU', post };
      }

      // Option 2: Generate in Plain Urdu script
      if (input === '2' || /\burdu\b/.test(input)) {
        console.log(ansi.emeraldText('\n⟳ [WhatsApp Action] Generating Plain Urdu from English post...'));
        if (!post.plainUrdu) {
          post.plainUrdu = await generatePlainUrduFromEnglish(post.english, post.topic);
        }
        post.activeView = 'PLAIN_URDU';

        if (whatsappClient.isConfigured() && fromNumber) {
          try {
            await whatsappClient.sendPlainUrduVersion(fromNumber, post);
          } catch (e) {
            console.warn('[WhatsApp Send Warning]', e.message);
          }
        }
        return { action: 'VIEW_PLAIN_URDU', post };
      }

      // Option 3: Approve English and post to live X
      const wantsApproveEnglish =
        input === '3' ||
        input === 'yes' ||
        input === 'y' ||
        /^(?:approve|publish|post(?:\s+(?:it|this|english|to\s*x|now|directly))?)$/.test(input) ||
        /\b(?:approve|publish)\b/.test(input);
      if (wantsApproveEnglish) {
        this.approvedPost = {
          language: 'English',
          content: post.english,
          topic: post.topic,
          approvedAt: new Date().toISOString()
        };
        this.status = 'APPROVED';
        this.currentPendingPost = null;
        this.resetTransientMenus();
        keepAliveService.setWaitingForResponse(false);
        markPostApproved(post.topic, 'English').catch(() => {});
        console.log(ansi.emeraldText('\n✓ [WhatsApp Action] Owner APPROVED & POSTED ENGLISH directly!'));

        // Publish to real X account in production
        const tweetDetails = await this.publishToX('English', post.english, post.topic);
        this.approvedPost.tweet = tweetDetails;

        if (whatsappClient.isConfigured() && fromNumber) {
          try {
            await whatsappClient.sendApprovalConfirmation(fromNumber, 'English', post.english, tweetDetails);
          } catch (e) {
            console.warn('[WhatsApp Send Warning]', e.message);
          }
        }

        const decision = {
          action: 'APPROVED',
          status: 'APPROVED',
          language: 'English',
          approvedPost: post.english,
          topic: post.topic,
          tweet: tweetDetails,
          approvedAt: this.approvedPost.approvedAt
        };
        this.emit('owner_decision', decision);
        return decision;
      }
    }

    // --- VIEW: ROMAN URDU ACTIVE ---
    if (post.activeView === 'ROMAN_URDU') {
      // 3: Post English directly (check explicit 'english' BEFORE Roman Urdu publish so "post english" never posts Roman Urdu!)
      if (input === '3' || /\benglish\b/.test(input)) {
        this.approvedPost = { language: 'English', content: post.english, topic: post.topic, approvedAt: new Date().toISOString() };
        this.status = 'APPROVED';
        this.currentPendingPost = null;
        this.resetTransientMenus();
        keepAliveService.setWaitingForResponse(false);
        markPostApproved(post.topic, 'English').catch(() => {});
        console.log(ansi.emeraldText('\n✓ [WhatsApp Action] Owner approved & posted English version from Roman Urdu view!'));

        const tweetDetails = await this.publishToX('English', post.english, post.topic);
        this.approvedPost.tweet = tweetDetails;

        if (whatsappClient.isConfigured() && fromNumber) {
          try { await whatsappClient.sendApprovalConfirmation(fromNumber, 'English', post.english, tweetDetails); } catch (e) {}
        }
        const decision = { action: 'APPROVED', status: 'APPROVED', language: 'English', approvedPost: post.english, topic: post.topic, tweet: tweetDetails };
        this.emit('owner_decision', decision);
        return decision;
      }

      // 2: Generate / Switch to Plain Urdu (check before publish unless specifically "post roman urdu")
      if (input === '2' || (/\burdu\b/.test(input) && !/\broman\b/.test(input) && !/\b(?:approve|publish|post)\b/.test(input))) {
        if (!post.plainUrdu) {
          post.plainUrdu = await generatePlainUrduFromEnglish(post.english, post.topic);
        }
        post.activeView = 'PLAIN_URDU';
        if (whatsappClient.isConfigured() && fromNumber) {
          try {
            await whatsappClient.sendPlainUrduVersion(fromNumber, post);
          } catch (e) {}
        }
        return { action: 'VIEW_PLAIN_URDU', post };
      }

      // 1: Approve & Post Roman Urdu
      const wantsApproveRoman =
        input === '1' ||
        input === 'yes' ||
        input === 'y' ||
        /^(?:approve|publish|post(?:\s+(?:it|this|roman(?:\s*urdu)?|to\s*x|now))?)$/.test(input) ||
        /\b(?:approve|publish)\b/.test(input);
      if (wantsApproveRoman) {
        this.approvedPost = {
          language: 'Roman Urdu',
          content: post.romanUrdu,
          topic: post.topic,
          approvedAt: new Date().toISOString()
        };
        this.status = 'APPROVED';
        this.currentPendingPost = null;
        this.resetTransientMenus();
        keepAliveService.setWaitingForResponse(false);
        markPostApproved(post.topic, 'Roman Urdu').catch(() => {});
        console.log(ansi.emeraldText('\n✓ [WhatsApp Action] Owner APPROVED & POSTED ROMAN URDU!'));

        // Publish to real X account in production
        const tweetDetails = await this.publishToX('Roman Urdu', post.romanUrdu, post.topic);
        this.approvedPost.tweet = tweetDetails;

        if (whatsappClient.isConfigured() && fromNumber) {
          try {
            await whatsappClient.sendApprovalConfirmation(fromNumber, 'Roman Urdu', post.romanUrdu, tweetDetails);
          } catch (e) {}
        }
        const decision = { action: 'APPROVED', status: 'APPROVED', language: 'Roman Urdu', approvedPost: post.romanUrdu, topic: post.topic, tweet: tweetDetails };
        this.emit('owner_decision', decision);
        return decision;
      }
    }

    // --- VIEW: PLAIN URDU ACTIVE ---
    if (post.activeView === 'PLAIN_URDU') {
      // 3: Post English directly (check explicit 'english' BEFORE Plain Urdu publish so "post english" never posts Plain Urdu!)
      if (input === '3' || /\benglish\b/.test(input)) {
        this.approvedPost = { language: 'English', content: post.english, topic: post.topic, approvedAt: new Date().toISOString() };
        this.status = 'APPROVED';
        this.currentPendingPost = null;
        this.resetTransientMenus();
        keepAliveService.setWaitingForResponse(false);
        markPostApproved(post.topic, 'English').catch(() => {});
        console.log(ansi.emeraldText('\n✓ [WhatsApp Action] Owner approved & posted English version from Plain Urdu view!'));

        const tweetDetails = await this.publishToX('English', post.english, post.topic);
        this.approvedPost.tweet = tweetDetails;

        if (whatsappClient.isConfigured() && fromNumber) {
          try { await whatsappClient.sendApprovalConfirmation(fromNumber, 'English', post.english, tweetDetails); } catch (e) {}
        }
        const decision = { action: 'APPROVED', status: 'APPROVED', language: 'English', approvedPost: post.english, topic: post.topic, tweet: tweetDetails };
        this.emit('owner_decision', decision);
        return decision;
      }

      // 2: Generate / Switch to Roman Urdu
      if (input === '2' || /\broman(?:\s*urdu)?\b/.test(input)) {
        if (!post.romanUrdu) {
          post.romanUrdu = await generateRomanUrduFromEnglish(post.english, post.topic);
        }
        post.activeView = 'ROMAN_URDU';
        if (whatsappClient.isConfigured() && fromNumber) {
          try {
            await whatsappClient.sendRomanUrduVersion(fromNumber, post);
          } catch (e) {}
        }
        return { action: 'VIEW_ROMAN_URDU', post };
      }

      // 1: Approve & Post Plain Urdu
      const wantsApproveUrdu =
        input === '1' ||
        input === 'yes' ||
        input === 'y' ||
        /^(?:approve|publish|post(?:\s+(?:it|this|urdu|to\s*x|now))?)$/.test(input) ||
        /\b(?:approve|publish)\b/.test(input);
      if (wantsApproveUrdu) {
        this.approvedPost = {
          language: 'Plain Urdu',
          content: post.plainUrdu,
          topic: post.topic,
          approvedAt: new Date().toISOString()
        };
        this.status = 'APPROVED';
        this.currentPendingPost = null;
        this.resetTransientMenus();
        keepAliveService.setWaitingForResponse(false);
        markPostApproved(post.topic, 'Plain Urdu').catch(() => {});
        console.log(ansi.emeraldText('\n✓ [WhatsApp Action] Owner APPROVED & POSTED PLAIN URDU!'));

        // Publish to real X account in production
        const tweetDetails = await this.publishToX('Plain Urdu', post.plainUrdu, post.topic);
        this.approvedPost.tweet = tweetDetails;

        if (whatsappClient.isConfigured() && fromNumber) {
          try {
            await whatsappClient.sendApprovalConfirmation(fromNumber, 'Plain Urdu', post.plainUrdu, tweetDetails);
          } catch (e) {}
        }
        const decision = { action: 'APPROVED', status: 'APPROVED', language: 'Plain Urdu', approvedPost: post.plainUrdu, topic: post.topic, tweet: tweetDetails };
        this.emit('owner_decision', decision);
        return decision;
      }
    }

    // Default help response inside Menu 2 (clearly identifies pending topic and active menu)
    const helpMsg = this.buildReviewHelpMessage(post);
    if (whatsappClient.isConfigured() && fromNumber) {
      try {
        await whatsappClient.sendText(fromNumber, helpMsg);
      } catch (e) {}
    }
    return { action: 'HELP_SENT', message: helpMsg };
  }

  getCurrentState() {
    return {
      status: this.status,
      menuState: this.menuState,
      focusMode: botSettings.getFocusMode(),
      currentPendingPost: this.currentPendingPost,
      approvedPost: this.approvedPost
    };
  }
}

export const whatsappWorkflow = new WhatsAppWorkflowManager();
export const generateAndSendToWhatsApp = (topic) =>
  whatsappWorkflow.generateAndSend(topic, '', null, Boolean(topic && String(topic).trim()));
