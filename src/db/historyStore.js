import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import {
  extractOpeningAndConclusion,
  extractParagraphs,
  tokenizeContentWords,
  jaccardSimilarity,
  bagOfWordsCosine,
  vectorCosineSimilarity
} from '../editorial/validators.js';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const HISTORY_FILE = path.join(DATA_DIR, 'post_history.json');

/**
 * Permanent Content Memory & Multi-Level Duplicate Store
 *
 * Persists full editorial metadata locally (`data/post_history.json`) and syncs with MongoDB:
 * - id, originalTopic, normalizedTopic, mainSubject, eventId
 * - category, subcategory, editorialFormat, angle, coreArgument
 * - keywords, namedEntities, openingHook, writingPattern, mainBody, conclusion, completePost
 * - sourceUrls, statisticsUsed, contentFingerprint, semanticEmbedding
 * - generatedAt, publishedAt, tweetId, status, qualityScore, excludedPermanently
 *
 * Supports multi-level duplicate detection (exact, paragraph-level, headline, 30-day event
 * cooldown, opening/conclusion repetition, writing pattern cooldown, statistic cooldown,
 * semantic embedding cosine similarity, and permanent exclusion via Option 7).
 */
class HistoryStore {
  constructor() {
    this.posts = [];
    this.topicSet = new Set();
    this.topics = this.topicSet;
    this.hashSet = new Set();
    this.seedTopics = new Set();
    this.inFlightLocks = new Set();
    this.load();
  }

  acquireLock(topic = '') {
    const key = this.normalize(topic);
    if (!key) return true;
    if (this.inFlightLocks.has(key)) return false;
    this.inFlightLocks.add(key);
    return true;
  }

  releaseLock(topic = '') {
    const key = this.normalize(topic);
    if (key) this.inFlightLocks.delete(key);
  }

  ensureDataDir() {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
  }

