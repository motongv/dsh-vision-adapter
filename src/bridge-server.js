// 进程内 HTTP 桥服务：接收 OpenAI 兼容的 /v1/chat/completions，
// 图片交给视觉模型描述、文字交给 DeepSeek 推理，流式回传。
// 视觉模型的 Key 从上游传来的 Authorization 头读取（即「设置 → 模型」里填的 API Key）。

import { createServer } from 'node:http';
import { describeImage, readKey } from './vision.js';

export function startBridgeServer(config) {
  const PORT = Number(config.port ?? 10102);
  const HOST = config.host ?? '127.0.0.1';
  const DEEPSEEK_BASE = String(config.deepseekBaseUrl || 'https://api.deepseek.com').replace(/\/+$/, '');
  const DEEPSEEK_MODEL = config.deepseekModel || 'deepseek-v4-pro';
  const BRIDGE_MODEL_IDS = (config.models || []).map((m) => m.id);
  // 视觉模型 id → DeepSeek 文本模型：选 Pro 桥 → DeepSeek V4 Pro，选 Flash 桥 → DeepSeek V4 Flash。
  const DEEPSEEK_MODEL_BY_VISION = config.deepseekModelByVision || {};

  function deepseekApiKey() {
    const key = readKey(config.deepseekApiKey || 'DEEPSEEK_API_KEY');
    if (!key) throw new Error(`缺少文本模型 API Key（${config.deepseekApiKey || 'DEEPSEEK_API_KEY'}）`);
    return key;
  }

  async function rewriteContent(content, visionKey) {
    if (typeof content === 'string') return content;
    if (!Array.isArray(content)) return content;
    const parts = [];
    for (const part of content) {
      if (part && part.type === 'image_url') {
        const url = (part.image_url && (part.image_url.url ?? part.image_url)) ?? part.url;
        if (typeof url === 'string' && url.length > 0) {
          try {
            const desc = await describeImage(config, url, visionKey);
            parts.push({ type: 'text', text: `\n[图片内容]\n${desc}\n[/图片内容]\n` });
          } catch (error) {
            parts.push({ type: 'text', text: `\n[图片识别失败：${error?.message || error}]\n` });
          }
        }
      } else {
        parts.push(part);
      }
    }
    return parts;
  }

  async function rewriteMessages(messages, visionKey) {
    const out = [];
    for (const m of messages || []) {
      const msg = { ...m };
      if (msg.role === 'developer') msg.role = 'system';
      if (Array.isArray(msg.content)) msg.content = await rewriteContent(msg.content, visionKey);
      out.push(msg);
    }
    return out;
  }

  function json(res, status, obj) {
    try {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(obj));
    } catch {
      /* already sent */
    }
  }

  const server = createServer(async (req, res) => {
    const url = new URL(req.url || '/', `http://${HOST}`);
    try {
      if (req.method === 'GET' && (url.pathname === '/v1/models' || url.pathname === '/models')) {
        return json(res, 200, {
          object: 'list',
          data: BRIDGE_MODEL_IDS.map((id) => ({ id, object: 'model', owned_by: 'dsh-vision-adapter' })),
        });
      }

      if (req.method === 'POST' && (url.pathname === '/v1/chat/completions' || url.pathname === '/chat/completions')) {
        let body = '';
        for await (const chunk of req) body += chunk;
        const payload = JSON.parse(body);
        const apiKey = deepseekApiKey();
        // 视觉模型 Key：直接用配置里的 visionApiKey 解析（支持凭据引用名或明文）。
        // 不依赖上游 Authorization 头——它可能仍是旧厂商的 key，导致 401。
        const visionKey = undefined;

        const messages = await rewriteMessages(payload.messages, visionKey);
        const targetModel = DEEPSEEK_MODEL_BY_VISION[payload.model] || DEEPSEEK_MODEL;
        const forward = { ...payload, model: targetModel, messages };
        delete forward.base_url;
        if (forward.max_completion_tokens !== undefined && forward.max_tokens === undefined) {
          forward.max_tokens = forward.max_completion_tokens;
        }
        delete forward.max_completion_tokens;
        const stream = payload.stream !== false;
        forward.stream = stream;

        const upstream = await fetch(`${DEEPSEEK_BASE}/chat/completions`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
          body: JSON.stringify(forward),
        });

        if (!upstream.ok) {
          const errText = await upstream.text().catch(() => '');
          return json(res, upstream.status, {
            error: { message: `upstream error ${upstream.status}: ${errText.slice(0, 500)}`, type: 'upstream_error' },
          });
        }

        if (stream) {
          res.writeHead(200, {
            'content-type': 'text/event-stream; charset=utf-8',
            'cache-control': 'no-cache',
            connection: 'keep-alive',
            'x-accel-buffering': 'no',
          });
          for await (const chunk of upstream.body) res.write(chunk);
          res.end();
        } else {
          const data = await upstream.json();
          return json(res, 200, data);
        }
        return;
      }

      json(res, 404, { error: { message: 'not found', type: 'invalid_request_error' } });
    } catch (error) {
      json(res, 500, { error: { message: String(error?.message || error), type: 'server_error' } });
    }
  });

  // 端口被占用等错误只记录，不抛出——避免整个 DSH 进程因此崩溃。
  server.on('error', (error) => {
    process.stderr.write(`dsh-vision-adapter bridge error on ${HOST}:${PORT}: ${error?.message || error}\n`);
  });

  server.listen(PORT, HOST, () => {
    process.stderr.write(`dsh-vision-adapter bridge listening on http://${HOST}:${PORT}\n`);
  });

  return server;
}
