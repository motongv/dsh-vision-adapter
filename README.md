# dsh-vision-adapter

给 **DeepSeek Harness（DSH）** 加视觉能力的插件：装完就能**拖图识别**，图片交给视觉模型、文字交给 DeepSeek 推理。

> 这是 DSH 专属插件，不是通用 OpenAI 客户端工具。

## 效果

装好后，DSH 的「设置 → 模型」里会多出多个**视觉桥**提供方，接口地址和模型名都已预设好，你**只需填对应厂商的 API Key**：

| 提供方 | 视觉模型（预设） | 需填的 Key |
|---|---|---|
| Kimi 视觉 | `kimi-k3` | `KIMI_API_KEY` |
| 智谱视觉 | `glm-4v-flash` | `ZHIPU_API_KEY` |
| 通义千问视觉 | `qwen-vl-plus` | `DASHSCOPE_API_KEY` |
| OpenAI 视觉 | `gpt-4o-mini` | `OPENAI_API_KEY` |
| Gemini 视觉 | `gemini-2.0-flash` | `GEMINI_API_KEY` |
| 豆包视觉 | `doubao-1.5-vision-pro` | `ARK_API_KEY` |

每个提供方在模型下拉里都有一个「DeepSeek V4 Pro（X 视觉）」模型，选中后**拖图**即可识别。

## 安装（一键）

```bash
dsh plugin --profile web add dsh-vision-adapter
```

然后**重启 DSH** 生效。

## 配置（可视化，只需填 Key）

1. 重启后到 **设置 → 模型**，能看到上面列出的视觉桥提供方（带「自定义」标签）；
2. 点你想用的那个（比如「智谱视觉」）的「编辑」；
3. 在「API 密钥」框里填对应厂商的 Key，保存即可。

**接口地址和模型名已经预设好了，不用填。** 如果某厂商更新了模型名、或你想换更贵的型号，再点「编辑」→「自定义设置」里改「API 地址」「模型目录」即可。

> 文本后端（DeepSeek）的 Key 在 `~/.dsh/.credentials.yaml` 里：`DEEPSEEK_API_KEY`。

## 原理

```
图片 ──► 视觉模型(Kimi/智谱/千问/OpenAI/…) ──► 文字描述
文字 + 描述 ──► DeepSeek ──► 回复
```

插件在 DSH 内部为每个视觉厂商各起一个**进程内 HTTP 桥**，并注册对应的 `llm-pi-ai` 提供方——所以它和「Kimi 视觉桥」一样有可视化编辑表单，同时**不需要你另起服务、配端口**。

## 保留的细节

- **图片描述缓存**：同一张图只调用一次视觉模型；
- **限流退避重试**：视觉接口 429 / 并发限制自动退避重试；
- **兼容修复**：`developer→system` 角色归一化等。

## 常见问题

**Q：装完没看到模型？**
重启 DSH（`dsh plugin add` 只改配置，插件在启动时挂载）。

**Q：识别时 401？**
对应的 API Key 没填或填错（在「设置 → 模型」里那个提供方的「API 密钥」）。

**Q：识别时 429？**
该视觉厂商免费额度限流。插件已内置退避重试 + 图片缓存；仍频繁出现请给该厂商充值提额，或换额度更高的厂商。

**Q：想加别的视觉厂商（阶跃星辰、MiniMax…）？**
在 `~/.dsh/profiles/web/cordis.patch.yml` 里按现有格式加一个 preset + 一个 provider 即可，或让我帮你加。

## License

[MIT](LICENSE)
