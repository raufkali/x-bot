import mongoose from 'mongoose';
import crypto from 'crypto';
import { isMongoConnected } from './mongo.js';
import { historyStore } from './historyStore.js';
import { extractOpeningAndConclusion, tokenizeContentWords } from '../editorial/validators.js';

const LanguageVariantSchema = new mongoose.Schema({
  text: { type: String, required: true },
  hashtags: { type: String, default: '' },
  fullPost: { type: String, required: true },
  charCount: { type: Number, default: 0 }
}, { _id: false });

const PostSchema = new mongoose.Schema({
  postId: {
    type: String,
    index: true,
    default: () => crypto.randomUUID()
  },
  topic: {
    type: String,
    required: true,
    index: true
  },
  originalTopic: {
    type: String,
    default: '',
    index: true
  },
  normalizedTopic: {
    type: String,
    default: '',
    index: true
  },
  mainSubject: {
    type: String,
    default: ''
  },
  eventId: {
    type: String,
    default: '',
    index: true
  },
  category: {
    type: String,
    default: 'POLITICS_GOVERNANCE',
    index: true
  },
  subcategory: {
    type: String,
    default: 'general',
    index: true
  },
  subtopic: {
    type: String,
    default: 'general',
    index: true
  },
  editorialFormat: {
    type: String,
    default: 'BREAKING_NEWS',
    index: true
  },
  angle: {
    type: String,
    default: ''
  },
  coreArgument: {
    type: String,
    default: ''
  },
  keywords: {
    type: [String],
    default: []
  },
  namedEntities: {
    type: [String],
    default: []
  },
  openingHook: {
    type: String,
    default: ''
  },
  writingPattern: {
    type: String,
    default: '',
    index: true
  },
  mainBody: {
    type: String,
    default: ''
  },
  conclusion: {
    type: String,
    default: ''
  },
  completePost: {
    type: String,
    default: ''
  },
  sourceUrls: {
    type: [String],
    default: []
  },
  statisticsUsed: {
    type: [String],
    default: []
  },
  contentFingerprint: {
    type: String,
    default: '',
    index: true
  },
  semanticEmbedding: {
    type: [Number],
    default: undefined
  },
  qualityScore: {
    type: Number,
    default: null
  },
  focusMode: {
    type: String,
    default: 'INDIA',
    index: true
  },
  english: LanguageVariantSchema,
  romanUrdu: LanguageVariantSchema,
  plainUrdu: LanguageVariantSchema,
  englishHash: {
    type: String,
    index: true
  },
  status: {
    type: String,
    enum: ['GENERATED', 'PENDING', 'APPROVED', 'POSTED', 'DISCARDED', 'EXCLUDED', 'USED', 'REJECTED_DUPLICATE'],
    default: 'PENDING',
    index: true
  },
  excludedPermanently: {
    type: Boolean,
    default: false,
    index: true
  },
  publishedLanguage: {
    type: String,
    enum: ['English', 'Roman Urdu', 'Plain Urdu', null],
    default: null
  },
  provider: {
    type: String,
    default: 'Cloudflare Workers AI'
  },
  tweetId: {
    type: String,
    default: null,
    index: true
  },
  postedAt: {
    type: Date,
    default: null
  },
  publishedAt: {
    type: Date,
    default: null
  },
  generatedAt: {
    type: Date,
    default: Date.now
  },
  createdAt: {
    type: Date,
    default: Date.now,
    index: true
  }
});

PostSchema.index({ eventId: 1, createdAt: -1 });
PostSchema.index({ category: 1, createdAt: -1 });
PostSchema.index({ status: 1, excludedPermanently: 1 });

export const PostModel = mongoose.models.Post || mongoose.model('Post', PostSchema);

let _mongoHistoryHydrated = false;
let _mongoHydrationPromise = null;

