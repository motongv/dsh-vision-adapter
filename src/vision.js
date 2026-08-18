// 视觉描述 + 凭据读取。
// 读取 API Key（环境变量优先，其次 ~/.dsh/.credentials.yaml），
// 并调用 OpenAI 兼容的视觉模型描述图片（带内容哈希缓存 + 429 退避重试）。

import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';

const PROMPT_ZH =
  '请详细、客观地描述这张图片的全部内容，包括：主体与场景、人物或物体、' +
  '文字（如有请逐字转录）、颜色与布局。' +
  '若是表格/图表/界面/代码截图，请结构化地完整描述。请用中文回答。';

const PROMPT_EN =
  'Describe this image in detail and objectively: subjects and scene, people or objects, ' +
  'any visible text (transcribe it verbatim), colors and layout. ' +
  'For tables, charts, UI, or code screenshots, structure the description completely. Answer in English.';

/** 按输出语言选择描述提示词。 */
export function describePrompt(language) {
  return language === 'en' ? PROMPT_EN : PROMPT_ZH;
}

export function dshHome() {
  const override = process.env.DSH_HOME;
  return override && override.trim() ? override : join(homedir(), '.dsh');
}

/** 读取凭据：环境变量优先，其次 ~/.dsh/.credentials.yaml 的扁平 YAML。 */
export function readKey(name) {
  if (process.env[name]) return process.env[name];
  try {
    const raw = readFileSync(join(dshHome(), '.credentials.yaml'), 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z0-9_.-]+)\s*:\s*(.*?)\s*$/);
      if (!m || m[1] !== name) continue;
      let value = m[2];
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      return value;
    }
  } catch {
    /* no credentials file */
  }
  return '';
}

const CREDENTIAL_REF_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** 判断一个字符串是「凭据引用名」（如 DSH_VISION_API_KEY）还是明文 key。 */
export function isCredentialRef(value) {
  return typeof value === 'string' && CREDENTIAL_REF_PATTERN.test(value);
}

/**
 * 解析视觉 API Key：引用名 → 从环境/凭据文件读取；否则当作明文 key 直接使用。
 * @param {string} apiKey
 * @returns {string}
 */
export function resolveApiKey(apiKey) {
  if (!apiKey) return '';
  if (isCredentialRef(apiKey)) return readKey(apiKey);
  return apiKey;
}

const descCache = new Map();

function cacheKey(dataUri) {
  return createHash('sha256').update(String(dataUri)).digest('hex');
}

/**
 * 描述一张图片（data URI），带缓存与 429 退避重试。
 * @param {object} config 插件配置（visionBaseUrl / visionModel / visionApiKey / visionTimeoutMs）
 * @param {string} dataUri `data:<mime>;base64,...`
 * @returns {Promise<string>}
 */
export async function describeImage(config, dataUri, apiKeyOverride) {
  const key = cacheKey(dataUri);
  if (descCache.has(key)) return descCache.get(key);

  const apiKey = apiKeyOverride || resolveApiKey(config.visionApiKey);
  if (!apiKey) {
    throw new Error(`缺少视觉模型 API Key（${config.visionApiKey}）：请在「设置 → 视觉」里填写，或写入 ~/.dsh/.credentials.yaml`);
  }

  let lastError;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const desc = await callVision(config, apiKey, dataUri);
      descCache.set(key, desc);
      return desc;
    } catch (error) {
      lastError = error;
      const msg = String(error?.message || error);
      if (!/429|rate.?limit|concurrency/i.test(msg) || attempt === 3) break;
      await new Promise((resolve) => setTimeout(resolve, 1500 * (attempt + 1)));
    }
  }
  throw lastError;
}

async function callVision(config, apiKey, dataUri) {
  const base = String(config.visionBaseUrl || 'https://api.moonshot.cn/v1').replace(/\/+$/, '');
  const model = config.visionModel || 'kimi-k3';
  const body = {
    model,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image_url', image_url: { url: dataUri } },
          { type: 'text', text: describePrompt(config.language) },
        ],
      },
    ],
  };

  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(Number(config.visionTimeoutMs || 60000)),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`vision API ${res.status} ${res.statusText}: ${detail.slice(0, 300)}`);
  }

  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content.map((part) => (typeof part === 'string' ? part : part?.text || '')).join('');
  }
  throw new Error(`vision API 返回了无法识别的结构: ${JSON.stringify(data).slice(0, 300)}`);
}
