// dsh-vision-adapter：给 DeepSeek Harness 注册一个「视觉桥」LLM 适配器。
// 安装：dsh plugin --profile web add dsh-vision-adapter
// 之后模型下拉里会出现「DeepSeek V4 Pro（视觉）」，拖图即用。

import z from '@deepseek-ai/schemastery';
import { DeepSeekAdapter } from '@deepseek-ai/dsh-llm-deepseek';
import { VisionAdapter } from './adapter.js';
import { readKey } from './vision.js';

export const name = 'dsh-vision-adapter';
export const inject = ['llm'];

export const Config = z.object({
  visionBaseUrl: z.string().default('https://api.moonshot.cn/v1'),
  visionModel: z.string().default('kimi-k3'),
  visionApiKey: z.string().default('VISION_API_KEY'),
  visionTimeoutMs: z.number().default(60000),
  deepseekBaseUrl: z.string().default('https://api.deepseek.com'),
  deepseekApiKey: z.string().default('DEEPSEEK_API_KEY'),
  modelMap: z.dict(z.string()).default({}),
});

export function apply(ctx, config) {
  const deepseek = new DeepSeekAdapter({
    options: () => ({
      baseURL: config.deepseekBaseUrl,
      defaults: {},
      maxTokens: 256000,
      defaultContextWindow: 1000000,
      models: [],
      streamIdleTimeoutMs: 300000,
      retryPolicy: undefined,
    }),
    resolveApiKey: async () => {
      const key = readKey(config.deepseekApiKey);
      if (!key) {
        throw new Error(`缺少文本模型 API Key（${config.deepseekApiKey}）：请写入 ~/.dsh/.credentials.yaml 或设置环境变量`);
      }
      return key;
    },
    resolveUserId: () => 'dsh-vision-adapter',
  });

  const adapter = new VisionAdapter(config, () => ctx.get('attachments'), deepseek);

  ctx.llm.registerAdapter(['deepseek-vision'], adapter);
}
