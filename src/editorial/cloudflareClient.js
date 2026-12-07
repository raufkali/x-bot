/**
 * Resilient Cloudflare Workers AI Client (Chat + Embeddings)
 *
 * Fixes `text.match is not a function` permanently by normalizing every possible
 * Cloudflare Workers AI response format (plain text, nested result.response objects,
 * OpenAI-compatible choices arrays, markdown-fenced JSON, raw JSON strings, or
 * invalid/empty responses). Supports configurable models, stage-specific parameters,
 * bounded exponential backoff retries, fallback model chains, and embedding calls.
 */

import { config } from '../config.js';

/**
 * Safely normalizes any raw Cloudflare / LLM payload into a parsed JSON object
 * or plain text envelope without ever calling `.match()` on a non-string value.
 *
 * @param {any} payload
 * @param {{ expectJson?: boolean, providerName?: string }} [options]
 * @returns {{ data: object|null, rawText: string, format: string }}
 */
export function normalizeCloudflareResponse(payload, options = {}) {
  const { expectJson = true, providerName = 'CloudflareAI' } = options;

  if (payload === null || payload === undefined) {
    throw new Error(`[${providerName}] Empty or null response payload`);
  }

  // Unwrap Cloudflare envelope `{ success, result, errors }` if passed whole
  let inner = payload;
  if (typeof payload === 'object' && !Array.isArray(payload)) {
    if (payload.success === false && Array.isArray(payload.errors) && payload.errors.length > 0) {
      const msg = payload.errors[0]?.message || JSON.stringify(payload.errors[0]);
      throw new Error(`[${providerName}] API error: ${msg}`);
    }
    if ('result' in payload && payload.result !== undefined) {
      inner = payload.result;
    }
  }

  // Extract content from OpenAI-style choices or Workers AI result.response
  if (typeof inner === 'object' && inner !== null && !Array.isArray(inner)) {
    if (Array.isArray(inner.choices) && inner.choices.length > 0) {
      const msgContent = inner.choices[0]?.message?.content;
      if (msgContent !== undefined && msgContent !== null) {
        inner = msgContent;
      }
    } else if ('response' in inner && inner.response !== undefined && inner.response !== null) {
      inner = inner.response;
    }
  }

  // Handle array of content parts (e.g., [{ type: 'text', text: '...' }])
  if (Array.isArray(inner)) {
    const joined = inner
      .map(part => {
        if (typeof part === 'string') return part;
        if (part && typeof part === 'object') return part.text || part.content || '';
        return '';
      })
      .filter(Boolean)
      .join('\n')
      .trim();
    inner = joined;
  }

  // Case 1: Already a structured JS object (common when Workers AI returns JSON directly in result.response)
  if (typeof inner === 'object' && inner !== null) {
    return {
      data: inner,
      rawText: JSON.stringify(inner),
      format: 'object'
    };
  }

  // Reject non-string primitives (number, boolean, symbol) cleanly instead of crashing on `.match`
  if (typeof inner !== 'string') {
    throw new Error(`[${providerName}] Unsupported response content type: ${typeof inner}`);
  }

  const text = inner.trim();
  if (!text) {
    throw new Error(`[${providerName}] Empty string response`);
  }

  if (!expectJson) {
    return { data: { text }, rawText: text, format: 'text' };
  }

  // Case 2: Try direct JSON parse first
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === 'object') {
      return { data: parsed, rawText: text, format: 'json_string' };
    }
  } catch {
    // proceed to fenced / embedded extraction
  }

  // Case 3: Markdown code-fenced JSON (` ```json ... ``` `)
  const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidateSlice = fenceMatch ? fenceMatch[1].trim() : text;

  const extractedObj = extractBalancedJsonObject(candidateSlice) || extractBalancedJsonObject(text);
  if (extractedObj) {
    const parsed = parseResilientJson(extractedObj);
    if (parsed && typeof parsed === 'object') {
      return {
        data: parsed,
        rawText: text,
        format: fenceMatch ? 'markdown_json' : 'embedded_json'
      };
    }
  }

  // Case 4: Plain text fallback when no JSON object was emitted
  if (text.length >= 15) {
    return {
      data: { text, post: text },
      rawText: text,
      format: 'plain_text_fallback'
    };
  }

  throw new Error(`[${providerName}] Response did not contain valid JSON or usable text`);
}

function extractBalancedJsonObject(str) {
  if (typeof str !== 'string') return null;
  const start = str.indexOf('{');
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < str.length; i++) {
    const ch = str[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        return str.slice(start, i + 1);
      }
    }
  }

  // Fallback to greedy brace span if truncated slightly
  const lastBrace = str.lastIndexOf('}');
  if (lastBrace > start) {
    return str.slice(start, lastBrace + 1);
  }
  return null;
}

