// 视觉适配器：图片 → Kimi → 文字描述，文字 → DeepSeek → 流式回复。
// 复用官方导出的 DeepSeekAdapter 处理文本侧的流式/错误/重试。

import { LlmAdapter, LlmError, ReasoningEffortId, contentHasImage } from '@deepseek-ai/dsh-llm';
import { describeImage } from './vision.js';

const PROVIDER = 'deepseek-vision';

const REASONING_EFFORTS = [
  { id: ReasoningEffortId('off'), name: 'Off' },
  { id: ReasoningEffortId('high'), name: 'High' },
  { id: ReasoningEffortId('max'), name: 'Max' },
];

const MODELS = {
  'deepseek-v4-pro-vision': { name: 'DeepSeek V4 Pro（视觉）', upstream: 'deepseek-v4-pro' },
  'deepseek-v4-flash-vision': { name: 'DeepSeek V4 Flash（视觉）', upstream: 'deepseek-v4-flash' },
};

export class VisionAdapter extends LlmAdapter {
  /**
   * @param {object} config 插件配置
   * @param {() => any} resolveAttachments 返回附件服务（ctx.get('attachments')）
   * @param {import('@deepseek-ai/dsh-llm-deepseek').DeepSeekAdapter} deepseek 文本后端适配器
   */
  constructor(config, resolveAttachments, deepseek) {
    super();
    this.config = config;
    this.resolveAttachments = resolveAttachments;
    this.deepseek = deepseek;
  }

  providerInfo(provider) {
    return { id: provider, name: 'DeepSeek 视觉桥' };
  }

  listModels() {
    return Promise.resolve(
      Object.entries(MODELS).map(([id, meta]) => ({
        provider: PROVIDER,
        id,
        name: meta.name,
        inputModalities: ['text', 'image'],
      }))
    );
  }

  resolveModel(provider, model) {
    const meta = MODELS[model] ?? { name: model };
    return Promise.resolve({
      provider,
      id: model,
      name: meta.name,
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
    const messages = await this.rewriteMessages(options.messages);
    const model =
      this.config.modelMap?.[options.model] ??
      MODELS[options.model]?.upstream ??
      'deepseek-v4-pro';
    yield* this.deepseek.stream({ ...options, model, messages });
  }

  /** 把消息里的 image 块替换成视觉模型的文字描述。 */
  async rewriteMessages(messages) {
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
          const desc = await describeImage(this.config, `data:${mediaType};base64,${base64}`);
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