  normalize(str = '') {
    return String(str || '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  hashText(text = '') {
    return crypto.createHash('sha256').update(this.normalize(text)).digest('hex');
  }

  getCanonicalTokens(str = '') {
    return tokenizeContentWords(str);
  }

  getTrigrams(str = '') {
    const clean = this.normalize(str);
    const trigrams = new Set();
    if (clean.length < 3) return trigrams;
    for (let i = 0; i <= clean.length - 3; i++) {
      trigrams.add(clean.slice(i, i + 3));
    }
    return trigrams;
  }

  getTextSimilarity(a = '', b = '') {
    const tokensA = new Set(this.getCanonicalTokens(a));
    const tokensB = new Set(this.getCanonicalTokens(b));
    const wordJaccard = jaccardSimilarity(tokensA, tokensB);
    const triA = this.getTrigrams(a);
    const triB = this.getTrigrams(b);
    const triJaccard = jaccardSimilarity(triA, triB);
    return Math.max(wordJaccard, triJaccard);
  }

  load() {
    try {
      this.ensureDataDir();
      if (fs.existsSync(HISTORY_FILE)) {
        const raw = fs.readFileSync(HISTORY_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        this.posts = Array.isArray(parsed.posts) ? parsed.posts : [];
      } else {
        this.posts = [];
      }
      this.rebuildIndexes();
    } catch (err) {
      console.warn('[ContentMemory] Warning: could not load local history:', err.message);
      this.posts = [];
      this.rebuildIndexes();
    }
  }

  save() {
    try {
      this.ensureDataDir();
      fs.writeFileSync(
        HISTORY_FILE,
        JSON.stringify({ updatedAt: new Date().toISOString(), posts: this.posts }, null, 2),
        'utf-8'
      );
    } catch (err) {
      console.warn('[ContentMemory] Warning: could not save local history:', err.message);
    }
  }

  rebuildIndexes() {
    this.topicSet.clear();
    this.hashSet.clear();
    for (const p of this.posts) {
      const topic = p.originalTopic || p.topic;
      if (topic) this.topicSet.add(this.normalize(topic));
      if (p.contentFingerprint) this.hashSet.add(p.contentFingerprint);
      if (p.hash) this.hashSet.add(p.hash);
      const body = p.completePost || p.englishText || '';
      if (body) this.hashSet.add(this.hashText(body));
    }
    for (const st of this.seedTopics) {
      if (st) this.topicSet.add(this.normalize(st));
    }
  }

  syncFromMongoDocs(docs = []) {
    if (!Array.isArray(docs) || docs.length === 0) return 0;

    let added = 0;
    const existingKeys = new Set(
      this.posts.map(p => p.id || `${this.normalize(p.originalTopic || p.topic)}::${p.hash || p.contentFingerprint || ''}`)
    );

    for (const doc of docs) {
      const topic = String(doc?.originalTopic || doc?.topic || '').trim();
      const englishText = String(doc?.completePost || doc?.english?.text || doc?.englishText || '').trim();
      if (!topic && !englishText) continue;

      const hash = doc?.hash || (englishText ? this.hashText(englishText) : '');
      const key = doc?.id || doc?._id?.toString?.() || `${this.normalize(topic)}::${hash}`;

      if (topic) this.seedTopics.add(topic);
      if (existingKeys.has(key)) continue;
      existingKeys.add(key);

      const parts = extractOpeningAndConclusion(englishText);
      this.posts.unshift({
        id: doc?.id || doc?._id?.toString?.() || crypto.randomUUID(),
        topic,
        originalTopic: topic,
        normalizedTopic: this.normalize(topic),
        mainSubject: doc?.mainSubject || topic,
        eventId: doc?.eventId || '',
        category: doc?.category || 'POLITICS_GOVERNANCE',
        subcategory: doc?.subcategory || doc?.subtopic || 'general',
        subtopic: doc?.subtopic || doc?.subcategory || 'general',
        editorialFormat: doc?.editorialFormat || 'BREAKING_NEWS',
        angle: doc?.angle || '',
        coreArgument: doc?.coreArgument || doc?.coreMessage || '',
        keywords: Array.isArray(doc?.keywords) ? doc.keywords : tokenizeContentWords(topic),
        namedEntities: Array.isArray(doc?.namedEntities) ? doc.namedEntities : [],
        openingHook: doc?.openingHook || parts.openingHook,
        writingPattern: doc?.writingPattern || '',
        mainBody: doc?.mainBody || parts.mainBody,
        conclusion: doc?.conclusion || parts.conclusion,
        completePost: englishText,
        englishText,
        sourceUrls: Array.isArray(doc?.sourceUrls) ? doc.sourceUrls : [],
        statisticsUsed: Array.isArray(doc?.statisticsUsed) ? doc.statisticsUsed : [],
        contentFingerprint: doc?.contentFingerprint || hash,
        hash,
        semanticEmbedding: Array.isArray(doc?.semanticEmbedding) ? doc.semanticEmbedding : null,
        qualityScore: doc?.qualityScore ?? null,
        status: doc?.status || 'POSTED',
        excludedPermanently: Boolean(doc?.excludedPermanently || doc?.status === 'EXCLUDED'),
        tweetId: doc?.tweetId || null,
        focusMode: doc?.focusMode || 'INDIA',
        generatedAt: doc?.generatedAt || doc?.createdAt || new Date().toISOString(),
        publishedAt: doc?.publishedAt || doc?.postedAt || null,
        createdAt: doc?.createdAt ? new Date(doc.createdAt).toISOString() : new Date().toISOString()
      });
      added++;
    }

    if (this.posts.length > 600) {
      this.posts = this.posts.slice(0, 600);
    }

    this.rebuildIndexes();
    if (added > 0) this.save();
    return added;
  }

  isTopicDuplicate(topic = '') {
    const norm = this.normalize(topic);
    if (!norm) return false;
    if (this.topicSet.has(norm)) return true;

    for (const existing of this.topicSet) {
      if (this.getTextSimilarity(norm, existing) >= 0.62) {
        return true;
      }
    }
    return false;
  }

  isTextDuplicate(text = '') {
    if (!text) return false;
    const h = this.hashText(text);
    if (this.hashSet.has(h)) return true;

    if (this.hasDuplicateParagraph(text).isDuplicate) return true;

    for (const post of this.posts.slice(0, 120)) {
      const existingText = post.completePost || post.englishText || '';
      if (!existingText) continue;
      if (this.getTextSimilarity(text, existingText) >= 0.65) {
        return true;
      }
    }
    return false;
  }

  /**
   * Detects identical or near-identical reused paragraphs across unrelated stories
   * (e.g., gig worker EPFO vs Rs 10 bike ride sharing a template body paragraph).
   */
  hasDuplicateParagraph(text = '', threshold = 0.52) {
    const candidateParagraphs = extractParagraphs(text);
    if (candidateParagraphs.length === 0) return { isDuplicate: false };

    for (const rec of this.posts.slice(0, 200)) {
      const recText = rec.completePost || rec.englishText || '';
      if (!recText) continue;
      const recParagraphs = extractParagraphs(recText);

      for (const p of candidateParagraphs) {
        if (p.length < 45) continue;
        const pTokens = new Set(tokenizeContentWords(p));
        if (pTokens.size < 5) continue;

        for (const rp of recParagraphs) {
          if (rp.length < 45) continue;
          if (p.toLowerCase() === rp.toLowerCase()) {
            return { isDuplicate: true, matchedTopic: rec.originalTopic || rec.topic, similarity: 1.0 };
          }
          const sim = jaccardSimilarity(pTokens, new Set(tokenizeContentWords(rp)));
          const cos = bagOfWordsCosine(p, rp);
          if (sim >= threshold || cos >= 0.68) {
            return {
              isDuplicate: true,
              matchedTopic: rec.originalTopic || rec.topic,
              similarity: Math.max(sim, cos)
            };
          }
        }
      }
    }
    return { isDuplicate: false };
  }

  isEventInCooldown(eventId = '', cooldownDays = 30) {
    if (!eventId) return false;
    const nowMs = Date.now();
    for (const rec of this.posts) {
      if (rec.eventId !== eventId) continue;
      if (rec.excludedPermanently || rec.status === 'EXCLUDED') return true;
      const ts = new Date(rec.publishedAt || rec.generatedAt || rec.createdAt || 0).getTime();
      if (!ts) return true;
      const ageDays = (nowMs - ts) / (1000 * 60 * 60 * 24);
      if (ageDays <= cooldownDays) return true;
    }
    return false;
  }

  isPermanentlyExcluded(topic = '', eventId = '', embedding = null) {
    const cleanTopic = String(topic || '').trim();
    const topicTokens = new Set(tokenizeContentWords(cleanTopic));

    for (const rec of this.posts) {
      const isEx = rec.excludedPermanently === true || String(rec.status || '').toUpperCase() === 'EXCLUDED';
      if (!isEx) continue;

      if (eventId && rec.eventId && rec.eventId === eventId) return true;
      if (cleanTopic && (rec.originalTopic || rec.topic)) {
        const recTokens = new Set(tokenizeContentWords(rec.originalTopic || rec.topic));
        if (jaccardSimilarity(topicTokens, recTokens) >= 0.45 || bagOfWordsCosine(cleanTopic, rec.originalTopic || rec.topic) >= 0.55) {
          return true;
        }
      }
      if (embedding && Array.isArray(rec.semanticEmbedding)) {
        const cos = vectorCosineSimilarity(embedding, rec.semanticEmbedding);
        if (cos !== null && cos >= 0.80) return true;
      }
    }
    return false;
  }

  isDuplicate(topic = '', text = '') {
    return this.isTopicDuplicate(topic) || this.isTextDuplicate(text);
  }

  isSimilarTopic(topic = '') {
    return this.isTopicDuplicate(topic) || this.isPermanentlyExcluded(topic);
  }

  getRecentEditorialRecords(limit = 50) {
    return this.posts.slice(0, limit);
  }

  getRecentlyUsedCategories(count = 4) {
    return this.posts
      .slice(0, count)
      .map(p => p.category)
      .filter(Boolean);
  }

  getRecentlyUsedPatterns(count = 3) {
    return this.posts
      .slice(0, count)
      .map(p => p.writingPattern)
      .filter(Boolean);
  }

  getRecentlyUsedStatistics(count = 6) {
    return Array.from(
      new Set(
        this.posts
          .slice(0, count)
          .flatMap(p => (Array.isArray(p.statisticsUsed) ? p.statisticsUsed : []))
      )
    );
  }

  /**
   * Records a generated, pending, posted, discarded, used, or excluded editorial item
   * with full permanent content memory metadata.
   */
  recordPost(postData = {}) {
    const topic = String(postData.originalTopic || postData.topic || '').trim();
    const completePost = String(
      postData.completePost ||
      postData.english?.text ||
      postData.englishText ||
      postData.text ||
      ''
    ).trim();

    if (!topic && !completePost) return null;

    const parts = extractOpeningAndConclusion(completePost);
    const hash = postData.hash || (completePost ? this.hashText(completePost) : this.hashText(topic));
    const status = String(postData.status || 'GENERATED').toUpperCase();
    const excludedPermanently = Boolean(postData.excludedPermanently || status === 'EXCLUDED');

    const entry = {
      id: postData.id || crypto.randomUUID(),
      topic,
      originalTopic: topic,
      normalizedTopic: this.normalize(topic),
      mainSubject: postData.mainSubject || topic,
      eventId: postData.eventId || '',
      category: postData.category || 'POLITICS_GOVERNANCE',
      subcategory: postData.subcategory || postData.subtopic || 'general',
      subtopic: postData.subtopic || postData.subcategory || 'general',
      editorialFormat: postData.editorialFormat || 'BREAKING_NEWS',
      angle: postData.angle || '',
      coreArgument: postData.coreArgument || postData.coreMessage || '',
      keywords: Array.isArray(postData.keywords) && postData.keywords.length > 0
        ? postData.keywords
        : tokenizeContentWords(`${topic} ${completePost}`).slice(0, 14),
      namedEntities: Array.isArray(postData.namedEntities) ? postData.namedEntities : [],
      openingHook: postData.openingHook || parts.openingHook,
      writingPattern: postData.writingPattern || '',
      mainBody: postData.mainBody || parts.mainBody,
      conclusion: postData.conclusion || parts.conclusion,
      completePost,
      englishText: completePost,
      sourceUrls: Array.isArray(postData.sourceUrls) ? postData.sourceUrls : [],
      statisticsUsed: Array.isArray(postData.statisticsUsed) ? postData.statisticsUsed : [],
      contentFingerprint: postData.contentFingerprint || hash.slice(0, 24),
      hash,
      semanticEmbedding: Array.isArray(postData.semanticEmbedding) ? postData.semanticEmbedding : null,
      qualityScore: postData.qualityScore ?? null,
      focusMode: postData.focusMode || 'INDIA',
      status,
      excludedPermanently,
      tweetId: postData.tweetId || null,
      generatedAt: postData.generatedAt || new Date().toISOString(),
      publishedAt: status === 'POSTED' ? (postData.publishedAt || new Date().toISOString()) : (postData.publishedAt || null),
      createdAt: postData.createdAt || new Date().toISOString()
    };

    // Update existing record if matching id or exact hash+topic, otherwise prepend
    const existingIdx = this.posts.findIndex(
      p => (postData.id && p.id === postData.id) || (hash && p.hash === hash && this.normalize(p.originalTopic || p.topic) === entry.normalizedTopic)
    );
    if (existingIdx !== -1) {
      this.posts[existingIdx] = { ...this.posts[existingIdx], ...entry };
    } else {
      this.posts.unshift(entry);
    }

    if (this.posts.length > 600) {
      this.posts = this.posts.slice(0, 600);
    }

    this.rebuildIndexes();
    this.save();
    console.log(`[ContentMemory] Stored id=${entry.id.slice(0, 8)} status=${entry.status} category=${entry.category} topic="${topic.slice(0, 60)}"`);
    return entry;
  }

  /**
   * Permanently excludes a topic, event, angle, and semantic fingerprint (WhatsApp Option 7).
   */
  markExcluded(postData = {}) {
    return this.recordPost({
      ...postData,
      status: 'EXCLUDED',
      excludedPermanently: true
    });
  }

  updatePostStatus(idOrHash, status, extras = {}) {
    const target = this.posts.find(p => p.id === idOrHash || p.hash === idOrHash || p.contentFingerprint === idOrHash);
    if (!target) return null;
    target.status = String(status).toUpperCase();
    if (target.status === 'POSTED' && !target.publishedAt) {
      target.publishedAt = new Date().toISOString();
    }
    if (target.status === 'EXCLUDED') {
      target.excludedPermanently = true;
    }
    Object.assign(target, extras);
    this.rebuildIndexes();
    this.save();
    return target;
  }

  getUsedTopics() {
    const out = new Set();
    for (const p of this.posts) {
      const t = p.originalTopic || p.topic;
      if (t) out.add(t);
    }
    for (const st of this.seedTopics) {
      if (st) out.add(st);
    }
    return Array.from(out);
  }

  getRecentTopics(limit = 30) {
    return this.getUsedTopics().slice(0, limit);
  }

  getRecentSeedTopics(limit = 30) {
    return this.getRecentTopics(limit);
  }

  getRecentCategories(count = 4) {
    return this.getRecentlyUsedCategories(count);
  }

  hasSeenTopic(topic = '') {
    return this.isTopicDuplicate(topic) || this.isPermanentlyExcluded(topic);
  }

  markTopicSeen(topic = '') {
    if (!topic) return;
    this.seedTopics.add(String(topic).trim());
    this.topicSet.add(this.normalize(topic));
  }

  addPost(postData = {}) {
    return this.recordPost(postData);
  }

  getAllUsedTopics() {
    return this.getUsedTopics();
  }

  recordSeenTopic(topic = '', persist = false) {
    if (!topic) return;
    this.markTopicSeen(topic);
    if (persist) this.save();
  }

  getRecentAvoidList(limit = 40) {
    return this.posts.slice(0, limit).map(p => p.originalTopic || p.topic).filter(Boolean);
  }

  isDuplicateOrSimilar(text = '', topic = '', meta = {}) {
    if (topic && this.isPermanentlyExcluded(topic, meta?.eventId)) {
      return { isDuplicate: true, reason: 'Topic is permanently excluded' };
    }
    if (topic && this.isTopicDuplicate(topic)) {
      return { isDuplicate: true, reason: 'Duplicate or highly similar topic' };
    }
    if (text) {
      const para = this.hasDuplicateParagraph(text);
      if (para.isDuplicate) {
        return { isDuplicate: true, reason: `Reused paragraph from "${para.matchedTopic}"` };
      }
      if (this.isTextDuplicate(text)) {
        return { isDuplicate: true, reason: 'Duplicate or highly similar post text' };
      }
    }
    return { isDuplicate: false, reason: '' };
  }

  markDiscarded(topicOrObj = '', details = {}) {
    const payload = typeof topicOrObj === 'string'
      ? { ...details, topic: topicOrObj, status: 'DISCARDED' }
      : { ...topicOrObj, status: 'DISCARDED' };
    if (!payload.topic && !payload.completePost) return null;
    return this.recordPost(payload);
  }

  markUsed(topicOrObj = '', details = {}) {
    const payload = typeof topicOrObj === 'string'
      ? { ...details, topic: topicOrObj, status: 'EXCLUDED', excludedPermanently: true }
      : { ...topicOrObj, status: 'EXCLUDED', excludedPermanently: true };
    if (!payload.topic && !payload.completePost) return null;
    return this.markExcluded(payload);
  }

  getStats() {
    return {
      totalRecorded: this.posts.length,
      postedCount: this.posts.filter(p => p.status === 'POSTED').length,
      excludedCount: this.posts.filter(p => p.status === 'EXCLUDED' || p.excludedPermanently).length,
      uniqueTopics: this.topicSet.size
    };
  }

  reset() {
    this.posts = [];
    this.topicSet.clear();
    this.hashSet.clear();
    this.seedTopics.clear();
    this.save();
  }
}

export function normalizeText(str = '') {
  return String(str || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function computeNormalizedHash(text = '') {
  return crypto.createHash('sha256').update(normalizeText(text)).digest('hex');
}

export function extractPostMetadata(post = {}) {
  const topic = String(post.originalTopic || post.topic || '').trim();
  const text = String(post.completePost || post.english?.text || post.englishText || post.text || '').trim();
  const parts = extractOpeningAndConclusion(text);
  return {
    topic,
    normalizedTopic: normalizeText(topic),
    category: post.category || 'POLITICS_GOVERNANCE',
    subcategory: post.subcategory || post.subtopic || 'general',
    editorialFormat: post.editorialFormat || 'BREAKING_NEWS',
    openingHook: post.openingHook || parts.openingHook,
    mainBody: post.mainBody || parts.mainBody,
    conclusion: post.conclusion || parts.conclusion,
    keywords: tokenizeContentWords(`${topic} ${text}`).slice(0, 14),
    hash: computeNormalizedHash(text || topic)
  };
}

export const historyStore = new HistoryStore();
export default historyStore;
