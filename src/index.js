// dsh-vision-adapter：给 DeepSeek Harness 加视觉能力。
// 可视化设置页（视觉厂商下拉 + 预设服务地址/模型 + API Key + 输出语言），
// 保存后为选中的厂商起一个进程内桥，并把「选中的视觉模型」增量合并进
// llm-pi-ai，使其出现在聊天模型下拉里——图片走视觉模型描述、文字走 DeepSeek 推理。

import { startBridgeServer } from './bridge-server.js';
import { Config, NS, displayNameOf, presetOf, resolveConfig } from './config.js';
import { installWeb, VisionAdapterWebBackend } from './web.js';

export const name = 'dsh-vision-adapter';
export const inject = ['settings', 'credentials'];
export { Config };

/** 本插件（含历史版本）用过的 provider 键，合并时清理掉，避免下拉里残留一堆旧模型。 */
const OWN_PROVIDER_KEYS = ['kimi', 'zhipu', 'qwen', 'openai', 'gemini', 'doubao', 'kimi-vision', 'dsh-vision'];

export function apply(ctx, config = {}) {
  const settings = ctx.settings.register(NS, Config, {
    base: config,
    applies: 'live',
    validate: (value) => {
      resolveConfig(value);
    },
  });

  let bridge = null;
  let disposed = false;

  const startBridge = () => {
    if (bridge !== null) {
      bridge.close();
      bridge = null;
    }
    const resolved = resolveConfig(settings.get());
    const short = presetOf(resolved.provider).short;
    bridge = startBridgeServer({
      host: resolved.host,
      port: resolved.bridgePort,
      visionTimeoutMs: resolved.visionTimeoutMs,
      visionBaseUrl: resolved.baseUrl,
      visionModel: resolved.model,
      visionApiKey: resolved.apiKey,
      language: resolved.language,
      deepseekBaseUrl: resolved.deepseekBaseUrl,
      deepseekModel: resolved.deepseekModel,
      deepseekApiKey: resolved.deepseekApiKey,
      models: [
        { id: 'deepseek-v4-pro-vision' },
        { id: 'deepseek-v4-flash-vision' },
      ],
      deepseekModelByVision: {
        'deepseek-v4-pro-vision': 'deepseek-v4-pro',
        'deepseek-v4-flash-vision': 'deepseek-v4-flash',
      },
    });
  };

  /** 把「选中的视觉模型」增量合并进 llm-pi-ai，不覆盖 codex 或用户自己的其它桥。 */
  const mergeProvider = async () => {
    const resolved = resolveConfig(settings.get());
    const short = presetOf(resolved.provider).short;
    const modelName = (label) => `${label} 视觉（${short}）`;
    const provider = {
      displayName: `DeepSeek 视觉（${short}）`,
      api: 'openai-completions',
      baseURL: `http://${resolved.host}:${resolved.bridgePort}/v1`,
      apiKeyEnv: resolved.apiKey,
      models: [
        {
          id: 'deepseek-v4-pro-vision',
          name: modelName('DeepSeek V4 Pro'),
          contextWindow: 1000000,
          maxTokens: 256000,
          input: ['text', 'image'],
        },
        {
          id: 'deepseek-v4-flash-vision',
          name: modelName('DeepSeek V4 Flash'),
          contextWindow: 1000000,
          maxTokens: 256000,
          input: ['text', 'image'],
        },
      ],
    };

    // 清理本插件历史键（不同版本起过不同 key），保留其它插件/用户的 provider。
    const current = ctx.settings.get('llm-pi-ai');
    const stale = OWN_PROVIDER_KEYS.filter(
      (key) => key !== 'dsh-vision' && current?.providers?.[key] !== undefined,
    );
    if (stale.length > 0) {
      await ctx.settings.mutate(
        'llm-pi-ai',
        stale.map((key) => ({ op: 'unset', path: ['providers', key] })),
      );
    }
    await ctx.settings.update('llm-pi-ai', { providers: { 'dsh-vision': provider } });
  };

  /** llm-pi-ai 可能比本插件晚注册，做有限次重试。 */
  const scheduleMerge = (attempt = 0) => {
    if (disposed) return;
    mergeProvider().catch((error) => {
      if (attempt < 10) {
        setTimeout(() => scheduleMerge(attempt + 1), 500);
      } else {
        ctx.logger?.warn?.('dsh-vision-adapter: 注册视觉模型到「模型」失败：%s', error?.message || error);
      }
    });
  };

  startBridge();
  setTimeout(() => scheduleMerge(), 0);

  const stopWatch = settings.watch(() => {
    startBridge();
    scheduleMerge();
  });

  // 启动后周期性重新合并，直到 settings 用户层加载稳定——避免「插件先加载、用户层
  // 后到」时用默认 Kimi 覆盖掉你在设置里选的厂商名。约 6 秒后停止。
  let startupTicks = 0;
  const startupTimer = setInterval(() => {
    startupTicks += 1;
    if (disposed || startupTicks > 8) {
      clearInterval(startupTimer);
      return;
    }
    scheduleMerge();
  }, 750);

  const backend = new VisionAdapterWebBackend(ctx);
  installWeb(ctx, backend);

  return () => {
    disposed = true;
    clearInterval(startupTimer);
    stopWatch();
    if (bridge !== null) bridge.close();
    ctx.settings.mutate('llm-pi-ai', [{ op: 'unset', path: ['providers', 'dsh-vision'] }]).catch(() => {});
  };
}
