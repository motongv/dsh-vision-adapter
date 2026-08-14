// 视觉适配器：图片 → Kimi → 文字描述，文字 → DeepSeek → 流式回复。
// 模型名、视觉/文本后端配置都来自 settings 段（设置 → 模型 里可编辑）。

import { LlmAdapter, LlmError, ReasoningEffortId, contentHasImage } from '@deepseek-ai/dsh-llm';
import { describeImage } from './vision.js';

const PROVIDER = 'deepseek-vision';

const REASONING_EFFORTS = [
  { id: ReasoningEffortId('off'), name: 'Off' },
  { id: ReasoningEffortId('high'), name: 'High' },
  { id: ReasoningEffortId('max'), name: 'Max' },
];

// 视觉模型 id → DeepSeek 上游模型名
const UPSTREAM_MAP = {
  'deepseek-v4-pro-vision': 'deepseek-v4-pro',
  'deepseek-v4-flash-vision': 'deepseek-v4-flash',
};

export class VisionAdapter extends LlmAdapter {
  /**
   * @param {() => object} getConfig 返回当前 settings 快照
   * @param {() => any} resolveAttachments 返回附件服务
   * @param {import('@deepseek-ai/dsh-llm-deepseek').DeepSeekAdapter} deepseek 文本后端适配器
   */
  constructor(getConfig, resolveAttachments, deepseek) {
    super();
    this.getConfig = getConfig;
    this.resolveAttachments = resolveAttachments;
    this.deepseek = deepseek;
  }

  providerInfo(provider) {
    return { id: provider, name: this.getConfig().displayName || 'DeepSeek 视觉桥' };
  }

  listModels() {
    return Promise.resolve(
      (this.getConfig().models || []).map((m) => ({
        provider: PROVIDER,
        id: m.id,
        name: m.name,
        inputModalities: ['text', 'image'],
      }))
    );
  }

  resolveModel(provider, model) {
    const meta = (this.getConfig().models || []).find((m) => m.id === model);
    return Promise.resolve({
      provider,
      id: model,
      name: meta?.name || model,
      inputModalities: ['text', 'image'],
      context: { contextWindow: 1000000 },
      defaultMaxTokens: 256000,
      reasoning: {
        efforts: REASONING_EFFORTS,
        defaultEffort: ReasoningEffortId('high'),
      },
    });
  }

  async *stream(options) {
    const cfg = this.getConfig();
    const messages = await this.rewriteMessages(options.messages, cfg);
    const model = UPSTREAM_MAP[options.model] ?? 'deepseek-v4-pro';
    yield* this.deepseek.stream({ ...options, model, messages });
  }

  /** 把消息里的 image 块替换成视觉模型的文字描述。 */
  async rewriteMessages(messages, cfg) {
    const attachments = this.resolveAttachments?.();
    const out = [];
    for (const message of messages) {
      if (!contentHasImage(message.content)) {
        out.push(message);
        continue;
      }
      if (!attachments) {
        throw new LlmError('视觉输入需要附件服务，但当前未挂载', 'UNSUPPORTED_CONTENT');
      }
      const content = [];
      for (const block of message.content) {
        if (block.type !== 'image') {
          content.push(block);
          continue;
        }
        try {
          const stored = await attachments.readImage(block.attachment);
          const base64 = Buffer.from(stored.data).toString('base64');
          const mediaType = block.attachment.mediaType || 'image/png';
          const desc = await describeImage(cfg, `data:${mediaType};base64,${base64}`);
          content.push({ type: 'text', text: `\n[图片内容]\n${desc}\n[/图片内容]\n` });
        } catch (error) {
          content.push({ type: 'text', text: `\n[图片识别失败：${error?.message || error}]\n` });
        }
      }
      out.push({ ...message, content });
    }
    return out;
  }
}
