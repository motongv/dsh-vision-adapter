// dsh-vision-adapter 浏览器端插件：注册「设置 → 视觉」可视化设置页。
// 编译产物格式：window.__ModuleLoader__.load({ id, factory: (require) => {...} })，
// 与 @dsh-external/dsh-vision-toolkit 的 lib/client.js 一致。

window.__ModuleLoader__.load({
  id: 'dsh-vision-adapter',
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });
    'use strict';

    const React = require('react');
    const { Button, Input } = require('@deepseek-ai/dsh-client-ui-primitives');
    const { useState, useEffect, useSyncExternalStore } = React;
    const h = React.createElement;

    const EyeIcon = h('svg', { viewBox: '0 0 24 24', width: 16, height: 16, fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
      h('path', { d: 'M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7Z' }),
      h('circle', { cx: 12, cy: 12, r: 3 }),
    );
    const EyeOffIcon = h('svg', { viewBox: '0 0 24 24', width: 16, height: 16, fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
      h('path', { d: 'M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19M14.12 14.12A3 3 0 1 1 9.88 9.88' }),
      h('path', { d: 'M1 1l22 22M6.7 6.7A11.34 11.34 0 0 0 1 12s4 8 11 8a11.2 11.2 0 0 0 4.4-.9' }),
    );

    const SETTINGS_ROUTE = '/_dsh/vision-adapter/settings';

    function isRecord(value) {
      return typeof value === 'object' && value !== null && !Array.isArray(value);
    }

    async function apiRequest(init) {
      const response = await fetch(SETTINGS_ROUTE, { credentials: 'same-origin', ...init });
      const body = await response.json();
      if (!response.ok || !body.ok) {
        const failure = body;
        throw new Error(failure?.error?.message ?? `请求失败（HTTP ${response.status}）`);
      }
      return body.value;
    }

    /** 轻量外部 store：设置快照 + 保存/加载动作。 */
    class Controller {
      state = { status: 'idle' };
      listeners = new Set();

      subscribe = (listener) => {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
      };

      snapshot = () => this.state;

      set(next) {
        this.state = next;
        for (const listener of this.listeners) listener();
      }

      async load() {
        this.set({ ...this.state, status: 'loading', error: undefined, message: undefined });
        try {
          const snapshot = await apiRequest();
          this.set({ status: 'ready', snapshot, error: undefined });
        } catch (error) {
          this.set({ status: 'error', snapshot: this.state.snapshot, error: error instanceof Error ? error.message : String(error) });
        }
      }

      async save(value, expectedRevision) {
        this.set({ ...this.state, action: 'save', error: undefined, message: undefined });
        try {
          const snapshot = await apiRequest({
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'save', expectedRevision, value }),
          });
          this.set({ status: 'ready', snapshot, error: undefined, message: 'saved' });
        } catch (error) {
          this.set({ ...this.state, action: undefined, error: error instanceof Error ? error.message : String(error) });
        }
      }
    }

    function draftOf(value, providers) {
      const providerId = String(value?.provider ?? 'kimi');
      const preset = presetFields(providers, providerId);
      const presetRef = preset?.apiKey ?? '';
      const currentRef = String(value?.apiKey ?? '');
      return {
        provider: providerId,
        baseUrl: String(value?.baseUrl ?? ''),
        model: String(value?.model ?? ''),
        // 预设引用不显示在框里（用户直接粘贴 Key 即可）；自定义引用保留
        apiKey: currentRef && currentRef !== presetRef ? currentRef : '',
        language: value?.language === 'en' ? 'en' : 'zh',
        deepseekBaseUrl: String(value?.deepseekBaseUrl ?? 'https://api.deepseek.com'),
        deepseekModel: String(value?.deepseekModel ?? 'deepseek-v4-pro'),
        deepseekApiKey: String(value?.deepseekApiKey ?? 'DEEPSEEK_API_KEY'),
      };
    }

    function presetFields(providers, providerId) {
      const found = (providers ?? []).find((p) => p.id === providerId);
      return found ?? null;
    }

    function valueOf(draft, fullValue) {
      return {
        ...(isRecord(fullValue) ? fullValue : {}),
        provider: draft.provider,
        baseUrl: draft.baseUrl.trim(),
        model: draft.model.trim(),
        apiKey: draft.apiKey.trim(),
        language: draft.language,
        deepseekBaseUrl: draft.deepseekBaseUrl.trim(),
        deepseekModel: draft.deepseekModel.trim(),
        deepseekApiKey: draft.deepseekApiKey.trim(),
      };
    }

    function Field(props) {
      return h(
        'label',
        { className: 'dva-field' },
        h('span', null, props.label),
        props.children,
        props.hint ? h('small', null, props.hint) : null,
      );
    }

    function SettingsSection(props) {
      const controller = props.controller;
      if (!controller) return null;
      return h(LoadedSettings, { controller });
    }

    function LoadedSettings(props) {
      const controller = props.controller;
      const state = useSyncExternalStore(controller.subscribe, controller.snapshot, controller.snapshot);
      const snapshot = state.snapshot;
      const [draft, setDraft] = useState(undefined);
      const [showAdvanced, setShowAdvanced] = useState(false);
      const [showKey, setShowKey] = useState(false);
      const [draftError, setDraftError] = useState(undefined);

      useEffect(() => {
        if (state.status === 'idle') controller.load();
      }, [controller, state.status]);

      useEffect(() => {
        if (snapshot) setDraft(draftOf(snapshot.settings.value, snapshot.providers ?? []));
      }, [snapshot]);

      if (!snapshot || !draft) {
        return h(
          'div',
          { className: 'dva-settings' },
          h('div', { className: 'dva-alert error' }, state.error || '正在加载设置…'),
          h(Button, { variant: 'outline', onClick: () => controller.load() }, '重试'),
        );
      }

      const providers = snapshot.providers ?? [];
      const credential = snapshot.credential ?? { ref: '', configured: false };
      const busy = state.action !== undefined;

      const preset = presetFields(providers, draft.provider);
      const presetRef = preset?.apiKey ?? credential.ref ?? '';
      const keyPlaceholder = credential.configured
        ? `已配置（${credential.ref}），粘贴可更换`
        : `粘贴 ${presetRef} API Key`;
      const keyHint = credential.configured
        ? `已存入 ${presetRef} 凭据；粘贴新 Key 可更换，留空沿用。`
        : `粘贴 API Key，保存后自动存入 ${presetRef} 凭据。`;

      const update = (key, value) => setDraft((cur) => (cur ? { ...cur, [key]: value } : cur));

      const onProviderChange = (providerId) => {
        const preset = presetFields(providers, providerId);
        setDraft((cur) =>
          cur
            ? {
                ...cur,
                provider: providerId,
                baseUrl: preset ? preset.baseUrl : cur.baseUrl,
                model: preset ? preset.model : cur.model,
                apiKey: '', // 换厂商时清空，让用户粘贴对应厂商的 Key
              }
            : cur,
        );
      };

      const save = () => {
        try {
          setDraftError(undefined);
          controller.save(valueOf(draft, snapshot.settings.value), snapshot.settings.revision);
        } catch (error) {
          setDraftError(error instanceof Error ? error.message : String(error));
        }
      };

      return h(
        'div',
        { className: 'dva-settings' },
        h(
          'header',
          { className: 'dva-settings-header' },
          h(
            'div',
            null,
            h('span', { className: 'dva-kicker' }, 'DSH native plugin'),
            h('h2', null, '视觉功能'),
            h('p', null, '给 DeepSeek 加视觉能力：选一个视觉厂商、填 API Key，保存后即可在聊天里选择对应视觉模型——图片交给视觉模型识别、文字交给 DeepSeek 推理。'),
          ),
          h(
            'div',
            { className: 'dva-release' },
            h('span', null, '插件 ', h('strong', null, 'dsh-vision-adapter')),
            h('span', null, '状态 ', h('strong', { className: credential.configured ? 'dva-ok' : 'dva-err' }, credential.configured ? '已配置' : '缺失')),
          ),
        ),
        !snapshot.writable ? h('div', { className: 'dva-alert warning' }, '当前设置提供方为只读，无法在此保存。') : null,
        draftError ? h('div', { className: 'dva-alert error' }, draftError) : null,
        state.error ? h('div', { className: 'dva-alert error' }, state.error) : null,
        state.message === 'saved' ? h('div', { className: 'dva-alert success' }, '设置已保存并生效。') : null,

        h(
          'section',
          { className: 'dva-panel' },
          h(
            'div',
            { className: 'dva-panel-title' },
            h('h3', null, '视觉服务'),
            h('span', { className: 'dva-badge ' + (credential.configured ? 'ok' : 'error') }, credential.configured ? 'API Key 已配置' : 'API Key 缺失'),
          ),
          h(
            'div',
            { className: 'dva-form-grid' },
            h(
              Field,
              { label: '视觉厂商', hint: '选一个厂商，服务地址与模型会自动填好，你只需填 API Key。' },
              h(
                'select',
                {
                  value: draft.provider,
                  onChange: (event) => onProviderChange(event.target.value),
                },
                providers.map((p) => h('option', { key: p.id, value: p.id }, p.label)),
              ),
            ),
            h(Field, { label: '服务地址' }, h(Input, { value: draft.baseUrl, onChange: (event) => update('baseUrl', event.target.value), placeholder: 'https://…/v1' })),
            h(Field, { label: '视觉模型' }, h(Input, { value: draft.model, onChange: (event) => update('model', event.target.value) })),
            h(
              Field,
              { label: 'API Key', hint: keyHint },
              h('div', { className: 'dva-key' },
                h('input', {
                  type: showKey ? 'text' : 'password',
                  value: draft.apiKey,
                  placeholder: keyPlaceholder,
                  onChange: (event) => update('apiKey', event.target.value),
                  autoComplete: 'new-password',
                  spellCheck: 'false',
                }),
                h('button', { type: 'button', className: 'dva-key-eye', onClick: () => setShowKey((v) => !v), title: showKey ? '隐藏 API Key' : '显示 API Key', 'aria-label': showKey ? '隐藏' : '显示' },
                  showKey ? EyeOffIcon : EyeIcon,
                ),
              ),
            ),
            h(
              Field,
              { label: '输出语言' },
              h(
                'select',
                { value: draft.language, onChange: (event) => update('language', event.target.value) },
                h('option', { value: 'zh' }, '中文'),
                h('option', { value: 'en' }, 'English'),
              ),
            ),
          ),
        ),

        h(
          'details',
          { className: 'dva-advanced', open: showAdvanced, onToggle: (event) => setShowAdvanced(event.target.open) },
          h('summary', null, '高级（DeepSeek 文本模型）'),
          h(
            'div',
            { className: 'dva-form-grid' },
            h(Field, { label: '文本模型', hint: '图片识别后的文字交给这个 DeepSeek 模型推理。' }, h(Input, { value: draft.deepseekModel, onChange: (event) => update('deepseekModel', event.target.value) })),
            h(Field, { label: 'DeepSeek 服务地址' }, h(Input, { value: draft.deepseekBaseUrl, onChange: (event) => update('deepseekBaseUrl', event.target.value) })),
            h(Field, { label: 'DeepSeek Key 引用' }, h(Input, { value: draft.deepseekApiKey, onChange: (event) => update('deepseekApiKey', event.target.value) })),
          ),
        ),

        h(
          'div',
          { className: 'dva-save-row' },
          h(Button, { variant: 'primary', disabled: !snapshot.writable || busy, onClick: save }, state.action === 'save' ? '保存中…' : '保存并应用'),
          h(Button, { variant: 'outline', disabled: busy, onClick: () => controller.load() }, '重新加载'),
        ),
      );
    }

    const CSS = `
.dva-settings{display:grid;gap:14px;max-width:900px;padding:8px 2px 32px;color:var(--dsw-alias-fg-primary,#26231f)}
.dva-settings-header{display:flex;justify-content:space-between;gap:20px;align-items:flex-start;padding:8px 2px}
.dva-settings-header h2{font-size:25px;letter-spacing:-.025em;margin:3px 0 6px}
.dva-settings-header p{max-width:620px;margin:0;color:var(--dsw-alias-fg-muted,#77736d);font-size:13px;line-height:1.55}
.dva-kicker{font-size:10px;text-transform:uppercase;letter-spacing:.1em;color:#6758d4;font-weight:700}
.dva-release{display:grid;gap:4px;min-width:170px;padding:9px 11px;border-radius:10px;background:var(--dsw-alias-bg-layer-2,#f7f5f1);font-size:10px;color:var(--dsw-alias-fg-muted,#77736d)}
.dva-release span{display:flex;justify-content:space-between;gap:12px}
.dva-release strong{color:var(--dsw-alias-fg-primary,#26231f)}
.dva-release .dva-ok{color:#267d52}.dva-release .dva-err{color:#aa3939}
.dva-alert{padding:10px 12px;border-radius:10px;font-size:12px;line-height:1.5;display:grid;gap:3px}
.dva-alert.warning{background:rgba(224,162,55,.12);color:#986818}
.dva-alert.error{background:rgba(205,72,72,.1);color:#aa3939}
.dva-alert.success{background:rgba(48,154,100,.1);color:#267d52}
.dva-panel{display:grid;gap:12px;padding:15px;border:1px solid var(--dsw-alias-border-subtle,#dedbd5);border-radius:14px;background:var(--dsw-alias-bg-layer-1,#fff);box-shadow:0 1px 1px rgba(0,0,0,.02)}
.dva-panel-title{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}
.dva-panel-title h3{font-size:14px;margin:0}
.dva-badge{font-size:10px;padding:3px 7px;border-radius:999px;font-weight:650}
.dva-badge.ok{background:rgba(48,154,100,.12);color:#267d52}
.dva-badge.error{background:rgba(205,72,72,.1);color:#aa3939}
.dva-form-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.dva-field{display:grid;gap:6px;align-content:start}
.dva-field>span{font-size:12px;color:var(--dsw-alias-fg-muted,#77736d)}
.dva-field small{font-size:10px;color:var(--dsw-alias-fg-muted,#99948d);line-height:1.4}
.dva-field select{padding:8px 10px;border-radius:9px;border:1px solid var(--dsw-alias-border-subtle,#dedbd5);background:var(--dsw-alias-bg-layer-1,#fff);color:inherit;font:inherit}
.dva-key{position:relative;display:flex;align-items:center}
.dva-key input{width:100%;min-width:0;padding:8px 34px 8px 10px;border-radius:9px;border:1px solid var(--dsw-alias-border-subtle,#dedbd5);background:var(--dsw-alias-bg-layer-1,#fff);color:inherit;font:inherit}
.dva-key-eye{position:absolute;right:5px;top:50%;transform:translateY(-50%);display:grid;place-items:center;width:26px;height:26px;padding:0;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-fg-muted,#77736d);cursor:pointer}
.dva-key-eye:hover{background:rgba(120,110,100,.12);color:var(--dsw-alias-fg-primary,#26231f)}
.dva-advanced{border:1px solid var(--dsw-alias-border-subtle,#dedbd5);border-radius:12px;padding:12px 15px;background:var(--dsw-alias-bg-layer-1,#fff)}
.dva-advanced summary{cursor:pointer;font-size:13px;font-weight:600;color:var(--dsw-alias-fg-muted,#77736d)}
.dva-advanced .dva-form-grid{margin-top:12px}
.dva-save-row{display:flex;gap:8px}
@media(max-width:720px){.dva-settings-header{display:grid}.dva-release{width:auto}.dva-form-grid{grid-template-columns:1fr}}
`;

    function installStyles() {
      const id = 'dsh-vision-adapter/client';
      if (document.querySelector('style[data-plugin-css="' + id + '"]')) return () => {};
      const style = document.createElement('style');
      style.dataset.plugin = 'dsh-vision-adapter';
      style.dataset.pluginCss = id;
      style.textContent = CSS;
      document.head.appendChild(style);
      return () => style.remove();
    }

    const controller = new Controller();

    exports.inject = ['slots'];
    exports.apply = function apply(ctx) {
      ctx.effect(installStyles, 'dsh-vision-adapter: styles');
      ctx.slots.inject('settings.section', () =>
        ctx.slots.register(
          {
            name: 'settings.section',
            id: 'dsh-vision-adapter',
            order: 40,
            label: '视觉',
            inject: () => ({ controller }),
          },
          SettingsSection,
        ),
      );
    };

    return module.exports;
  },
});
