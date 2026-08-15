// dsh-vision-adapter：给 DeepSeek Harness 加视觉能力的插件。
// 为每个视觉厂商各起一个进程内桥，并把对应的 llm-pi-ai 提供方「增量合并」进 settings
// （不覆盖其它插件/用户已存在的提供方），用户在「设置 → 模型」里只需填对应 API Key。
// 安装：dsh plugin --profile web add dsh-vision-adapter

import z from '@deepseek-ai/schemastery';
import { startBridgeServer } from './bridge-server.js';

export const name = 'dsh-vision-adapter';
export const inject = [];

const presetSchema = z.object({
  port: z.number(),
  displayName: z.string(),
  modelName: z.string(),
  visionBaseUrl: z.string(),
  visionModel: z.string(),
  visionApiKey: z.string(),
});

export const Config = z.object({
  host: z.string().default('127.0.0.1'),
  visionTimeoutMs: z.number().default(60000),
  deepseekBaseUrl: z.string().default('https://api.deepseek.com'),
  deepseekApiKey: z.string().default('DEEPSEEK_API_KEY'),
  deepseekModel: z.string().default('deepseek-v4-pro'),
  presets: z.dict(presetSchema).default({}),
});

function buildProviders(config) {
  const providers = {};
  for (const [key, preset] of Object.entries(config.presets ?? {})) {
    providers[key] = {
      displayName: preset.displayName,
      api: 'openai-completions',
      baseURL: `http://${config.host}:${preset.port}/v1`,
      apiKeyEnv: preset.visionApiKey,
      models: [
        {
          id: 'deepseek-v4-pro-vision',
          name: preset.modelName,
          contextWindow: 1000000,
          maxTokens: 256000,
          input: ['text', 'image'],
        },
      ],
    };
  }
  return providers;
}

export function apply(ctx, config) {
  // 1. 起桥服务（每个视觉厂商一个）
  const servers = [];
  for (const preset of Object.values(config.presets ?? {})) {
    servers.push(
      startBridgeServer({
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
      })
    );
  }
  ctx.effect(() => () => {
    for (const server of servers) server.close();
  }, 'dsh-vision-adapter.bridges');

  // 2. 把提供方「增量合并」进 llm-pi-ai settings（不覆盖已存在的）
  const providers = buildProviders(config);
  ctx.inject(['settings'], (sctx) => {
    const merge = () =>
      sctx.settings.update('llm-pi-ai', { providers }).catch((error) => {
        ctx.logger?.error?.(`dsh-vision-adapter: 注册提供方失败（将重试一次）：${error?.message || error}`);
        setTimeout(merge, 1000);
      });
    // 延迟一 tick，等 llm-pi-ai 的 settings 段先注册好
    setTimeout(merge, 0);
  });
}
