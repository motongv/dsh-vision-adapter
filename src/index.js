// dsh-vision-adapter：给 DeepSeek Harness 加视觉能力的插件。
// 为每个视觉厂商（Kimi/智谱/通义千问/OpenAI/Gemini/豆包…）各起一个进程内桥，
// 并（经 cordis.patch.yml）各注册一个 llm-pi-ai 提供方——接口地址和模型名已预设好，
// 用户在「设置 → 模型」里只需填对应厂商的 API Key。
// 安装：dsh plugin --profile web add dsh-vision-adapter

import z from '@deepseek-ai/schemastery';
import { startBridgeServer } from './bridge-server.js';

export const name = 'dsh-vision-adapter';
export const inject = [];

export const Config = z.object({
  host: z.string().default('127.0.0.1'),
  visionTimeoutMs: z.number().default(60000),
  deepseekBaseUrl: z.string().default('https://api.deepseek.com'),
  deepseekApiKey: z.string().default('DEEPSEEK_API_KEY'),
  deepseekModel: z.string().default('deepseek-v4-pro'),
  presets: z.dict(
    z.object({
      port: z.number(),
      visionBaseUrl: z.string(),
      visionModel: z.string(),
      visionApiKey: z.string(),
    })
  ).default({}),
});

export function apply(ctx, config) {
  const servers = [];
  for (const preset of Object.values(config.presets ?? {})) {
    const server = startBridgeServer({
      host: config.host,
      visionTimeoutMs: config.visionTimeoutMs,
      deepseekBaseUrl: config.deepseekBaseUrl,
      deepseekApiKey: config.deepseekApiKey,
      deepseekModel: config.deepseekModel,
      port: preset.port,
      visionBaseUrl: preset.visionBaseUrl,
      visionModel: preset.visionModel,
      visionApiKey: preset.visionApiKey,
      models: [],
    });
    servers.push(server);
  }
  ctx.effect(() => () => {
    for (const server of servers) server.close();
  }, 'dsh-vision-adapter.bridges');
}
