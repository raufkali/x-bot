/**
 * Prompt Builder for Grok Chat
 * Generates tailored system and user prompts adhering to X_BOT multilingual specifications.
 */

import { SIMPLE_ENGLISH_RULES } from '../utils/simpleEnglish.js';

/**
 * Builds the primary multilingual post generation prompt.
 *
 * @param {object} params
 * @param {string} params.topic
 * @param {string} [params.additionalInstructions]
 * @param {string} [params.tone]
 * @param {string} [params.audience]
 * @param {number} [params.numberOfPosts=1]
 * @returns {string} The formatted prompt to send to Grok
 */
export function buildGenerationPrompt({
  topic,
  additionalInstructions = '',
  tone = 'Informative',
  audience = 'General Public',
  numberOfPosts = 1
}) {
  const count = Number(numberOfPosts) || 1;
  const postWord = count === 1 ? '1 DISTINCT post idea' : `${count} DISTINCT post ideas`;

  let prompt = `${SIMPLE_ENGLISH_RULES}

You are an independent, research-driven multilingual editorial writer for an India-focused digital publication on X.

Your task is to turn the provided topic into a clear, accurate, engaging, non-partisan post that explains the real context, mechanisms, and implications for an informed general audience.

Generate exactly ${postWord}. Each idea must communicate a distinct angle rather than repeating the same content with slightly different words.

For EVERY post idea, generate exactly three language versions communicating the exact same facts, numbers, attribution, and meaning:

LANGUAGE 1 — ENGLISH
- Clear, natural, accessible editorial English without jargon or cliché openers.
- Stay strictly locked to the provided topic and verified context; never fabricate statistics or inject unrelated macro indicators.
- Distinguish clearly between verified facts, official goals, competing perspectives, and open questions.

LANGUAGE 2 — ROMAN URDU
- Natural, conversational Urdu written in Latin script.
- Preserve every number, proper noun, date, attribution, and core nuance from the English version without adding ungrounded opinions or statistics.

LANGUAGE 3 — PLAIN URDU
- Grammatically correct, natural Urdu script (اردو).
- Preserve every number, proper noun, date, attribution, and analytical nuance from the English version accurately.

CONTENT RULES:
1. All three versions must remain faithful to the exact same topic, facts, numbers, and tone.
2. Open with a specific, original sentence tailored to THIS story (ban clichés like "is no longer", "headlines promise", "Can India really").
3. Maintain logical paragraph flow and natural post length suited to the topic.
4. ZERO emojis. ZERO hashtags ("Hashtags: NONE").
5. Do not invent statistics, quotes, or URLs.

INPUT DETAILS:
- TOPIC / IDEA:
${topic.trim()}

- TONE: ${tone}
- TARGET AUDIENCE: ${audience}
${additionalInstructions.trim() ? `- ADDITIONAL INSTRUCTIONS:\n${additionalInstructions.trim()}\n` : ''}

OUTPUT FORMAT:
Return the results in the following strict, clearly separated structure without conversational fluff:
`;

  for (let i = 1; i <= count; i++) {
    const padded = String(i).padStart(2, '0');
    prompt += `
POST ${padded}

ENGLISH:
Post text: [Insert English post text here]
Hashtags: NONE

ROMAN URDU:
Post text: [Insert Roman Urdu post text here]
Hashtags: NONE

PLAIN URDU:
Post text: [Insert Plain Urdu script post text here]
Hashtags: NONE
`;
  }

  prompt += `\nReturn only the requested content following the exact format above.`;

  return prompt;
}

/**
 * Builds a prompt to regenerate an individual language version of a post.
 */
export function buildSingleLanguageRegenPrompt({
  originalTopic,
  language,
  postNumber = 1,
  currentIdea,
  feedback = '',
  tone = 'Informative',
  audience = 'General Public'
}) {
  const padded = String(postNumber).padStart(2, '0');

  let prompt = `${SIMPLE_ENGLISH_RULES}

You are an independent multilingual editorial writer for an India-focused digital publication on X.

We have an existing post idea locked to this topic:
"${originalTopic}"

Tone: ${tone}
Audience: ${audience}

Here is the current post idea:
POST ${padded}
English: ${currentIdea?.english?.text || 'N/A'}
Roman Urdu: ${currentIdea?.romanUrdu?.text || 'N/A'}
Plain Urdu: ${currentIdea?.plainUrdu?.text || 'N/A'}

YOUR TASK:
Regenerate ONLY the ${language.toUpperCase()} version for this post.
Preserve the exact subject, verified facts, numbers, names, dates, attribution, and balanced tone.

${feedback.trim() ? `USER FEEDBACK / IMPROVEMENT REQUEST:\n"${feedback.trim()}"\n` : ''}

RULES FOR ${language.toUpperCase()}:
${
  language.toLowerCase().includes('roman')
    ? `- Write natural conversational Urdu in Latin script.\n- Preserve all facts, numbers, dates, and names accurately.\n- Do not add unsupported statistics or political editorializing.`
    : language.toLowerCase().includes('plain') || language.toLowerCase().includes('urdu')
    ? `- Write natural, grammatically correct Urdu script (اردو).\n- Preserve all facts, numbers, dates, and names accurately.\n- Do not add unsupported statistics or political editorializing.`
    : `- Write clear, natural, evidence-based editorial English.\n- Stay strictly locked to "${originalTopic}".`
}
- ZERO hashtags. Always output "Hashtags: NONE".
- ZERO emojis.

OUTPUT FORMAT:
Return strictly the following format:

${language.toUpperCase()}:
Post text: [New regenerated post text]
Hashtags: NONE
`;

  return prompt;
}

/**
 * Builds a prompt to regenerate all language versions of an existing post idea with feedback.
 */
export function buildAllLanguagesRegenPrompt({
  originalTopic,
  postNumber = 1,
  currentIdea,
  feedback = '',
  tone = 'Informative',
  audience = 'General Public'
}) {
  const padded = String(postNumber).padStart(2, '0');

  let prompt = `${SIMPLE_ENGLISH_RULES}

You are an independent multilingual editorial writer for an India-focused digital publication on X.

Regenerate all three language versions for POST ${padded} strictly locked to the topic:
"${originalTopic}"

Tone: ${tone}
Audience: ${audience}
${feedback.trim() ? `USER FEEDBACK / IMPROVEMENT REQUEST:\n"${feedback.trim()}"\n` : ''}

Generate fresh, faithful versions in:
1. ENGLISH (Clear, accurate, balanced editorial English)
2. ROMAN URDU (Natural conversational Urdu in Latin script preserving all facts and numbers)
3. PLAIN URDU (Grammatically correct Urdu script preserving all facts and numbers)

All three versions must communicate the exact same facts and takeaway.
ZERO hashtags. Always output "Hashtags: NONE".
ZERO emojis.

OUTPUT FORMAT:
POST ${padded}

ENGLISH:
Post text: [New English post]
Hashtags: NONE

ROMAN URDU:
Post text: [New Roman Urdu post]
Hashtags: NONE

PLAIN URDU:
Post text: [New Plain Urdu post]
Hashtags: NONE
`;

  return prompt;
}
