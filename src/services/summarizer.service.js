const env = require('../config/env');
const AppError = require('../utils/AppError');

const MAX_MOCK_LENGTH = 150;
const REQUEST_TIMEOUT_MS = 10_000;
const OPENAI_CHAT_COMPLETIONS_URL = 'https://api.openai.com/v1/chat/completions';

function mockSummarize(text) {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) {
    return '';
  }

  const firstSentenceMatch = normalized.match(/^[^.!?]+[.!?]/);
  const candidate = firstSentenceMatch ? firstSentenceMatch[0] : normalized;

  if (candidate.length <= MAX_MOCK_LENGTH) {
    return candidate;
  }

  return `${candidate.slice(0, MAX_MOCK_LENGTH - 3).trimEnd()}...`;
}

async function openAiSummarize(text) {
  let response;

  try {
    response = await fetch(OPENAI_CHAT_COMPLETIONS_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.aiApiKey}`,
      },
      body: JSON.stringify({
        model: env.aiModel,
        messages: [
          {
            role: 'system',
            content: 'Summarize the following note in one or two concise sentences.',
          },
          {
            role: 'user',
            content: text,
          },
        ],
        max_tokens: 120,
      }),
      // Abort slow upstream requests so a hung provider never ties up the server
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (err) {
    console.error('AI provider request failed:', err.name || err.message);
    throw new AppError(502, 'AI_PROVIDER_ERROR', 'Failed to generate summary');
  }

  if (!response.ok) {
    console.error(`AI provider returned HTTP ${response.status}`);
    throw new AppError(502, 'AI_PROVIDER_ERROR', 'Failed to generate summary');
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw new AppError(502, 'AI_PROVIDER_ERROR', 'Failed to generate summary');
  }

  const summary = data?.choices?.[0]?.message?.content?.trim();
  if (!summary) {
    throw new AppError(502, 'AI_PROVIDER_ERROR', 'Failed to generate summary');
  }

  return summary;
}

async function summarize(text) {
  if (env.aiProvider === 'mock') {
    return mockSummarize(text);
  }

  if (env.aiProvider === 'openai') {
    return openAiSummarize(text);
  }

  throw new AppError(502, 'AI_PROVIDER_ERROR', 'Unsupported AI provider configuration');
}

module.exports = {
  summarize,
};
