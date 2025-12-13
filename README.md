# Scratch AI Studio

一个使用 React + Vite 构建的简单 LLM 聊天页面示例，并通过 OpenRouter 接入多模型对话。

## 配置 OpenRouter

1. 在项目根目录创建 `.env` 文件（参考 `.env.example`）：

```
VITE_OPENROUTER_API_KEY=你的key
```

2. 获取 API Key：前往 https://openrouter.ai/ 生成密钥。

## 开发与运行

```pwsh
npm install
npm run dev
```

## 生产构建

```pwsh
npm run build
npm run preview
```

## 说明

- 模型在前端页面下拉选择，默认 `openrouter/auto`。
- 前端通过 `fetch` 调用 OpenRouter 的 Chat Completions API。

## 安全与隐私

- 请勿将密钥硬编码到代码库，使用环境变量即可。
- OpenRouter 的调用会经过其路由服务，请根据你的数据安全需求评估是否适合在生产使用。
