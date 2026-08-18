// dsh-vision-adapter 设置页 Web 路由：GET 快照 + POST 保存。
// 浏览器永远拿不到凭据值，只拿引用名与「已配置/缺失」状态。

import { credentialRef } from '@deepseek-ai/dsh-credentials';
import { SettingsConflictError } from '@deepseek-ai/dsh-settings';
import { NS, PROVIDER_LIST, presetOf, resolveConfig } from './config.js';

export const SETTINGS_ROUTE = '/_dsh/vision-adapter/settings';

function json(res, status, body) {
  const bytes = Buffer.from(JSON.stringify(body));
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Length', String(bytes.length));
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.writeHead(status);
  res.end(bytes);
}

function fail(res, status, code, message) {
  json(res, status, { ok: false, error: { code, message } });
}

async function readJson(req, max = 64 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += part.length;
    if (size > max) throw new RangeError('request body too large');
    chunks.push(part);
  }
  if (chunks.length === 0) throw new TypeError('request body is empty');
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export class VisionAdapterWebBackend {
  constructor(ctx) {
    this.ctx = ctx;
  }

  async snapshot() {
    const descriptor = this.ctx.settings.describe().find((row) => row.ns === NS);
    if (descriptor === undefined) throw new Error('dsh-vision-adapter settings namespace is not registered');
    const resolved = resolveConfig(descriptor.value ?? {});
    let credential = { ref: resolved.apiKey, configured: false, writable: false };
    try {
      const info = await this.ctx.credentials.describe(credentialRef(resolved.apiKey));
      credential = {
        ref: resolved.apiKey,
        configured: info.configured,
        ...(info.source === undefined ? {} : { source: info.source }),
        writable: info.writable,
      };
    } catch {
      /* credentials service unavailable or ref invalid; keep the unconfigured default */
    }
    return {
      schemaVersion: 1,
      writable: this.ctx.settings.writable,
      settings: { value: resolved, revision: descriptor.revision, applies: 'live' },
      providers: PROVIDER_LIST,
      credential,
    };
  }

  /**
   * 明文 key → 写入当前厂商预设对应的凭据（如智谱 → ZHIPU_API_KEY），settings 只存引用名；
   * 已是凭据引用名的原样保留；留空则沿用预设。
   * @param {string} raw 用户填的值（明文 key 或引用名）。
   * @param {string} presetRef 当前厂商预设的凭据引用名。
   */
  async normalizeApiKey(raw, presetRef) {
    const key = String(raw ?? '').trim();
    if (key.length === 0) return key;
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) return key; // 已是凭据引用名
    const ref = presetRef || 'VISION_ADAPTER_API_KEY';
    if (typeof this.ctx.credentials?.set === 'function') {
      await this.ctx.credentials.set(ref, key);
      return ref;
    }
    return key; // 无写入能力时保留明文，桥仍可按明文解析
  }

  async save(request) {
    if (!this.ctx.settings.writable) throw new Error('settings provider is read-only');
    const presetRef = presetOf(request.value?.provider)?.apiKey;
    const value = { ...request.value, apiKey: await this.normalizeApiKey(request.value?.apiKey, presetRef) };
    await this.ctx.settings.replace(NS, value, request.expectedRevision);
    return this.snapshot();
  }

  async handle(req, res) {
    if (req.method === 'GET') {
      try {
        json(res, 200, { ok: true, value: await this.snapshot() });
      } catch (error) {
        this.ctx.logger?.warn?.('dsh-vision-adapter: settings snapshot failed: %s', error?.message || error);
        fail(res, 503, 'settings-unavailable', '设置暂不可用');
      }
      return;
    }
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST');
      fail(res, 405, 'method-not-allowed', '仅支持 GET / POST');
      return;
    }
    let parsed;
    try {
      parsed = await readJson(req);
    } catch (error) {
      fail(res, error instanceof RangeError ? 413 : 400, 'invalid-request', error?.message || String(error));
      return;
    }
    if (parsed === null || typeof parsed !== 'object' || parsed.action !== 'save' || parsed.value === null || typeof parsed.value !== 'object') {
      fail(res, 400, 'invalid-request', '需要 { "action": "save", "value": {...}, "expectedRevision": 数字 }');
      return;
    }
    try {
      json(res, 200, { ok: true, value: await this.save(parsed) });
    } catch (error) {
      const conflict = error instanceof SettingsConflictError;
      fail(res, conflict ? 409 : 400, conflict ? 'settings-conflict' : 'settings-rejected', error?.message || String(error));
    }
  }
}

/** 存在 webServer 服务时挂载设置路由（非 Web 配置档自动跳过）。 */
export function installWeb(ctx, backend) {
  ctx.inject(['webServer'], (webCtx) => {
    webCtx.effect(() => {
      const dispose = webCtx.webServer.register({
        kind: 'exact',
        path: SETTINGS_ROUTE,
        handler: (req, res) => backend.handle(req, res),
      });
      return () => dispose();
    }, 'dsh-vision-adapter: web route');
  });
}
