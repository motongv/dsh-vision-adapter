# dsh-vision-adapter

给 **DeepSeek Harness（DSH）** 加视觉能力的插件：装完就能**拖图识别**，图片交给 Kimi 视觉模型、文字交给 DeepSeek 推理。

> 这是 DSH 专属插件，不是通用 OpenAI 客户端工具。

## 效果

装好后，DSH 的模型下拉里会自动多出一组 **「DeepSeek 视觉桥」**：

| 模型 | 说明 |
|---|---|
| `DeepSeek V4 Pro（视觉）` | 大脑 = DeepSeek V4 Pro，看图 = Kimi，最强 |
| `DeepSeek V4 Flash（视觉）` | 大脑 = DeepSeek V4 Flash，更快更省 |

选中后，直接把图片**拖进输入框**发送即可识别——和原生的多模态模型体验一致。

## 安装（一键）

```bash
dsh plugin --profile web add dsh-vision-adapter
```

然后**重启 DSH** 生效。

## 配置（可视化，跟「Kimi 视觉桥」一样）

重启后到 **设置 → 模型**，会看到 **「DeepSeek 视觉桥」** 这一项（带「自定义」标签），点「编辑」即可：

- 显示名称、API 地址、API 协议、**模型目录**（模型名可改）—— 直接在表单里改；
- 视觉/文本两个 API Key：在 `~/.dsh/.credentials.yaml` 里确认这两行存在（没有就加上）：

```yaml
VISION_API_KEY: sk-你的Kimi视觉key
DEEPSEEK_API_KEY: sk-你的DeepSeekkey
```

- `VISION_API_KEY`：视觉后端，默认走 Kimi（`https://api.moonshot.cn/v1`，模型 `kimi-k3`）；
- `DEEPSEEK_API_KEY`：文本后端，默认走 DeepSeek 官方（`deepseek-v4-pro`）。

## 使用

1. 右下角模型下拉选 **「DeepSeek 视觉桥 → DeepSeek V4 Pro（视觉）」**；
2. 把图片**拖进输入框**，输入「识别图片」或直接提问；
3. 发送即可。

## 原理

```
图片 ──► Kimi 视觉模型 ──► 文字描述
文字 + 描述 ──► DeepSeek ──► 回复
```

插件在 DSH 内部启动一个**进程内 HTTP 桥**，并注册一个 `llm-pi-ai` 提供方指向该桥——所以它和「Kimi 视觉桥」一样有可视化编辑表单，同时**不需要你另起服务、配端口**。

## 保留的细节

- **图片描述缓存**：同一张图只调用一次视觉模型（按内容哈希）；
- **限流退避重试**：视觉接口 429 / 并发限制自动退避重试；
- **多模型映射**：Pro / Flash 自动转发到对应 DeepSeek 模型；
- **兼容修复**：`developer→system` 角色归一化等。

## 常见问题

**Q：装完没看到模型？**
重启 DSH（`dsh plugin add` 只改配置，插件在启动时挂载）。

**Q：报 `MISSING_CREDENTIAL` 或 401？**
`~/.dsh/.credentials.yaml` 里 `VISION_API_KEY` / `DEEPSEEK_API_KEY` 没配或配错。

**Q：识别时 429？**
Kimi 免费额度限流（并发 1、RPM 很低）。插件已内置退避重试 + 图片缓存；仍频繁出现请给 Kimi 充值提额，或换额度更高的视觉服务商。

**Q：想换视觉后端（OpenAI / Qwen / GLM）？**
在 `~/.dsh/profiles/web/cordis.patch.yml` 里覆盖该插件实例的 `config`，改 `visionBaseUrl` / `visionModel` / `visionApiKey` 即可。

## License

[MIT](LICENSE)