function hashText(text = '') {
  return crypto
    .createHash('sha256')
    .update(String(text).toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ').trim())
    .digest('hex');
}

function normalizeTopicStr(text = '') {
  return String(text || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}

export async function ensureMongoHistorySynced(limit = 500) {
  if (!isMongoConnected()) return 0;
  if (_mongoHistoryHydrated) return 0;
  if (_mongoHydrationPromise) return _mongoHydrationPromise;

  _mongoHydrationPromise = (async () => {
    try {
      const docs = await PostModel.find({})
        .sort({ createdAt: -1 })
        .limit(limit)
        .select(
          'postId topic originalTopic normalizedTopic mainSubject eventId category subcategory subtopic editorialFormat angle coreArgument keywords namedEntities openingHook writingPattern mainBody conclusion completePost sourceUrls statisticsUsed contentFingerprint semanticEmbedding qualityScore focusMode english.text englishHash status excludedPermanently tweetId generatedAt publishedAt postedAt createdAt'
        )
        .lean();

      const synced = historyStore.syncFromMongoDocs(docs);
      _mongoHistoryHydrated = true;
      if (synced > 0) {
        console.log(`[ContentMemory] Hydrated ${synced} historical post(s) from MongoDB into local memory`);
      }
      return synced;
    } catch (err) {
      console.warn('[ContentMemory] MongoDB hydration warning:', err.message);
      return 0;
    } finally {
      _mongoHydrationPromise = null;
    }
  })();

  return _mongoHydrationPromise;
}

/**
 * Checks whether a topic or post text is already recorded in MongoDB or local permanent memory.
 */
export async function isDuplicateInDB(topic = '', englishText = '') {
  if (historyStore.isDuplicate(topic, englishText)) {
    return true;
  }

  if (!isMongoConnected()) return false;

  try {
    const cleanTopic = String(topic || '').trim();
    const normTopic = normalizeTopicStr(cleanTopic);
    const engHash = englishText ? hashText(englishText) : '';
    const clauses = [];
    if (normTopic) clauses.push({ normalizedTopic: normTopic });
    if (cleanTopic) clauses.push({ topic: cleanTopic });
    if (engHash) clauses.push({ englishHash: engHash });
    if (clauses.length === 0) return false;

    const existing = await PostModel.findOne({ $or: clauses }).select('_id').lean();
    return Boolean(existing);
  } catch (err) {
    console.warn('[ContentMemory] MongoDB duplicate check warning:', err.message);
    return false;
  }
}

/**
 * Saves a post with complete editorial memory metadata to local historyStore + MongoDB.
 */
export async function savePostToDB(postData = {}, status = 'PENDING') {
  const topic = String(postData.originalTopic || postData.topic || '').trim();
  const englishText = String(postData.completePost || postData.english?.text || postData.englishText || '').trim();
  const parts = extractOpeningAndConclusion(englishText);
  const engHash = englishText ? hashText(englishText) : hashText(topic);
  const resolvedStatus = String(status || postData.status || 'PENDING').toUpperCase();
  const excludedPermanently = Boolean(postData.excludedPermanently || resolvedStatus === 'EXCLUDED');

  const recordPayload = {
    id: postData.id || postData.postId || crypto.randomUUID(),
    postId: postData.id || postData.postId || crypto.randomUUID(),
    topic,
    originalTopic: topic,
    normalizedTopic: normalizeTopicStr(topic),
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
      : tokenizeContentWords(`${topic} ${englishText}`).slice(0, 14),
    namedEntities: Array.isArray(postData.namedEntities) ? postData.namedEntities : [],
    openingHook: postData.openingHook || parts.openingHook,
    writingPattern: postData.writingPattern || '',
    mainBody: postData.mainBody || parts.mainBody,
    conclusion: postData.conclusion || parts.conclusion,
    completePost: englishText,
    sourceUrls: Array.isArray(postData.sourceUrls) ? postData.sourceUrls : [],
    statisticsUsed: Array.isArray(postData.statisticsUsed) ? postData.statisticsUsed : [],
    contentFingerprint: postData.contentFingerprint || engHash.slice(0, 24),
    semanticEmbedding: Array.isArray(postData.semanticEmbedding) ? postData.semanticEmbedding : undefined,
    qualityScore: postData.qualityScore ?? null,
    focusMode: postData.focusMode || 'INDIA',
    english: postData.english,
    romanUrdu: postData.romanUrdu,
    plainUrdu: postData.plainUrdu,
    englishHash: engHash,
    hash: engHash,
    status: resolvedStatus,
    excludedPermanently,
    publishedLanguage: postData.publishedLanguage || null,
    provider: postData.provider || 'Cloudflare Workers AI',
    tweetId: postData.tweetId || null,
    generatedAt: postData.generatedAt || new Date(),
    publishedAt: resolvedStatus === 'POSTED' ? (postData.publishedAt || new Date()) : null,
    postedAt: resolvedStatus === 'POSTED' ? (postData.postedAt || new Date()) : null
  };

  // Always persist in local permanent content memory immediately
  historyStore.recordPost(recordPayload);

  if (!isMongoConnected()) {
    return { _id: recordPayload.postId, ...recordPayload, storedIn: 'local' };
  }

  try {
    const doc = new PostModel(recordPayload);
    await doc.save();
    return doc;
  } catch (err) {
    console.warn('[ContentMemory] MongoDB save failed (saved locally):', err.message);
    return { _id: recordPayload.postId, ...recordPayload, storedIn: 'local' };
  }
}

export async function updatePostStatusInDB(dbId, status, extras = {}) {
  const resolvedStatus = String(status).toUpperCase();
  historyStore.updatePostStatus(dbId, resolvedStatus, extras);

  if (!isMongoConnected() || !dbId || !mongoose.Types.ObjectId.isValid(dbId)) {
    return null;
  }

  try {
    const updateFields = { status: resolvedStatus, ...extras };
    if (resolvedStatus === 'POSTED') {
      updateFields.postedAt = new Date();
      updateFields.publishedAt = new Date();
    }
    if (resolvedStatus === 'EXCLUDED') {
      updateFields.excludedPermanently = true;
    }
    return await PostModel.findByIdAndUpdate(dbId, { $set: updateFields }, { new: true });
  } catch (err) {
    console.warn('[ContentMemory] MongoDB status update warning:', err.message);
    return null;
  }
}

/**
 * Marks a post as permanently excluded (WhatsApp Option 7) so the event, angle,
 * semantic fingerprint, and topic are never regenerated.
 */
export async function markPostExcluded(postData = {}) {
  const saved = historyStore.markExcluded(postData);

  if (!isMongoConnected()) {
    return { success: true, storedIn: 'local', id: saved?.id };
  }

  try {
    const dbId = postData.dbId;
    if (dbId && mongoose.Types.ObjectId.isValid(dbId)) {
      await PostModel.findByIdAndUpdate(dbId, {
        $set: {
          status: 'EXCLUDED',
          excludedPermanently: true
        }
      });
    } else {
      await savePostToDB({ ...postData, excludedPermanently: true }, 'EXCLUDED');
    }
    return { success: true, storedIn: 'mongodb', id: saved?.id };
  } catch (err) {
    console.warn('[ContentMemory] MongoDB markPostExcluded warning:', err.message);
    return { success: true, storedIn: 'local', id: saved?.id };
  }
}

/**
 * Backward-compatible alias for Option 7 ("Mark Already Used" -> permanently excludes topic/event/angle/semantic).
 * Supports `markPostUsed(postObject)`, `markPostUsed(topic, detailsObj)`, and legacy `markPostUsed(dbId, topic, category)`.
 */
export async function markPostUsed(postDataOrId = {}, secondArg = '', legacyCategory = '') {
  if (typeof postDataOrId === 'string') {
    if (secondArg && typeof secondArg === 'object') {
      return markPostExcluded({ ...secondArg, topic: secondArg.topic || postDataOrId });
    }
    return markPostExcluded({
      dbId: mongoose.Types.ObjectId.isValid(postDataOrId) ? postDataOrId : null,
      topic: secondArg || postDataOrId,
      category: legacyCategory || 'POLITICS_GOVERNANCE'
    });
  }
  return markPostExcluded(postDataOrId || {});
}

export async function isDuplicatePost(topic = '', englishText = '') {
  return isDuplicateInDB(topic, englishText);
}

export async function saveGeneratedPost(postData = {}, status = 'PENDING') {
  return savePostToDB(postData, status);
}

export async function getAllUsedTopics(limit = 200) {
  return getUsedTopicsFromDB(limit);
}

export async function updatePostTranslation(idOrTopic, fieldOrLang, variantOrText) {
  if (!isMongoConnected() || !idOrTopic) {
    return null;
  }
  const fieldMap = {
    'Roman Urdu': 'romanUrdu',
    'Plain Urdu': 'plainUrdu',
    'English': 'english',
    romanUrdu: 'romanUrdu',
    plainUrdu: 'plainUrdu',
    english: 'english'
  };
  const field = fieldMap[fieldOrLang];
  if (!field) return null;
  const variantObj = typeof variantOrText === 'string'
    ? { text: variantOrText, hashtags: '', fullPost: variantOrText, charCount: variantOrText.length }
    : variantOrText;

  try {
    if (mongoose.Types.ObjectId.isValid(idOrTopic)) {
      return await PostModel.findByIdAndUpdate(idOrTopic, { $set: { [field]: variantObj } }, { new: true });
    }
    return await PostModel.findOneAndUpdate(
      { topic: String(idOrTopic) },
      { $set: { [field]: variantObj } },
      { sort: { createdAt: -1 }, new: true }
    );
  } catch (err) {
    console.warn('[ContentMemory] MongoDB translation update warning:', err.message);
    return null;
  }
}

export async function markPostApproved(idOrTopic, language = null) {
  const extras = language ? { publishedLanguage: language } : {};
  if (mongoose.Types.ObjectId.isValid(idOrTopic)) {
    return updatePostStatusInDB(idOrTopic, 'APPROVED', extras);
  }
  const match = historyStore.posts.find(p => p.originalTopic === idOrTopic || p.topic === idOrTopic);
  if (match) historyStore.updatePostStatus(match.id, 'APPROVED', extras);
  if (isMongoConnected() && idOrTopic) {
    try {
      await PostModel.findOneAndUpdate(
        { topic: String(idOrTopic) },
        { $set: { status: 'APPROVED', ...extras } },
        { sort: { createdAt: -1 } }
      );
    } catch {}
  }
  return null;
}

export async function markPostDiscarded(idOrTopic) {
  if (mongoose.Types.ObjectId.isValid(idOrTopic)) {
    return updatePostStatusInDB(idOrTopic, 'DISCARDED');
  }
  const match = historyStore.posts.find(p => p.originalTopic === idOrTopic || p.topic === idOrTopic);
  if (match) historyStore.updatePostStatus(match.id, 'DISCARDED');
  if (isMongoConnected() && idOrTopic) {
    try {
      await PostModel.findOneAndUpdate(
        { topic: String(idOrTopic) },
        { $set: { status: 'DISCARDED' } },
        { sort: { createdAt: -1 } }
      );
    } catch {}
  }
  return null;
}

export async function markPostPublished(idOrTopic, language = 'English', tweetId = null) {
  const extras = {
    publishedLanguage: language,
    tweetId: tweetId || null,
    postedAt: new Date(),
    publishedAt: new Date()
  };
  if (mongoose.Types.ObjectId.isValid(idOrTopic)) {
    return updatePostStatusInDB(idOrTopic, 'POSTED', extras);
  }
  const match = historyStore.posts.find(p => p.originalTopic === idOrTopic || p.topic === idOrTopic);
  if (match) historyStore.updatePostStatus(match.id, 'POSTED', extras);
  if (isMongoConnected() && idOrTopic) {
    try {
      await PostModel.findOneAndUpdate(
        { topic: String(idOrTopic) },
        { $set: { status: 'POSTED', ...extras } },
        { sort: { createdAt: -1 } }
      );
    } catch {}
  }
  return null;
}

export async function getRecentPostsFromDB(limit = 50) {
  if (!isMongoConnected()) {
    return historyStore.getRecentEditorialRecords(limit);
  }
  try {
    return await PostModel.find({}).sort({ createdAt: -1 }).limit(limit).lean();
  } catch {
    return historyStore.getRecentEditorialRecords(limit);
  }
}

export async function getPostedHistoryFromDB(limit = 50) {
  if (!isMongoConnected()) {
    return historyStore.posts.filter(p => p.status === 'POSTED').slice(0, limit);
  }
  try {
    return await PostModel.find({ status: 'POSTED' }).sort({ postedAt: -1, createdAt: -1 }).limit(limit).lean();
  } catch {
    return historyStore.posts.filter(p => p.status === 'POSTED').slice(0, limit);
  }
}

export async function getPendingPostsFromDB(limit = 10) {
  if (!isMongoConnected()) {
    return historyStore.posts.filter(p => p.status === 'PENDING').slice(0, limit);
  }
  try {
    return await PostModel.find({ status: 'PENDING' }).sort({ createdAt: -1 }).limit(limit).lean();
  } catch {
    return historyStore.posts.filter(p => p.status === 'PENDING').slice(0, limit);
  }
}

export async function getUsedTopicsFromDB(limit = 200) {
  const localTopics = historyStore.getUsedTopics();
  if (!isMongoConnected()) return localTopics.slice(0, limit);

  try {
    const docs = await PostModel.find({}).sort({ createdAt: -1 }).limit(limit).select('topic originalTopic').lean();
    const merged = new Set(localTopics);
    for (const d of docs) {
      if (d.originalTopic) merged.add(d.originalTopic);
      else if (d.topic) merged.add(d.topic);
    }
    return Array.from(merged).slice(0, limit);
  } catch {
    return localTopics.slice(0, limit);
  }
}

export async function getPostStatsFromDB() {
  const localStats = historyStore.getStats();
  if (!isMongoConnected()) {
    return {
      source: 'local',
      totalPosts: localStats.totalRecorded,
      postedCount: localStats.postedCount,
      excludedCount: localStats.excludedCount,
      uniqueTopics: localStats.uniqueTopics
    };
  }
  try {
    const [totalPosts, postedCount, excludedCount, pendingCount] = await Promise.all([
      PostModel.countDocuments({}),
      PostModel.countDocuments({ status: 'POSTED' }),
      PostModel.countDocuments({ $or: [{ status: 'EXCLUDED' }, { excludedPermanently: true }] }),
      PostModel.countDocuments({ status: 'PENDING' })
    ]);
    return {
      source: 'mongodb',
      totalPosts,
      postedCount,
      excludedCount,
      pendingCount,
      uniqueTopics: localStats.uniqueTopics
    };
  } catch {
    return {
      source: 'local',
      totalPosts: localStats.totalRecorded,
      postedCount: localStats.postedCount,
      excludedCount: localStats.excludedCount,
      uniqueTopics: localStats.uniqueTopics
    };
  }
}