function parseResilientJson(jsonStr) {
  try {
    return JSON.parse(jsonStr);
  } catch {
    // Sanitize raw newlines/tabs inside double-quoted JSON strings & strip trailing commas
    try {
      const sanitized = jsonStr
        .replace(/"(?:[^"\\]|\\.)*"/gs, (m) =>
          m.replace(/\r/g, '').replace(/\n/g, '\\n').replace(/\t/g, '\\t')
        )
        .replace(/,\s*([}\]])/g, '$1');
      return JSON.parse(sanitized);
    } catch {
      // Targeted key extraction for common structured post fields
      const extractField = (key) => {
        const re = new RegExp(`"${key}"\\s*:\\s*"([^"\\\\]*(?:\\\\.[^"\\\\]*)*)"`, 'i');
        const m = jsonStr.match(re);
        return m ? m[1].replace(/\\n/g, '\n').replace(/\\"/g, '"').trim() : '';
      };
      const post = extractField('post') || extractField('text');
      const topic = extractField('topic');
      if (post) {
        return {
          topic: topic || '',
          post,
          text: post,
          hook: extractField('hook'),
          conclusion: extractField('conclusion'),
          angle: extractField('angle'),
          coreMessage: extractField('coreMessage'),
          writingPattern: extractField('writingPattern')
        };
      }
      return null;
    }
  }
}

export function getCloudflareCredentials() {
  const accountId = (process.env.CLOUDFLARE_ACCOUNT_ID || config.cloudflareAccountId || '').trim();
  const apiToken = (process.env.CLOUDFLARE_API_TOKEN || config.cloudflareApiToken || '').trim();
  return { accountId, apiToken, isConfigured: Boolean(accountId && apiToken) };
}

/**
 * Calls Cloudflare Workers AI chat completion with bounded exponential backoff,
 * configurable fallback models, stage-specific temperature/max_tokens, and safe response normalization.
 */
export async function callCloudflareChat({
  prompt,
  systemPrompt = '',
  model = null,
  fallbackModels = null,
  temperature = 0.55,
  maxTokens = 1100,
  retries = 2,
  timeoutMs = 25000,
  expectJson = true,
  stage = 'generation'
}) {
  const { accountId, apiToken, isConfigured } = getCloudflareCredentials();
  if (!isConfigured) {
    throw new Error('Cloudflare AI credentials not configured (CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN)');
  }

  const configuredFallbacks = Array.isArray(fallbackModels)
    ? fallbackModels
    : (config.cloudflareFallbackModels || [
        '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
        '@cf/qwen/qwen3-30b-a3b-fp8',
        '@cf/meta/llama-3.1-8b-instruct'
      ]);

  const candidateModels = Array.from(new Set([
    model,
    process.env.CLOUDFLARE_AI_MODEL,
    config.cloudflareAiModel,
    ...configuredFallbacks
  ].filter(Boolean)));

  let lastError = null;
  const maxAttemptsPerModel = Math.max(1, Math.min(3, retries));

  for (const targetModel of candidateModels) {
    for (let attempt = 0; attempt < maxAttemptsPerModel; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const messages = [];
        if (systemPrompt) {
          messages.push({ role: 'system', content: systemPrompt });
        }
        messages.push({ role: 'user', content: prompt });

        const response = await fetch(
          `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${targetModel}`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${apiToken}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              max_tokens: maxTokens,
              temperature,
              messages
            }),
            signal: controller.signal
          }
        );

        clearTimeout(timer);

        if (!response.ok) {
          const errText = await response.text().catch(() => '');
          const err = new Error(`Cloudflare AI (${targetModel}) HTTP ${response.status}: ${errText.slice(0, 160)}`);
          err.statusCode = response.status;
          // Do not retry auth errors across retries or models
          if (response.status === 401 || response.status === 403) {
            throw Object.assign(err, { fatalAuth: true });
          }
          throw err;
        }

        const json = await response.json();
        const normalized = normalizeCloudflareResponse(json, { expectJson, providerName: `CloudflareAI:${stage}` });

        console.log(`[CloudflareAI] stage=${stage} model=${targetModel} format=${normalized.format} attempt=${attempt + 1}`);
        return {
          ...normalized,
          model: targetModel
        };
      } catch (err) {
        clearTimeout(timer);
        lastError = err;
        if (err?.fatalAuth) {
          throw err;
        }
        console.warn(`[CloudflareAI] stage=${stage} model=${targetModel} attempt=${attempt + 1} failed: ${err.message}`);
        if (attempt + 1 < maxAttemptsPerModel) {
          const backoffMs = 350 * Math.pow(2, attempt);
          await new Promise(r => setTimeout(r, backoffMs));
        }
      }
    }
  }

  throw lastError || new Error('All Cloudflare AI models failed');
}

/**
 * Generates a semantic embedding vector via Cloudflare Workers AI embedding model
 * when configured; returns null gracefully if credentials are missing or call fails.
 */
export async function getCloudflareEmbedding(text, options = {}) {
  const clean = String(text || '').trim().slice(0, 1800);
  if (!clean) return null;

  const { accountId, apiToken, isConfigured } = getCloudflareCredentials();
  if (!isConfigured) return null;

  const embeddingModel =
    options.model ||
    process.env.CLOUDFLARE_EMBEDDING_MODEL ||
    config.cloudflareEmbeddingModel ||
    '@cf/baai/bge-base-en-v1.5';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs || 8000);

  try {
    const response = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${embeddingModel}`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ text: [clean] }),
        signal: controller.signal
      }
    );
    clearTimeout(timer);
    if (!response.ok) return null;

    const json = await response.json();
    const vector =
      json?.result?.data?.[0] ||
      json?.result?.embedding ||
      (Array.isArray(json?.result) && typeof json.result[0] === 'number' ? json.result : null);

    if (Array.isArray(vector) && vector.length > 0 && typeof vector[0] === 'number') {
      return vector;
    }
    return null;
  } catch {
    clearTimeout(timer);
    return null;
  }
}
