# 快速概览

- 项目类型：React + Vite + TypeScript 前端单页应用（无后端代码）。
- 主要目的：演示基于 OpenRouter 的流式 LLM 聊天界面（示例 UI 在 `src/components/ChatInterface.tsx`）。
- 主要开发命令：
  - 本地开发：`npm install`，`npm run dev`（Vite）
  - 生产构建：`npm run build`（先执行 `tsc -b` 再 `vite build`）
  - 本地预览：`npm run preview`

# 关键文件与架构要点（请优先阅读）

- `README.md`：包含 OpenRouter 的使用说明与环境变量设置样例（`VITE_OPENROUTER_API_KEY`）。
- `package.json`：列出脚本与依赖（注意 `scratchblocks` 由 GitHub URL 引入）。
- `vite.config.ts`：Vite + React 插件配置（加载入口为 `src/main.tsx`）。
- `src/main.tsx`、`src/App.tsx`：应用入口与顶层组件。
- `src/components/ChatInterface.tsx`：核心聊天逻辑与数据流：
  - 使用 `localStorage` 持久化对话（键名 `chat_sessions_v1`，存储格式为 `{ sessions, activeSessionId, model }`）。
  - 发送消息时先插入空的 assistant message，再使用 `fetch` 向 `https://openrouter.ai/api/v1/chat/completions` 发起流式请求（`stream: true`），逐块用 `TextDecoder` 解析并实时更新会话内容。
  - 环境变量通过 `import.meta.env.VITE_OPENROUTER_API_KEY` 读取；请勿在代码中硬编码密钥。
- `src/components/MarkdownRenderer.tsx`：负责将消息内容渲染为 HTML/Markdown（查看该文件以了解如何安全地渲染 `scratchblocks` 标签）。

# 项目约定与实现细节（对 AI 代理有直接影响）

- 流式响应处理：代码会读取 response.body 的 reader 并按行解析 `data: ` 前缀的 JSON chunk（`[DONE]` 为结束标记）。任何新增 assistant 内容都通过 setState 更新并持久化到 localStorage；在更改此逻辑时需保持对并发/状态替换的谨慎（避免覆盖正在拼接的内容）。
- 本地持久化格式举例（在 `ChatInterface.tsx` 可找到具体字段）：
  - `STORAGE_KEY = 'chat_sessions_v1'`
  - 存储对象样例：`{ sessions: ChatSession[], activeSessionId: string, model: string }`
- HTTP 请求要点：请求头包含 `Authorization: Bearer ${apiKey}`、`HTTP-Referer`、`X-Title`（示例值 `Scratch AI Studio`）。若需要更改 endpoint 或头部，应在 `ChatInterface.tsx` 中统一修改。
- Scratch 代码渲染：system prompt 要求在回复中使用 `<scratchblocks>` / `<sb>` 标签来渲染积木；渲染器应保留这类标签的处理逻辑（见 `MarkdownRenderer.tsx`）。

# 开发与调试提示（具体、可复现）

- 若在本地运行遇到缺少 API key 的错误：创建文件 `.env`（项目根）并添加 `VITE_OPENROUTER_API_KEY=你的key`，然后重启 dev server。
- 若要模拟流式响应进行本地测试：可以用一个简单的本地 fetch mock 或 Edge/Netlify 函数返回与 OpenRouter 相同的 `data: {...}` 行为，便于调试前端的流解析逻辑。
- 修改消息持久化或结构时：注意兼容旧数据（`localStorage` 中已有的 `sessions` 可能为空或缺字段），`ChatInterface.tsx` 中有解析与回退逻辑作为参考。

# 变更建议（当你要实现新特性时请遵循）

- 增加新的模型选项：在 `ChatInterface.tsx` 的 `<select>` 中追加 `option`，并保证 `model` 字段仍会被持久化。
- 若需添加服务器端代理（例如隐藏 api key）：创建一个新的 API 路由并将 `fetch` 目标改为该路由；注意流式代理实现需要将 upstream 的 chunk 转发给客户端。
