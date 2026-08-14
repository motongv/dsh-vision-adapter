// dsh-vision-adapter：给 DeepSeek Harness 注册一个「视觉桥」LLM 适配器。
// 安装：dsh plugin --profile web add dsh-vision-adapter
// 模型名/密钥可在「设置 → 模型」里编辑。

import z from '@deepseek-ai/schemastery';
import { DeepSeekAdapter } from '@deepseek-ai/dsh-llm-deepseek';
import { installSettingsSection, settingsNamespace } from '@deepseek-ai/dsh-settings';
import { VisionAdapter } from './adapter.js';
import { readKey } from './vision.js';

export const name = 'dsh-vision-adapter';
export const inject = ['llm'];

const NS = settingsNamespace('vision-adapter');
const PROVIDER = 'deepseek-vision';

const modelSchema = z.object({
  id: z.string().required(),
  name: z.string(),
});

export const Config = z.object({
  displayName: z.string().default('DeepSeek 视觉桥'),
  visionBaseUrl: z.string().default('https://api.moonshot.cn/v1'),
  visionModel: z.string().default('kimi-k3'),
  visionApiKey: z.string().default('VISION_API_KEY'),
  visionTimeoutMs: z.number().default(60000),
  deepseekBaseUrl: z.string().default('https://api.deepseek.com'),
  deepseekApiKey: z.string().default('DEEPSEEK_API_KEY'),
  models: z.array(modelSchema).default([
    { id: 'deepseek-v4-pro-vision', name: 'DeepSeek V4 Pro（视觉）' },
    { id: 'deepseek-v4-flash-vision', name: 'DeepSeek V4 Flash（视觉）' },
  ]),
});

export function apply(ctx, config) {
  let current = () => config;
  const getConfig = () => current();

  const deepseek = new DeepSeekAdapter({
    options: () => ({
      baseURL: getConfig().deepseekBaseUrl,
      defaults: {},
      maxTokens: 256000,
      defaultContextWindow: 1000000,
      models: [],
      streamIdleTimeoutMs: 300000,
      retryPolicy: undefined,
    }),
    resolveApiKey: async () => {
      const ref = getConfig().deepseekApiKey;
      const key = readKey(ref);
      if (!key) {
        throw new Error(`缺少文本模型 API Key（${ref}）：请写入 ~/.dsh/.credentials.yaml 或设置环境变量`);
      }
      return key;
    },
    resolveUserId: () => 'dsh-vision-adapter',
  });

  const adapter = new VisionAdapter(getConfig, () => ctx.get('attachments'), deepseek);

  // 声明可配置提供方 → 出现在「设置 → 模型」里，displayName / 模型名可编辑
  let directory;
  const ensureDirectory = () => {
    const entry = [
      {
        provider: PROVIDER,
        displayName: getConfig().displayName,
        settingsNs: NS,
        settingsPath: [],
        declared: true,
      },
    ];
    if (directory === undefined) directory = ctx.llm.registerConfigurableProviders(entry);
    else directory.replace(entry);
  };
  ensureDirectory();

  ctx.llm.registerAdapter([PROVIDER], adapter);

  installSettingsSection(ctx, NS, Config, config, {
    setSource: (source) => {
      current = source;
    },
    onChange: () => {
      ensureDirectory();
    },
  });
}
