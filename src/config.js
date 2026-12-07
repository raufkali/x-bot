import dns from 'node:dns';
import fs from 'node:fs';
import dotenv from 'dotenv';

// Ensure Node network fetches prioritize IPv4 on systems without IPv6 routing
try {
  dns.setDefaultResultOrder('ipv4first');
} catch (e) {
  // Ignore on older runtimes where not supported
}

// Load standard .env first, then .env.add1 if it exists
dotenv.config();
if (fs.existsSync('.env.add1')) {
  dotenv.config({ path: '.env.add1', override: false });
}

export const config = {
  // AI Engine API Keys & Settings
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
  cloudflareAccountId: process.env.CLOUDFLARE_ACCOUNT_ID || '',
  cloudflareApiToken: process.env.CLOUDFLARE_API_TOKEN || '',
  cloudflareAiModel: process.env.CLOUDFLARE_AI_MODEL || '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
  cloudflareEmbeddingModel: process.env.CLOUDFLARE_EMBEDDING_MODEL || '@cf/baai/bge-base-en-v1.5',
  cloudflareFallbackModels: process.env.CLOUDFLARE_FALLBACK_MODELS
    ? process.env.CLOUDFLARE_FALLBACK_MODELS.split(',').map(s => s.trim()).filter(Boolean)
    : [
        '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
        '@cf/qwen/qwen3-30b-a3b-fp8',
        '@cf/meta/llama-3.1-8b-instruct'
      ],
  grokMode: process.env.GROK_MODE || 'auto',
  grokUrl: process.env.GROK_URL || 'https://grok.com',
  chromeCdpUrl: process.env.CHROME_CDP_URL || '',
  browserExecutablePath: process.env.BROWSER_EXECUTABLE_PATH || '',
  browserHeadless: String(process.env.BROWSER_HEADLESS || 'true').toLowerCase() === 'true',
  browserTimeoutMs: Number(process.env.BROWSER_TIMEOUT_MS || 45000),
  defaultTone: process.env.DEFAULT_TONE || 'Informative',
  defaultAudience: process.env.DEFAULT_AUDIENCE || 'General Public',
  maxTwitterChars: 280,
  appName: 'X_BOT',
  appVersion: '2.0.0',

  // Meta WhatsApp Cloud API Settings
  whatsappAppId: process.env.WHATSAPP_APP_ID || '',
  whatsappToken: process.env.WHATSAPP_TOKEN || '',
  whatsappPhoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID || '',
  whatsappBusinessAccountId: process.env.WHATSAPP_BUSINESS_ACCOUNT_ID || '',
  ownerPhoneNumber: process.env.OWNER_PHONE_NUMBER ? String(process.env.OWNER_PHONE_NUMBER).replace(/[^0-9]/g, '') : '',
  webhookVerifyToken: process.env.WEBHOOK_VERIFY_TOKEN || 'xbot_verify_token_2026',
  serverPort: Number(process.env.PORT || 3000),
  graphApiVersion: process.env.GRAPH_API_VERSION || 'v25.0',
  whatsappTemplateName: process.env.WHATSAPP_TEMPLATE_NAME || '3p_direct_integration_test_template',
  whatsappTemplateLang: process.env.WHATSAPP_TEMPLATE_LANG || 'en_US',

  // Automated Post Scheduling Settings (9:00 AM, 2:00 PM, 8:00 PM)
  scheduleTime: process.env.POST_SCHEDULE_TIME || process.env.DAILY_POST_TIME || '09:00', // Primary / fallback HH:MM
  scheduleTimes: process.env.POST_SCHEDULE_TIMES
    ? process.env.POST_SCHEDULE_TIMES.split(',').map(s => s.trim())
    : ['09:00', '14:00', '20:00'],
  scheduleTimezone: process.env.SCHEDULE_TIMEZONE || 'Asia/Kolkata',
  scheduleEnabled: String(process.env.SCHEDULE_ENABLED || 'true').toLowerCase() === 'true',

  // MongoDB Atlas Database (Set via MONGODB_URI in .env or Render dashboard)
  mongoUri: process.env.MONGODB_URI || '',

  // X (Twitter) Developer API & OAuth 2.0 Settings
  xApiKey: process.env.X_API_KEY || '',
  xApiSecret: process.env.X_API_SECRET || '',
  xBearerToken: process.env.X_BEARER_TOKEN || '',
  xClientId: process.env.X_CLIENT_ID || '',
  xClientSecret: process.env.X_CLIENT_SECRET || '',
  xCallbackUrl: process.env.X_CALLBACK_URL || `http://localhost:${Number(process.env.PORT || 3000)}/auth/x/callback`,

  // India Editorial Publication Settings (Configurable)
  qualityScoreThreshold: Number(process.env.EDITORIAL_QUALITY_THRESHOLD || 85),
  eventCooldownDays: Number(process.env.EVENT_COOLDOWN_DAYS || 30),
  maxGenerationRetries: Number(process.env.MAX_GENERATION_RETRIES || 2),
  postLengthMode: process.env.POST_LENGTH_MODE || 'DYNAMIC',
  duplicateThresholds: {
    paragraphSimilarity: Number(process.env.DUPLICATE_PARAGRAPH_THRESHOLD || 0.52),
    semanticSimilarity: Number(process.env.DUPLICATE_SEMANTIC_THRESHOLD || 0.82)
  },
  editorialFormatWeights: {
    BREAKING_NEWS: Number(process.env.FORMAT_WEIGHT_BREAKING_NEWS || 25),
    EVERGREEN_EXPLAINER: Number(process.env.FORMAT_WEIGHT_EVERGREEN || 20),
    RESEARCH_ANALYSIS: Number(process.env.FORMAT_WEIGHT_RESEARCH || 15),
    UNDERRATED_REGIONAL: Number(process.env.FORMAT_WEIGHT_REGIONAL || 15),
    HISTORICAL_CONTEXT: Number(process.env.FORMAT_WEIGHT_HISTORICAL || 10),
    ACHIEVEMENTS_INNOVATIONS: Number(process.env.FORMAT_WEIGHT_ACHIEVEMENTS || 10),
    INTERESTING_FACTS: Number(process.env.FORMAT_WEIGHT_FACTS || 5)
  },

  // Content Generation Profile
  englishLevel: 'Independent, Research-Driven India Digital Publication (Clear, Evidence-Based English)',
  contentThemes: 'Politics & Governance, Law & Justice, Economy & Finance, Society & Everyday Life, Education & Youth, Science & Technology, Infrastructure & Development, Healthcare & Environment, International Relations, History & Culture, Achievements & Innovation, Interesting & Underrated Stories'
};
