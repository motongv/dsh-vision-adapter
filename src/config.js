// dsh-vision-adapter 配置：视觉厂商预设 + 设置 schema + 解析。
// 用户只选厂商、填 API Key；服务地址/模型按预设自动填好，也可手动改。

import z from '@deepseek-ai/schemastery';
import { settingsNamespace } from '@deepseek-ai/dsh-settings';

/** 本插件拥有的 settings 命名空间。 */
export const NS = settingsNamespace('dsh-vision-adapter');

/** 视觉厂商预设（OpenAI 兼容 chat/completions）。 */
export const PROVIDERS = {
  kimi: {
    id: 'kimi',
    label: 'Kimi（月之暗面）',
    short: 'Kimi',
    baseUrl: 'https://api.moonshot.cn/v1',
    model: 'kimi-k3',
    apiKey: 'VISION_API_KEY',
  },
  zhipu: {
    id: 'zhipu',
    label: '智谱 GLM',
    short: '智谱',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    model: 'glm-4v-flash',
    apiKey: 'ZHIPU_API_KEY',
  },
  qwen: {
    id: 'qwen',
    label: '通义千问',
    short: '通义千问',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-vl-plus',
    apiKey: 'DASHSCOPE_API_KEY',
  },
  openai: {
    id: 'openai',
    label: 'OpenAI',
    short: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    apiKey: 'OPENAI_API_KEY',
  },
  gemini: {
    id: 'gemini',
    label: 'Google Gemini',
    short: 'Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-2.0-flash',
    apiKey: 'GEMINI_API_KEY',
  },
  doubao: {
    id: 'doubao',
    label: '豆包（火山方舟）',
    short: '豆包',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    model: 'doubao-1.5-vision-pro',
    apiKey: 'ARK_API_KEY',
  },
  minimax: {
    id: 'minimax',
    label: 'MiniMax（海螺）',
    short: 'MiniMax',
    baseUrl: 'https://api.minimax.chat/v1',
    model: 'MiniMax-VL-01',
    apiKey: 'MINIMAX_API_KEY',
  },
  stepfun: {
    id: 'stepfun',
    label: '阶跃星辰',
    short: '阶跃星辰',
    baseUrl: 'https://api.stepfun.com/v1',
    model: 'step-1v',
    apiKey: 'STEPFUN_API_KEY',
  },
};

/** 下拉列表用的有序预设。 */
export const PROVIDER_LIST = Object.values(PROVIDERS);

/** 取某厂商预设；未知值回退到 Kimi。 */
export function presetOf(provider) {
  return PROVIDERS[provider] ?? PROVIDERS.kimi;
}

/** 设置 schema；「空则用预设」的字段默认留空，由 resolveConfig 补齐。 */
export const Config = z.object({
  provider: z.string().default('kimi'),
  baseUrl: z.string().default(''),
  model: z.string().default(''),
  apiKey: z.string().default(''),
  language: z.union(['zh', 'en']).default('zh'),
  host: z.string().default('127.0.0.1'),
  bridgePort: z.number().default(10102),
  visionTimeoutMs: z.number().default(60000),
  deepseekBaseUrl: z.string().default('https://api.deepseek.com'),
  deepseekModel: z.string().default('deepseek-v4-pro'),
  deepseekApiKey: z.string().default('DEEPSEEK_API_KEY'),
});

/**
 * 解析出真正可用的配置：把「空则用预设」的字段补齐，并做基础清洗。
 * @param {object} value 已解析的设置值（schema 默认已填）。
 * @returns {object} 含 baseUrl/model/apiKey 等有效字段。
 */
export function resolveConfig(value = {}) {
  const preset = presetOf(value.provider);
  const baseUrl = String(value.baseUrl || preset.baseUrl).trim().replace(/\/+$/, '');
  const model = String(value.model || preset.model).trim();
  const apiKey = String(value.apiKey || preset.apiKey).trim();
  const deepseekBaseUrl = String(value.deepseekBaseUrl || 'https://api.deepseek.com').trim().replace(/\/+$/, '');
  return {
    provider: value.provider || 'kimi',
    baseUrl,
    model,
    apiKey,
    language: value.language === 'en' ? 'en' : 'zh',
    host: value.host || '127.0.0.1',
    bridgePort: Number(value.bridgePort || 10102),
    visionTimeoutMs: Number(value.visionTimeoutMs || 60000),
    deepseekBaseUrl,
    deepseekModel: String(value.deepseekModel || 'deepseek-v4-pro').trim(),
    deepseekApiKey: String(value.deepseekApiKey || 'DEEPSEEK_API_KEY').trim(),
  };
}

/** 聊天模型下拉里显示的模型名。 */
export function displayNameOf(value) {
  const preset = presetOf(value.provider);
  return `DeepSeek 视觉（${preset.short}）`;
}
