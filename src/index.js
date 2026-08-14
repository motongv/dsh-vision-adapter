// dsh-vision-adapter：给 DeepSeek Harness 加视觉能力的插件。
// 它启动一个进程内 HTTP 桥（图片→Kimi、文字→DeepSeek），
// 并通过 cordis.patch.yml 把一个 llm-pi-ai 提供方（可编辑表单）指向该桥。
// 安装：dsh plugin --profile web add dsh-vision-adapter

import z from '@deepseek-ai/schemastery';
import { startBridgeServer } from './bridge-server.js';

export const name = 'dsh-vision-adapter';
export const inject = [];

export const Config = z.object({
  port: z.number().default(10102),
  host: z.string().default('127.0.0.1'),
  visionBaseUrl: z.string().default('https://api.moonshot.cn/v1'),
  visionModel: z.string().default('kimi-k3'),
  visionApiKey: z.string().default('VISION_API_KEY'),
  visionTimeoutMs: z.number().default(60000),
  deepseekBaseUrl: z.string().default('https://api.deepseek.com'),
  deepseekApiKey: z.string().default('DEEPSEEK_API_KEY'),
  deepseekModel: z.string().default('deepseek-v4-pro'),
  models: z.array(z.object({ id: z.string(), name: z.string() })).default([]),
});

export function apply(ctx, config) {
  const server = startBridgeServer(config);
  ctx.effect(() => () => {
    server.close();
  }, 'dsh-vision-adapter.bridge');
}
