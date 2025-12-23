import React, { useEffect, useMemo, useRef, useState } from "react";
import OpenAI from "openai";
import { encode as toonEncode } from "@toon-format/toon";
import { MarkdownRenderer } from "./MarkdownRenderer";
import {
  Copy,
  Edit2,
  RefreshCw,
  ChevronDown,
  Settings,
  X,
  Download,
  Upload,
} from "lucide-react";
import blocksInfo from "../libs/blocks-info";
import "./ChatInterface.css";

type ToolCall = OpenAI.Chat.Completions.ChatCompletionMessageToolCall;
type ChatCompletionMessageParam =
  OpenAI.Chat.Completions.ChatCompletionMessageParam;
type ChatCompletionTool = OpenAI.Chat.Completions.ChatCompletionTool;
type ToolCallChunk = NonNullable<
  OpenAI.Chat.Completions.ChatCompletionChunk["choices"][number]["delta"]["tool_calls"]
>[number];
type ChatHistoryMessage = { role: "user" | "assistant"; content: string };

type BlockParameterOption = {
  id?: string;
  description?: string;
  messages?: Record<string, string>;
  [key: string]: unknown;
};

type BlockParameter = {
  name: string;
  type?: string;
  description?: string;
  placeholder?: string;
  options?: BlockParameterOption[];
};

type BlockInfo = {
  id: string;
  description?: string;
  messages?: Record<string, string>;
  parameters?: BlockParameter[];
  shape?: string;
  [key: string]: unknown;
};

type BlockGroup = {
  category: string;
  blocks: BlockInfo[];
};

interface Message {
  id: string;
  role: "user" | "assistant" | "tool";
  content: string;
  thinking?: string;
  toolCalls?: ToolCall[];
  toolCallId?: string;
  name?: string;
}

interface ChatSession {
  id: string;
  title: string;
  messages: Message[];
  createdAt: number;
}

const BASE_SYSTEM_PROMPT = `你是一个友好的编程助手，专门帮助用户学习Scratch编程。
严格遵守以下规则：
- 使用<scratchblocks></scratchblocks>标签（多行）或<sb></sb>标签（行内）包裹Scratch代码。
- 多个条件或项时，必须逐层嵌套：if <<<A> or <B>> or <C>> then，(((x) + (y)) + (z)))。
- 不允许注释单独一行，只能放在代码行尾。
- 不允许将一个代码块拆分成多行。`;

const blockGroups: BlockGroup[] = blocksInfo as BlockGroup[];

const TOOL_DEFINITIONS: ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "search_block_info",
      description:
        "查询 Scratch 积木信息（中文文案、描述、参数类型和所属类别），返回最相关的若干条目用于回答问题。",
      parameters: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description: "积木中文名称、显示文案或积木 id 关键字",
          },
          limit: {
            type: "integer",
            description: "最多返回多少条（默认 5，最大 20）",
            minimum: 1,
            maximum: 20,
          },
        },
        required: ["query"],
      },
    },
  },
];

const normalizeText = (value: string) => value.toLowerCase();

// 将查询拆分为英文/数字词片段或单个中文字符，便于分词匹配
const tokenizeQuery = (raw: string): string[] => {
  const normalized = normalizeText(raw.trim());
  if (!normalized) return [];

  const tokens = normalized.match(/[a-z0-9]+|[\u4e00-\u9fa5]/g);
  return tokens?.filter(Boolean) ?? [];
};

const searchBlocks = (
  query: string,
  limit: number,
): Array<{ block: BlockInfo; category: string }> => {
  const tokens = tokenizeQuery(query);
  if (tokens.length === 0) return [];

  const matches: Array<{ block: BlockInfo; category: string }> = [];
  blockGroups.forEach((group) => {
    group.blocks.forEach((block) => {
      const zh = block.messages?.zh_cn ?? "";
      const pool = normalizeText(
        [block.id, block.description || "", zh].join("\n"),
      );

      // 所有词片段都需命中，支持中文分字和英文/数字分词
      const isMatch = tokens.every((token) => pool.includes(token));
      if (isMatch) {
        matches.push({ block, category: group.category });
      }
    });
  });

  return matches.slice(0, Math.min(Math.max(limit, 1), 20));
};

const runLocalTool = (
  name: string,
  args: unknown,
  useToon: boolean = false,
) => {
  if (name !== "search_block_info") {
    return `不支持的工具：${name}`;
  }

  const limitRaw = (args as { limit?: number })?.limit;
  const queryRaw = (args as { query?: string })?.query ?? "";
  const limit = typeof limitRaw === "number" ? limitRaw : 5;
  const results = searchBlocks(queryRaw, limit);

  if (results.length === 0) {
    return `未找到与"${queryRaw}"相关的积木。可尝试提供积木中文文案或积木 id。`;
  }

  const raw = results.map(({ block, category }) => ({ category, ...block }));

  // 如果启用了 TOON 格式，使用 TOON 编码以减少 token 使用
  if (useToon) {
    try {
      return toonEncode(raw);
    } catch (error) {
      console.error("TOON encoding failed, falling back to JSON:", error);
      return JSON.stringify(raw, null, 2);
    }
  }

  return JSON.stringify(raw, null, 2);
};

/**
 * 将常见的 OpenRouter 错误转换为用户友好的提示
 */
const formatErrorMessage = (error: unknown): string => {
  if (!(error instanceof Error)) {
    return "发生了未知错误，请稍后重试";
  }

  const errorMessage = error.message.toLowerCase();

  // 404 No endpoints found that support tool use
  if (errorMessage.includes("no endpoints found that support tool use")) {
    return '⚠️ 当前选择的模型不支持工具调用功能\n\n💡 建议：\n• 关闭"智能体模式"（Agent Mode）继续对话\n• 或者切换到支持工具调用的模型（如 Claude、GPT-4 等）';
  }

  // API Key 相关错误
  if (
    errorMessage.includes("api key") ||
    errorMessage.includes("unauthorized") ||
    errorMessage.includes("401")
  ) {
    return "🔑 API Key 验证失败\n\n💡 建议：\n• 检查设置中的 API Key 是否正确\n• 确认 API Key 是否有效且未过期\n• 或在项目根目录的 .env 文件中添加：VITE_OPENROUTER_API_KEY=你的key";
  }

  // 配额/余额不足
  if (
    errorMessage.includes("quota") ||
    errorMessage.includes("insufficient") ||
    errorMessage.includes("balance")
  ) {
    return "💳 账户配额不足\n\n💡 建议：\n• 检查 OpenRouter 账户余额\n• 考虑充值或切换到免费模型";
  }

  // 速率限制
  if (
    errorMessage.includes("rate limit") ||
    errorMessage.includes("too many requests") ||
    errorMessage.includes("429")
  ) {
    return "⏱️ 请求过于频繁\n\n💡 建议：\n• 稍等片刻后再试\n• 降低请求频率";
  }

  // 网络连接错误
  if (
    errorMessage.includes("network") ||
    errorMessage.includes("fetch") ||
    errorMessage.includes("timeout")
  ) {
    return "🌐 网络连接失败\n\n💡 建议：\n• 检查网络连接是否正常\n• 确认能否访问 OpenRouter 服务\n• 如果使用代理，请检查代理设置";
  }

  // 模型不存在或不可用
  if (
    errorMessage.includes("model not found") ||
    (errorMessage.includes("model") && errorMessage.includes("not available"))
  ) {
    return "🤖 模型不可用\n\n💡 建议：\n• 检查所选模型是否存在\n• 尝试切换到其他可用模型";
  }

  // 请求参数错误
  if (
    errorMessage.includes("invalid") ||
    errorMessage.includes("bad request") ||
    errorMessage.includes("400")
  ) {
    return "⚙️ 请求参数有误\n\n💡 建议：\n• 检查设置中的参数配置\n• 尝试重置为默认设置";
  }

  // 内容过滤/安全策略
  if (
    errorMessage.includes("content") &&
    (errorMessage.includes("policy") || errorMessage.includes("filter"))
  ) {
    return "🛡️ 内容被安全策略拦截\n\n💡 建议：\n• 调整对话内容\n• 避免敏感话题";
  }

  // Token 超限
  if (
    errorMessage.includes("token") &&
    (errorMessage.includes("limit") || errorMessage.includes("exceed"))
  ) {
    return "📏 消息长度超出限制\n\n💡 建议：\n• 在设置中降低 Max Tokens 值\n• 缩短输入内容或清理历史消息";
  }

  // 服务不可用
  if (
    errorMessage.includes("503") ||
    errorMessage.includes("service unavailable")
  ) {
    return "🔧 服务暂时不可用\n\n💡 建议：\n• OpenRouter 服务可能正在维护\n• 请稍后重试";
  }

  // 默认错误，显示原始错误信息但添加提示
  return `❌ 调用失败\n\n错误信息：${error.message}\n\n💡 建议：\n• 如果问题持续，请检查控制台获取详细信息\n• 访问 https://openrouter.ai/docs 查看文档`;
};

const getSystemMessage = (
  agentEnabled: boolean,
  customPrompt?: string,
): ChatCompletionMessageParam => {
  const basePrompt = customPrompt || BASE_SYSTEM_PROMPT;
  return {
    role: "system",
    content: agentEnabled
      ? `${basePrompt}\n- 如需查询积木含义、参数或类别，请调用工具 search_block_info 并基于返回结果作答。`
      : basePrompt,
  };
};

const toApiMessage = (msg: Message): ChatCompletionMessageParam => {
  if (msg.role === "tool") {
    return {
      role: "tool",
      content: msg.content,
      tool_call_id: msg.toolCallId || msg.id,
    } as const;
  }

  return {
    role: msg.role,
    content: msg.content,
    ...(msg.toolCalls ? { tool_calls: msg.toolCalls } : {}),
  } as const;
};

const safeJsonParse = (raw: string) => {
  try {
    return JSON.parse(raw);
  } catch (err) {
    console.error("Failed to parse tool arguments:", err);
    return null;
  }
};

export const ChatInterface: React.FC = () => {
  const STORAGE_KEY = "chat_sessions_v1";

  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [inputValue, setInputValue] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [model, setModel] = useState<string>("mistralai/devstral-2512:free");
  const [agentMode, setAgentMode] = useState(true);
  const [enableReasoning, setEnableReasoning] = useState(true);
  const [useToonFormat, setUseToonFormat] = useState(true);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editingContent, setEditingContent] = useState("");
  const [isInitialized, setIsInitialized] = useState(false);
  const [thinkingExpanded, setThinkingExpanded] = useState<
    Record<string, boolean>
  >({});
  const [toolExpanded, setToolExpanded] = useState<Record<string, boolean>>({});
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [customSystemPrompt, setCustomSystemPrompt] = useState("");
  const [temperature, setTemperature] = useState(0.7);
  const [maxTokens, setMaxTokens] = useState(2000);
  const [customApiKey, setCustomApiKey] = useState("");
  const [customBaseUrl, setCustomBaseUrl] = useState("");
  const [customModels, setCustomModels] = useState("");
  const [renderMarkdown, setRenderMarkdown] = useState(true);
  const [maxToolCallDepth, setMaxToolCallDepth] = useState(10);
  const [depthLimitPrompt, setDepthLimitPrompt] = useState<{
    apiKey: string;
    history: Message[];
    sessionId: string;
    aiResponseId: string;
    depth: number;
  } | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const editTextAreaRef = useRef<HTMLTextAreaElement>(null);
  const prevMessagesLength = useRef(0);

  const createEmptySession = (index: number = 1): ChatSession => ({
    id: `chat-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    title: `新聊天 ${index}`,
    messages: [],
    createdAt: Date.now(),
  });

  const activeSession = sessions.find((s) => s.id === activeSessionId) || null;
  const messages = useMemo(
    () => activeSession?.messages ?? [],
    [activeSession],
  );

  type DisplayItem = {
    id: string;
    role: "user" | "assistant";
    messages: Message[];
    startIndex: number;
  };

  const displayItems = useMemo<DisplayItem[]>(() => {
    const items: DisplayItem[] = [];
    type AssistantBuffer = { messages: Message[]; startIndex: number };
    let buffer: AssistantBuffer | undefined;

    messages.forEach((msg, idx) => {
      if (msg.role === "user") {
        if (buffer && buffer.messages.length) {
          const first =
            buffer.messages.find((m: Message) => m.role === "assistant") ||
            buffer.messages[0];
          items.push({
            id: first?.id || `assistant-${idx}`,
            role: "assistant",
            messages: buffer.messages,
            startIndex: buffer.startIndex ?? idx,
          });
        }
        items.push({
          id: msg.id,
          role: "user",
          messages: [msg],
          startIndex: idx,
        });
        buffer = undefined;
      } else {
        if (!buffer) buffer = { messages: [], startIndex: idx };
        buffer.messages.push(msg);
      }
    });

    if (buffer && buffer.messages.length) {
      const first =
        buffer.messages.find((m: Message) => m.role === "assistant") ||
        buffer.messages[0];
      items.push({
        id: first?.id || `assistant-final`,
        role: "assistant",
        messages: buffer.messages,
        startIndex: buffer.startIndex,
      });
    }

    return items;
  }, [messages]);

  const displayCount = displayItems.length;
  const hasMessages = (activeSession?.messages ?? []).length > 0;

  const toSendableHistory = (msgs: Message[]): ChatHistoryMessage[] =>
    msgs
      .filter(
        (m): m is Message & { role: "user" | "assistant" } =>
          m.role === "user" || m.role === "assistant",
      )
      .map((m) => ({ role: m.role, content: m.content }));

  const toolResults = useMemo(() => {
    const map: Record<string, { content: string; name?: string }> = {};
    messages.forEach((msg) => {
      if (msg.role === "tool" && msg.toolCallId) {
        map[msg.toolCallId] = { content: msg.content, name: msg.name };
      }
    });
    return map;
  }, [messages]);

  const systemMessage = useMemo(
    () => getSystemMessage(agentMode, customSystemPrompt),
    [agentMode, customSystemPrompt],
  );

  const extractText = (value: unknown): string => {
    if (!value) return "";
    if (typeof value === "string") return value;
    if (Array.isArray(value)) {
      return value
        .map((item) => {
          if (!item) return "";
          if (typeof item === "string") return item;
          if (typeof item === "object") {
            const maybeText =
              (item as { text?: string; content?: string }).text ??
              (item as { text?: string; content?: string }).content;
            return typeof maybeText === "string" ? maybeText : "";
          }
          return "";
        })
        .join("");
    }
    if (typeof value === "object") {
      const maybeText =
        (value as { text?: string; content?: string }).text ??
        (value as { text?: string; content?: string }).content;
      if (typeof maybeText === "string") return maybeText;
    }
    return "";
  };

  const buildChatBody = (
    history: Array<{ role: "user" | "assistant"; content: string }>,
    agentEnabled = false,
  ) => ({
    model,
    stream: true as const,
    messages: [
      agentEnabled ? getSystemMessage(true, customSystemPrompt) : systemMessage,
      ...history,
    ],
    temperature,
    max_tokens: maxTokens,
    ...(enableReasoning ? { reasoning: { effort: "medium" as const } } : {}),
  });

  const createClient = (apiKey: string) =>
    new OpenAI({
      apiKey: customApiKey || apiKey,
      baseURL: customBaseUrl || "https://openrouter.ai/api/v1",
      defaultHeaders: {
        "HTTP-Referer": window.location.origin,
        "X-Title": "Scratch AI Studio",
      },
      dangerouslyAllowBrowser: true,
    });

  const streamCompletion = async (
    apiKey: string,
    history: Array<{ role: "user" | "assistant"; content: string }>,
    sessionId: string,
    aiResponseId: string,
  ) => {
    const client = createClient(apiKey);
    const stream = await client.chat.completions.create(buildChatBody(history));

    let fullContent = "";
    let fullThinking = "";
    let hasThinking = false;
    let thinkingFinished = false;

    for await (const chunk of stream) {
      const delta = chunk?.choices?.[0]?.delta ?? {};
      const content = extractText((delta as { content?: unknown })?.content);
      const reasoningContent = extractText(
        (delta as { reasoning?: unknown })?.reasoning,
      );

      if (reasoningContent) {
        hasThinking = true;
        fullThinking += reasoningContent;
      }
      if (content) fullContent += content;

      // 当思考停止、开始输出内容时，折叠思考
      if (hasThinking && !thinkingFinished && content && !reasoningContent) {
        thinkingFinished = true;
        setThinkingExpanded((prev) => ({ ...prev, [aiResponseId]: false }));
      }

      if (reasoningContent || content) {
        setSessions((prev) =>
          prev.map((s) =>
            s.id === sessionId
              ? {
                  ...s,
                  messages: s.messages.map((msg) =>
                    msg.id === aiResponseId
                      ? {
                          ...msg,
                          content: fullContent,
                          thinking: fullThinking || undefined,
                        }
                      : msg,
                  ),
                }
              : s,
          ),
        );
      }
    }

    // 如果没有思考内容，则不需要折叠，流自然结束
    if (!hasThinking) {
      setThinkingExpanded((prev) => ({ ...prev, [aiResponseId]: false }));
    }
  };

  const streamAgentPass = async (
    apiKey: string,
    workingHistory: Message[],
    sessionId: string,
    assistantId: string,
  ) => {
    const messagesPayload: ChatCompletionMessageParam[] = [
      getSystemMessage(true, customSystemPrompt),
      ...workingHistory.map(toApiMessage),
    ];

    const client = createClient(apiKey);

    const stream = await client.chat.completions.create({
      model,
      stream: true,
      messages: messagesPayload,
      tools: TOOL_DEFINITIONS,
      tool_choice: "auto",
    });

    let fullContent = "";
    let finishReason: string | null = null;
    const toolBuilders: Array<{
      id?: string;
      type: "function";
      function: { name?: string; arguments: string };
    }> = [];
    for await (const chunk of stream) {
      const choice = chunk?.choices?.[0];
      const delta = (choice?.delta ??
        {}) as OpenAI.Chat.Completions.ChatCompletionChunk["choices"][number]["delta"];
      finishReason = choice?.finish_reason || finishReason;

      const contentDelta = extractText(delta?.content);
      if (contentDelta) fullContent += contentDelta;

      const toolDeltas = delta?.tool_calls;
      if (toolDeltas && toolDeltas.length > 0) {
        toolDeltas.forEach((callDelta: ToolCallChunk, idx: number) => {
          const target = toolBuilders[idx] ?? {
            id: callDelta.id,
            type: "function" as const,
            function: { name: callDelta.function?.name, arguments: "" },
          };
          if (callDelta.id) target.id = callDelta.id;
          if (callDelta.function?.name)
            target.function.name = callDelta.function.name;
          if (callDelta.function?.arguments) {
            target.function.arguments += callDelta.function.arguments;
          }
          toolBuilders[idx] = target;
        });

        setToolExpanded((prev) => ({ ...prev, [assistantId]: false }));
      }

      const toolCalls = toolBuilders.map((b, idx) => ({
        id: b.id || `${assistantId}-tool-${idx}`,
        type: "function" as const,
        function: {
          name: b.function.name || "",
          arguments: b.function.arguments,
        },
      }));

      setSessions((prev) =>
        prev.map((s) => {
          if (s.id !== sessionId) return s;

          const exists = s.messages.some((msg) => msg.id === assistantId);
          const updatedMessages = exists
            ? s.messages.map((msg) =>
                msg.id === assistantId
                  ? {
                      ...msg,
                      role: "assistant" as const,
                      content: fullContent,
                      toolCalls,
                    }
                  : msg,
              )
            : [
                ...s.messages,
                {
                  id: assistantId,
                  role: "assistant" as const,
                  content: fullContent,
                  toolCalls,
                },
              ];

          return { ...s, messages: updatedMessages };
        }),
      );
    }
    return { content: fullContent, toolCalls: toolBuilders, finishReason };
  };

  const runAgentTurn = async (
    apiKey: string,
    history: Message[],
    sessionId: string,
    aiResponseId: string,
    useToon: boolean = false,
    depth: number = 0,
  ) => {
    // 防止无限递归
    if (depth >= maxToolCallDepth) {
      console.warn(`达到最大工具调用深度 ${maxToolCallDepth}`);

      // 保存继续请求的上下文信息，显示非阻塞提示
      setDepthLimitPrompt({
        apiKey,
        history,
        sessionId,
        aiResponseId,
        depth,
      });
      setThinkingExpanded((prev) => ({ ...prev, [aiResponseId]: false }));
      return;
    }

    let workingHistory = [...history];

    // 当前轮次：让模型决定是否需要工具调用
    const currentPass = await streamAgentPass(
      apiKey,
      workingHistory,
      sessionId,
      aiResponseId,
    );

    const assistantRecord: Message = {
      id: aiResponseId,
      role: "assistant",
      content: currentPass.content || "",
      toolCalls: currentPass.toolCalls.length
        ? currentPass.toolCalls.map((t, idx) => ({
            id: t.id || `${aiResponseId}-tool-${idx}`,
            type: "function" as const,
            function: {
              name: t.function.name || "",
              arguments: t.function.arguments,
            },
          }))
        : undefined,
    };

    // 如果模型请求工具调用，则执行工具并继续下一轮
    if (
      currentPass.finishReason === "tool_calls" &&
      assistantRecord.toolCalls?.length
    ) {
      setThinkingExpanded((prev) => ({ ...prev, [aiResponseId]: false }));

      const toolMessages = assistantRecord.toolCalls.map((call) => {
        const parsedArgs = safeJsonParse(call.function.arguments || "{}") || {};
        const result = runLocalTool(call.function.name, parsedArgs, useToon);

        return {
          id: `tool-${call.id}`,
          role: "tool",
          content: result,
          toolCallId: call.id,
          name: call.function.name,
        } as Message;
      });

      // 持久化工具执行结果
      setSessions((prev) =>
        prev.map((s) =>
          s.id === sessionId
            ? {
                ...s,
                messages: [...s.messages, ...toolMessages],
              }
            : s,
        ),
      );

      workingHistory = [...workingHistory, assistantRecord, ...toolMessages];

      // 创建下一轮的 assistant 消息
      const nextAssistantId =
        depth === 0
          ? `${aiResponseId}-final`
          : `${aiResponseId}-turn-${depth + 1}`;
      const nextAssistant: Message = {
        id: nextAssistantId,
        role: "assistant",
        content: "",
      };

      setSessions((prev) =>
        prev.map((s) =>
          s.id === sessionId
            ? {
                ...s,
                messages: [...s.messages, nextAssistant],
              }
            : s,
        ),
      );
      setThinkingExpanded((prev) => ({ ...prev, [nextAssistantId]: true }));

      // 递归调用，处理下一轮（可能还会有工具调用）
      await runAgentTurn(
        apiKey,
        workingHistory,
        sessionId,
        nextAssistantId,
        useToon,
        depth + 1,
      );

      return;
    }

    // 没有工具调用，完成当前轮次
    setThinkingExpanded((prev) => ({ ...prev, [aiResponseId]: false }));
  };

  const scrollToBottom = (behavior: ScrollBehavior) => {
    messagesEndRef.current?.scrollIntoView({ behavior });
  };

  useEffect(() => {
    // 监听内容高度变化，解决积木渲染导致的跳动问题
    const container = messagesContainerRef.current;
    if (!container) return;

    const observer = new ResizeObserver(() => {
      // 如果正在加载中，或者用户已经在底部附近，则自动滚动
      // 这里简单处理：只要高度变化且正在生成内容，就强制滚动到底部
      if (isLoading) {
        scrollToBottom("auto");
      }
    });

    observer.observe(container);
    return () => observer.disconnect();
  }, [isLoading]);

  useEffect(() => {
    // 新消息使用平滑滚动
    if (displayItems.length > prevMessagesLength.current) {
      scrollToBottom("smooth");
    }
    prevMessagesLength.current = displayItems.length;
  }, [displayItems]);

  useEffect(() => {
    // 从本地存储加载多会话历史（仅当前版本）
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed?.sessions) && parsed.sessions.length > 0) {
          setSessions(parsed.sessions);
          setActiveSessionId(parsed.activeSessionId || parsed.sessions[0].id);
          if (typeof parsed.model === "string") {
            setModel(parsed.model);
          }
          if (typeof parsed.agentMode === "boolean") {
            setAgentMode(parsed.agentMode);
          }
          if (typeof parsed.enableReasoning === "boolean") {
            setEnableReasoning(parsed.enableReasoning);
          }
          if (typeof parsed.useToonFormat === "boolean") {
            setUseToonFormat(parsed.useToonFormat);
          }
          if (typeof parsed.customSystemPrompt === "string") {
            setCustomSystemPrompt(parsed.customSystemPrompt);
          }
          if (typeof parsed.temperature === "number") {
            setTemperature(parsed.temperature);
          }
          if (typeof parsed.maxTokens === "number") {
            setMaxTokens(parsed.maxTokens);
          }
          if (typeof parsed.customApiKey === "string") {
            setCustomApiKey(parsed.customApiKey);
          }
          if (typeof parsed.customBaseUrl === "string") {
            setCustomBaseUrl(parsed.customBaseUrl);
          }
          if (typeof parsed.customModels === "string") {
            setCustomModels(parsed.customModels);
          } else if (Array.isArray(parsed.customModels)) {
            // 兼容旧版本的数组格式
            setCustomModels(parsed.customModels.join("\n"));
          }
          if (typeof parsed.renderMarkdown === "boolean") {
            setRenderMarkdown(parsed.renderMarkdown);
          }
          if (typeof parsed.maxToolCallDepth === "number") {
            setMaxToolCallDepth(parsed.maxToolCallDepth);
          }
          setIsInitialized(true);
          return;
        }
      }

      const initial = createEmptySession(1);
      setSessions([initial]);
      setActiveSessionId(initial.id);
      setIsInitialized(true);
    } catch (err) {
      console.error("Failed to load chat history:", err);
      setIsInitialized(true);
    }
  }, []);

  useEffect(() => {
    // 持久化对话历史（仅在初始化完成后）
    if (!isInitialized) return;

    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          sessions,
          activeSessionId,
          model,
          agentMode,
          enableReasoning,
          useToonFormat,
          customSystemPrompt,
          temperature,
          maxTokens,
          customApiKey,
          customBaseUrl,
          customModels,
          renderMarkdown,
          maxToolCallDepth,
        }),
      );
    } catch (err) {
      console.error("Failed to save chat history:", err);
    }
  }, [
    sessions,
    activeSessionId,
    model,
    agentMode,
    enableReasoning,
    useToonFormat,
    customSystemPrompt,
    temperature,
    maxTokens,
    customApiKey,
    customBaseUrl,
    customModels,
    renderMarkdown,
    maxToolCallDepth,
    isInitialized,
  ]);

  const handleCreateSession = () => {
    const nextIndex = sessions.length + 1;
    const newSession = createEmptySession(nextIndex);
    setSessions((prev) => [...prev, newSession]);
    setActiveSessionId(newSession.id);
    setInputValue("");
  };

  const handleSelectSession = (id: string) => {
    setActiveSessionId(id);
    setInputValue("");
  };

  const handleDeleteSession = (id: string) => {
    setSessions((prev) => {
      const next = prev.filter((s) => s.id !== id);
      if (next.length === 0) {
        const fallback = createEmptySession(1);
        setActiveSessionId(fallback.id);
        return [fallback];
      }
      if (id === activeSessionId) {
        setActiveSessionId(next[0].id);
      }
      return next;
    });
  };

  const handleClearMessages = () => {
    if (!activeSessionId) return;
    setSessions((prev) =>
      prev.map((s) => (s.id === activeSessionId ? { ...s, messages: [] } : s)),
    );
  };

  const handleRenameSession = () => {
    if (!activeSession) return;
    const nextTitle = window.prompt("重命名对话", activeSession.title)?.trim();
    if (!nextTitle) return;
    setSessions((prev) =>
      prev.map((s) =>
        s.id === activeSession.id ? { ...s, title: nextTitle } : s,
      ),
    );
  };

  const handleExportSessions = () => {
    const exportData = {
      sessions,
      exportDate: new Date().toISOString(),
      version: "1.0",
    };
    const blob = new Blob([JSON.stringify(exportData, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `scratch-ai-sessions-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportSessions = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/json";
    input.onchange = (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (event) => {
        try {
          const importData = JSON.parse(event.target?.result as string);
          if (Array.isArray(importData.sessions)) {
            setSessions(importData.sessions);
            if (importData.sessions.length > 0) {
              setActiveSessionId(importData.sessions[0].id);
            }
          }
        } catch (err) {
          console.error("Failed to import sessions:", err);
          alert("导入失败：文件格式不正确");
        }
      };
      reader.readAsText(file);
    };
    input.click();
  };

  const handleClearAllSessions = () => {
    if (!window.confirm("确定要清除所有会话吗？此操作不可恢复。")) return;
    const initial = createEmptySession(1);
    setSessions([initial]);
    setActiveSessionId(initial.id);
  };

  const handleResetSettings = () => {
    if (!window.confirm("确定要重置所有设置吗？")) return;
    setCustomSystemPrompt("");
    setTemperature(0.7);
    setMaxTokens(2000);
    setCustomApiKey("");
    setCustomBaseUrl("");
    setCustomModels("");
    setAgentMode(true);
    setEnableReasoning(false);
    setRenderMarkdown(true);
    setMaxToolCallDepth(10);
  };

  const handleContinueAfterDepthLimit = async () => {
    if (!depthLimitPrompt) return;

    const { apiKey, history, sessionId, aiResponseId } = depthLimitPrompt;
    setDepthLimitPrompt(null);
    setIsLoading(true);

    try {
      // 用户选择继续，从深度0重新开始计数
      await runAgentTurn(
        apiKey,
        history,
        sessionId,
        aiResponseId,
        useToonFormat,
        0, // 重置深度为0
      );
    } catch (error) {
      console.error("Error continuing after depth limit:", error);
      const errorMessage = formatErrorMessage(error);
      setSessions((prev) =>
        prev.map((s) =>
          s.id === sessionId
            ? {
                ...s,
                messages: s.messages.map((msg) =>
                  msg.id === aiResponseId
                    ? { ...msg, content: errorMessage }
                    : msg,
                ),
              }
            : s,
        ),
      );
      setThinkingExpanded((prev) => ({ ...prev, [aiResponseId]: false }));
    } finally {
      setIsLoading(false);
    }
  };

  const handleStopAfterDepthLimit = () => {
    if (!depthLimitPrompt) return;

    const { sessionId, aiResponseId } = depthLimitPrompt;
    setDepthLimitPrompt(null);
    setThinkingExpanded((prev) => ({ ...prev, [aiResponseId]: false }));

    // 更新消息内容，标记为已停止
    setSessions((prev) =>
      prev.map((s) =>
        s.id === sessionId
          ? {
              ...s,
              messages: s.messages.map((msg) =>
                msg.id === aiResponseId && !msg.content
                  ? { ...msg, content: "（已停止生成）" }
                  : msg,
              ),
            }
          : s,
      ),
    );
  };

  const handleSendMessage = async () => {
    if (!inputValue.trim() || !activeSession) return;
    const sessionId = activeSession.id;

    const userMessage: Message = {
      id: Date.now().toString(),
      role: "user",
      content: inputValue,
    };

    setSessions((prev) =>
      prev.map((s) =>
        s.id === sessionId
          ? { ...s, messages: [...s.messages, userMessage] }
          : s,
      ),
    );
    setInputValue("");
    setIsLoading(true);

    const conversation = [...messages, userMessage];

    // AI 响应的 ID（用于后续更新）
    const aiResponseId = (Date.now() + 1).toString();
    const aiResponse: Message = {
      id: aiResponseId,
      role: "assistant",
      content: "",
      thinking: "",
    };

    // 先添加空的 AI 消息
    setSessions((prev) =>
      prev.map((s) =>
        s.id === sessionId
          ? { ...s, messages: [...s.messages, aiResponse] }
          : s,
      ),
    );
    setThinkingExpanded((prev) => ({ ...prev, [aiResponseId]: true }));

    try {
      const apiKey = import.meta.env.VITE_OPENROUTER_API_KEY as
        | string
        | undefined;
      if (!apiKey && !customApiKey) {
        throw new Error(
          "缺少 API Key，请在设置中配置或在 .env 中添加 VITE_OPENROUTER_API_KEY",
        );
      }

      if (agentMode) {
        await runAgentTurn(
          apiKey || "",
          conversation,
          sessionId,
          aiResponseId,
          useToonFormat,
        );
      } else {
        await streamCompletion(
          apiKey || "",
          toSendableHistory(conversation),
          sessionId,
          aiResponseId,
        );
      }
    } catch (error) {
      console.error("Error sending message:", error);
      const errorMessage = formatErrorMessage(error);
      setSessions((prev) =>
        prev.map((s) =>
          s.id === sessionId
            ? {
                ...s,
                messages: s.messages.map((msg) =>
                  msg.id === aiResponseId
                    ? { ...msg, content: errorMessage }
                    : msg,
                ),
              }
            : s,
        ),
      );
      setThinkingExpanded((prev) => ({ ...prev, [aiResponseId]: false }));
    } finally {
      setIsLoading(false);
    }
  };

  // 自动调整输入框高度
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 200)}px`;
    }
  }, [inputValue]);

  // 自动调整编辑框高度
  useEffect(() => {
    if (editTextAreaRef.current) {
      editTextAreaRef.current.style.height = "auto";
      editTextAreaRef.current.style.height = `${editTextAreaRef.current.scrollHeight}px`;
    }
  }, [editingContent, editingMessageId]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const handleCopyMessage = async (content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      // 可选：添加提示反馈
    } catch (err) {
      console.error("复制失败:", err);
    }
  };

  const handleEditMessage = (messageId: string, content: string) => {
    setEditingMessageId(messageId);
    setEditingContent(content);
  };

  const handleCancelEdit = () => {
    setEditingMessageId(null);
    setEditingContent("");
  };

  const handleSaveEdit = async (messageId: string) => {
    if (!activeSession || !editingContent.trim()) return;

    const sessionId = activeSession.id;
    const messageIndex = activeSession.messages.findIndex(
      (m) => m.id === messageId,
    );
    if (messageIndex === -1) return;

    const message = activeSession.messages[messageIndex];

    // 更新消息内容
    setSessions((prev) =>
      prev.map((s) =>
        s.id === sessionId
          ? {
              ...s,
              messages: s.messages.map((msg) =>
                msg.id === messageId
                  ? { ...msg, content: editingContent }
                  : msg,
              ),
            }
          : s,
      ),
    );

    setEditingMessageId(null);
    setEditingContent("");

    // 如果是用户消息，删除后续所有消息并重新生成
    if (message.role === "user") {
      // 删除此消息之后的所有消息
      setSessions((prev) =>
        prev.map((s) =>
          s.id === sessionId
            ? { ...s, messages: s.messages.slice(0, messageIndex + 1) }
            : s,
        ),
      );

      // 重新生成回复
      await regenerateFromMessage(sessionId, messageIndex);
    }
  };

  const handleRegenerateBundle = async (startIndex: number) => {
    if (!activeSession || isLoading) return;
    const sessionId = activeSession.id;

    // 删除从捆绑开始位置之后的所有消息
    setSessions((prev) =>
      prev.map((s) =>
        s.id === sessionId
          ? { ...s, messages: s.messages.slice(0, startIndex) }
          : s,
      ),
    );

    // 从前一条消息继续生成
    await regenerateFromMessage(sessionId, startIndex - 1);
  };

  const regenerateFromMessage = async (
    sessionId: string,
    fromIndex: number,
  ) => {
    const session = sessions.find((s) => s.id === sessionId);
    if (!session) return;

    setIsLoading(true);

    // AI 响应的 ID（用于后续更新）
    const aiResponseId = (Date.now() + 1).toString();
    const aiResponse: Message = {
      id: aiResponseId,
      role: "assistant",
      content: "",
      thinking: "",
    };

    // 先添加空的 AI 消息
    setSessions((prev) =>
      prev.map((s) =>
        s.id === sessionId
          ? { ...s, messages: [...s.messages, aiResponse] }
          : s,
      ),
    );
    setThinkingExpanded((prev) => ({ ...prev, [aiResponseId]: true }));

    // 调用 OpenRouter SDK（流式）
    try {
      const apiKey = import.meta.env.VITE_OPENROUTER_API_KEY as
        | string
        | undefined;
      if (!apiKey && !customApiKey) {
        throw new Error(
          "缺少 API Key，请在设置中配置或在 .env 中添加 VITE_OPENROUTER_API_KEY",
        );
      }

      const messagesToSend = session.messages.slice(0, fromIndex + 1);

      if (agentMode) {
        await runAgentTurn(
          apiKey || "",
          messagesToSend,
          sessionId,
          aiResponseId,
          useToonFormat,
        );
      } else {
        await streamCompletion(
          apiKey || "",
          toSendableHistory(messagesToSend),
          sessionId,
          aiResponseId,
        );
      }
    } catch (error) {
      console.error("Error regenerating message:", error);
      const errorMessage = formatErrorMessage(error);
      setSessions((prev) =>
        prev.map((s) =>
          s.id === sessionId
            ? {
                ...s,
                messages: s.messages.map((msg) =>
                  msg.id === aiResponseId
                    ? { ...msg, content: errorMessage }
                    : msg,
                ),
              }
            : s,
        ),
      );
      setThinkingExpanded((prev) => ({ ...prev, [aiResponseId]: false }));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="chat-shell">
      <aside className="chat-sidebar">
        <div className="sidebar-header">
          <div>
            <div className="sidebar-title">对话列表</div>
            <div className="sidebar-subtitle">本地保存，不会上传</div>
          </div>
          <button
            className="primary-button"
            onClick={handleCreateSession}
            disabled={isLoading}
          >
            新建
          </button>
        </div>
        <div className="chat-list">
          {sessions.map((session) => (
            <button
              key={session.id}
              className={`chat-list-item ${session.id === activeSessionId ? "active" : ""}`}
              onClick={() => handleSelectSession(session.id)}
              disabled={isLoading && session.id !== activeSessionId}
            >
              <div className="chat-list-title">{session.title}</div>
              <div className="chat-list-meta">
                消息 {session.messages.filter((m) => m.role !== "tool").length}
              </div>
            </button>
          ))}
          {sessions.length === 0 && (
            <div className="empty-hint">暂无对话，点击新建</div>
          )}
        </div>
      </aside>

      <div className="chat-container">
        <div className="chat-toolbar">
          <div className="toolbar-left">
            <span className="history-label">
              {activeSession?.title || "未选择对话"}
            </span>
            <span className="history-count">消息 {displayCount}</span>
          </div>
          <div className="toolbar-actions">
            <button
              className="secondary-button"
              onClick={handleClearMessages}
              disabled={isLoading || !hasMessages}
            >
              清空当前
            </button>
            <button
              className="secondary-button"
              onClick={handleRenameSession}
              disabled={isLoading || !activeSession}
            >
              重命名
            </button>
            <button
              className="secondary-button"
              onClick={() =>
                activeSession && handleDeleteSession(activeSession.id)
              }
              disabled={isLoading || !activeSession}
            >
              删除会话
            </button>
            <button
              className="secondary-button"
              onClick={() => setSettingsOpen(!settingsOpen)}
              disabled={isLoading}
              title="设置"
            >
              <Settings size={16} />
            </button>
          </div>
        </div>

        <div className="messages-area">
          <div ref={messagesContainerRef} className="messages-list">
            {displayItems.map((item) => {
              if (item.role === "user") {
                const userMsg = item.messages[0];
                const isEditing = editingMessageId === userMsg.id;
                return (
                  <div
                    key={item.id}
                    className={`message-wrapper user ${isEditing ? "editing" : ""}`}
                  >
                    {isEditing ? (
                      <div className="message-edit-container">
                        <textarea
                          ref={editTextAreaRef}
                          className="message-edit-textarea"
                          value={editingContent}
                          onChange={(e) => setEditingContent(e.target.value)}
                          autoFocus
                        />
                        <div className="message-edit-actions">
                          <button
                            className="message-action-btn save-btn"
                            onClick={() => handleSaveEdit(userMsg.id)}
                            disabled={!editingContent.trim()}
                          >
                            保存
                          </button>
                          <button
                            className="message-action-btn cancel-btn"
                            onClick={handleCancelEdit}
                          >
                            取消
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="message user">
                          {renderMarkdown ? (
                            <MarkdownRenderer content={userMsg.content} />
                          ) : (
                            <pre style={{ whiteSpace: "pre-wrap", margin: 0 }}>
                              {userMsg.content}
                            </pre>
                          )}
                        </div>
                        <div className="message-actions">
                          <button
                            className="message-action-btn"
                            onClick={() => handleCopyMessage(userMsg.content)}
                            title="复制消息"
                            disabled={isLoading}
                          >
                            <Copy size={14} />
                          </button>
                          <button
                            className="message-action-btn"
                            onClick={() =>
                              handleEditMessage(userMsg.id, userMsg.content)
                            }
                            title="编辑消息"
                            disabled={isLoading}
                          >
                            <Edit2 size={14} />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              }

              const assistantMessages = item.messages.filter(
                (m) => m.role === "assistant",
              );
              const finalAssistant =
                assistantMessages[assistantMessages.length - 1] ||
                assistantMessages[0];
              const thinkingMessages = assistantMessages.filter(
                (m) => m.thinking,
              );
              const isEditing = finalAssistant
                ? editingMessageId === finalAssistant.id
                : false;

              return (
                <div
                  key={item.id}
                  className={`message-wrapper assistant ${isEditing ? "editing" : ""}`}
                >
                  {thinkingMessages.map((m) => (
                    <div key={`${m.id}-thinking`} className="thinking-bubble">
                      <div className="thinking-header">
                        <div className="thinking-label">思考</div>
                        <button
                          className="thinking-toggle-btn"
                          onClick={() =>
                            setThinkingExpanded((prev) => ({
                              ...prev,
                              [m.id]: !(prev[m.id] ?? false),
                            }))
                          }
                          aria-expanded={thinkingExpanded[m.id] ?? false}
                          title={
                            (thinkingExpanded[m.id] ?? false)
                              ? "折叠思考"
                              : "展开思考"
                          }
                        >
                          <ChevronDown
                            size={14}
                            className={`thinking-toggle-icon ${(thinkingExpanded[m.id] ?? false) ? "" : "collapsed"}`}
                          />
                          <span>
                            {(thinkingExpanded[m.id] ?? false)
                              ? "收起"
                              : "展开"}
                          </span>
                        </button>
                      </div>
                      {(thinkingExpanded[m.id] ?? false) && (
                        <div className="thinking-content">
                          {renderMarkdown ? (
                            <MarkdownRenderer content={m.thinking || ""} />
                          ) : (
                            <pre style={{ whiteSpace: "pre-wrap", margin: 0 }}>
                              {m.thinking}
                            </pre>
                          )}
                        </div>
                      )}
                    </div>
                  ))}

                  {/* 按顺序交替显示每个 assistant 消息的内容和工具调用 */}
                  {assistantMessages.map((msg) => (
                    <React.Fragment key={msg.id}>
                      {/* 显示消息内容（如果有） */}
                      {msg.content && (
                        <div className="message assistant">
                          {renderMarkdown ? (
                            <MarkdownRenderer content={msg.content} />
                          ) : (
                            <pre style={{ whiteSpace: "pre-wrap", margin: 0 }}>
                              {msg.content}
                            </pre>
                          )}
                        </div>
                      )}

                      {/* 显示该消息的工具调用（如果有） */}
                      {msg.toolCalls?.length ? (
                        <div className="thinking-bubble">
                          <div className="thinking-header">
                            <div className="thinking-label">工具调用</div>
                            {(() => {
                              const total = msg.toolCalls.length;
                              const done = msg.toolCalls.reduce(
                                (count, call) =>
                                  count +
                                  (toolResults[call.id]?.content ? 1 : 0),
                                0,
                              );
                              const names = Array.from(
                                new Set(
                                  msg.toolCalls
                                    .map((call) => call.function.name || "")
                                    .filter(Boolean),
                                ),
                              );
                              const namePart = names.length
                                ? names.join(" / ")
                                : "工具";
                              const statusPart =
                                total > 0
                                  ? `${done}/${total} 完成`
                                  : "等待结果";
                              const summary = `${namePart} · ${statusPart}`;
                              return (
                                <div
                                  className="thinking-summary"
                                  title={summary}
                                >
                                  {summary}
                                </div>
                              );
                            })()}
                            <button
                              className="thinking-toggle-btn"
                              onClick={() =>
                                setToolExpanded((prev) => ({
                                  ...prev,
                                  [msg.id]: !(prev[msg.id] ?? false),
                                }))
                              }
                              aria-expanded={toolExpanded[msg.id] ?? false}
                              title={
                                (toolExpanded[msg.id] ?? false)
                                  ? "折叠工具调用"
                                  : "展开工具调用"
                              }
                            >
                              <ChevronDown
                                size={14}
                                className={`thinking-toggle-icon ${(toolExpanded[msg.id] ?? false) ? "" : "collapsed"}`}
                              />
                              <span>
                                {(toolExpanded[msg.id] ?? false)
                                  ? "收起"
                                  : "展开"}
                              </span>
                            </button>
                          </div>
                          {(toolExpanded[msg.id] ?? false) && (
                            <div className="thinking-content">
                              {msg.toolCalls.map((call) => {
                                const result = toolResults[call.id];
                                return (
                                  <div key={call.id} className="tool-call-item">
                                    <div className="tool-call-meta">
                                      <span className="tool-name">
                                        {call.function.name}
                                      </span>
                                      <span className="tool-args">
                                        {call.function.arguments}
                                      </span>
                                    </div>
                                    <div className="tool-call-result">
                                      {result?.content ? (
                                        <pre
                                          style={{
                                            whiteSpace: "pre-wrap",
                                            margin: 0,
                                          }}
                                        >
                                          {result.content}
                                        </pre>
                                      ) : (
                                        <span className="tool-call-muted">
                                          等待结果
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      ) : null}
                    </React.Fragment>
                  ))}

                  {/* 编辑模式和操作按钮 */}
                  {isEditing && finalAssistant ? (
                    <div className="message-edit-container">
                      <textarea
                        ref={editTextAreaRef}
                        className="message-edit-textarea"
                        value={editingContent}
                        onChange={(e) => setEditingContent(e.target.value)}
                        autoFocus
                        rows={1}
                      />
                      <div className="message-edit-actions">
                        <button
                          className="message-action-btn save-btn"
                          onClick={() => handleSaveEdit(finalAssistant.id)}
                          disabled={!editingContent.trim()}
                        >
                          保存
                        </button>
                        <button
                          className="message-action-btn cancel-btn"
                          onClick={handleCancelEdit}
                        >
                          取消
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="message-actions">
                      <button
                        className="message-action-btn"
                        onClick={() => {
                          const allContent = assistantMessages
                            .map((m) => m.content)
                            .filter(Boolean)
                            .join("\n\n");
                          handleCopyMessage(allContent);
                        }}
                        title="复制消息"
                        disabled={isLoading}
                      >
                        <Copy size={14} />
                      </button>
                      <button
                        className="message-action-btn"
                        onClick={() =>
                          finalAssistant &&
                          handleEditMessage(
                            finalAssistant.id,
                            finalAssistant.content,
                          )
                        }
                        title="编辑消息"
                        disabled={isLoading || !finalAssistant}
                      >
                        <Edit2 size={14} />
                      </button>
                      <button
                        className="message-action-btn"
                        onClick={() => handleRegenerateBundle(item.startIndex)}
                        title="重新生成"
                        disabled={isLoading || !finalAssistant}
                      >
                        <RefreshCw size={14} />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
            {isLoading && (
              <div className="loading-indicator">AI 正在思考...</div>
            )}
            {depthLimitPrompt && (
              <div className="depth-limit-prompt">
                <div className="depth-limit-content">
                  <div className="depth-limit-icon">⚠️</div>
                  <div className="depth-limit-text">
                    <div className="depth-limit-title">
                      已达到工具调用深度限制（{maxToolCallDepth} 轮）
                    </div>
                    <div className="depth-limit-message">
                      是否继续生成？继续后限制次数将重新计数。
                    </div>
                  </div>
                </div>
                <div className="depth-limit-actions">
                  <button
                    className="depth-limit-button continue"
                    onClick={handleContinueAfterDepthLimit}
                    disabled={isLoading}
                  >
                    继续生成
                  </button>
                  <button
                    className="depth-limit-button stop"
                    onClick={handleStopAfterDepthLimit}
                    disabled={isLoading}
                  >
                    停止
                  </button>
                </div>
              </div>
            )}
          </div>
          <div ref={messagesEndRef} />
        </div>
        <div className="input-area">
          <select
            value={model}
            onChange={(e) => setModel(e.target.value)}
            className="chat-input"
            style={{ maxWidth: "280px" }}
            disabled={isLoading}
          >
            <option value="mistralai/devstral-2512:free">
              Mistral: Devstral 2 2512 (free)
            </option>
            <option value="tngtech/deepseek-r1t2-chimera:free">
              TNG: DeepSeek R1T2 Chimera (free)
            </option>
            {customModels.trim() && (
              <optgroup label="自定义模型">
                {customModels
                  .split("\n")
                  .filter((line) => line.trim())
                  .map((customModel) => (
                    <option key={customModel} value={customModel.trim()}>
                      {customModel.trim()}
                    </option>
                  ))}
              </optgroup>
            )}
          </select>
          <textarea
            ref={textareaRef}
            className="chat-input"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="输入消息..."
            disabled={isLoading || !activeSession}
            rows={1}
          />
          <button
            className="send-button"
            onClick={handleSendMessage}
            disabled={isLoading || !inputValue.trim() || !activeSession}
          >
            发送
          </button>
        </div>
      </div>

      {/* 设置侧栏 */}
      {settingsOpen && (
        <aside className="settings-sidebar">
          <div className="settings-header">
            <div className="sidebar-title">设置</div>
            <button
              className="close-btn"
              onClick={() => setSettingsOpen(false)}
              title="关闭"
            >
              <X size={18} />
            </button>
          </div>

          <div className="settings-content">
            {/* Agent模式 */}
            <div className="settings-section">
              <label className="settings-label">
                <input
                  type="checkbox"
                  checked={agentMode}
                  onChange={(e) => setAgentMode(e.target.checked)}
                  className="settings-checkbox"
                />
                <span>启用 Agent 模式</span>
              </label>
              <div className="settings-hint">允许AI调用工具查询积木信息</div>
            </div>

            {/* TOON 格式 */}
            <div className="settings-section">
              <label className="settings-label">
                <input
                  type="checkbox"
                  checked={useToonFormat}
                  onChange={(e) => setUseToonFormat(e.target.checked)}
                  className="settings-checkbox"
                />
                <span>启用 TOON 格式</span>
              </label>
              <div className="settings-hint">
                使用紧凑的 TOON 格式编码工具调用结果，减少 token 使用
              </div>
            </div>

            {/* 渲染Markdown */}
            <div className="settings-section">
              <label className="settings-label">
                <input
                  type="checkbox"
                  checked={renderMarkdown}
                  onChange={(e) => setRenderMarkdown(e.target.checked)}
                  className="settings-checkbox"
                />
                <span>渲染 Markdown</span>
              </label>
              <div className="settings-hint">
                关闭后将显示原始文本，方便调试
              </div>
            </div>

            {/* 启用思考模式 */}
            <div className="settings-section">
              <label className="settings-label">
                <input
                  type="checkbox"
                  checked={enableReasoning}
                  onChange={(e) => setEnableReasoning(e.target.checked)}
                  className="settings-checkbox"
                />
                <span>启用思考模式</span>
              </label>
              <div className="settings-hint">支持推理的模型会先思考再回答</div>
            </div>

            {/* 系统提示词 */}
            <div className="settings-section">
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginBottom: "8px",
                }}
              >
                <label className="settings-label" style={{ margin: 0 }}>
                  系统提示词
                </label>
                <button
                  className="settings-button"
                  style={{ padding: "4px 10px", fontSize: "12px" }}
                  onClick={() => setCustomSystemPrompt(BASE_SYSTEM_PROMPT)}
                  title="将默认提示词加载到编辑框中，可在此基础上修改"
                >
                  加载默认
                </button>
              </div>
              <textarea
                className="settings-textarea"
                value={customSystemPrompt}
                onChange={(e) => setCustomSystemPrompt(e.target.value)}
                placeholder={BASE_SYSTEM_PROMPT}
                rows={6}
              />
              <div className="settings-hint">
                留空使用默认提示词，或点击"加载默认"按钮在默认基础上修改
              </div>
            </div>

            {/* 温度参数 */}
            <div className="settings-section">
              <label className="settings-label">
                温度 (Temperature): {temperature.toFixed(2)}
              </label>
              <input
                type="range"
                min="0"
                max="2"
                step="0.01"
                value={temperature}
                onChange={(e) => setTemperature(parseFloat(e.target.value))}
                className="settings-slider"
              />
              <div className="settings-hint">控制输出的随机性，越高越随机</div>
            </div>

            {/* 最大Tokens */}
            <div className="settings-section">
              <label className="settings-label">最大 Tokens: {maxTokens}</label>
              <input
                type="range"
                min="100"
                max="8000"
                step="100"
                value={maxTokens}
                onChange={(e) => setMaxTokens(parseInt(e.target.value))}
                className="settings-slider"
              />
              <div className="settings-hint">限制AI回复的最大长度</div>
            </div>

            {/* 最大工具调用深度 */}
            <div className="settings-section">
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "12px",
                  marginBottom: "8px",
                }}
              >
                <label className="settings-label" style={{ margin: 0 }}>
                  最大工具调用轮数
                </label>
                <input
                  type="number"
                  min="1"
                  value={maxToolCallDepth}
                  onChange={(e) => {
                    const val = parseInt(e.target.value);
                    if (!isNaN(val) && val >= 1) {
                      setMaxToolCallDepth(val);
                    }
                  }}
                  className="settings-input"
                  style={{ width: "100px" }}
                />
              </div>
              <div className="settings-hint">
                限制智能体模式下连续调用工具的最大轮数，防止无限循环
              </div>
            </div>

            {/* API Key */}
            <div className="settings-section">
              <label className="settings-label">自定义 API Key</label>
              <input
                type="password"
                className="settings-input"
                value={customApiKey}
                onChange={(e) => setCustomApiKey(e.target.value)}
                placeholder="留空使用环境变量中的Key"
              />
              <div className="settings-hint">设置后将覆盖环境变量</div>
            </div>

            {/* 服务提供商地址 */}
            <div className="settings-section">
              <label className="settings-label">服务提供商地址</label>
              <input
                type="text"
                className="settings-input"
                value={customBaseUrl}
                onChange={(e) => setCustomBaseUrl(e.target.value)}
                placeholder="https://openrouter.ai/api/v1"
              />
              <div className="settings-hint">留空使用默认 OpenRouter 地址</div>
            </div>

            {/* 自定义模型列表 */}
            <div className="settings-section">
              <label className="settings-label">自定义模型列表</label>
              <textarea
                className="settings-textarea"
                value={customModels}
                onChange={(e) => setCustomModels(e.target.value)}
                placeholder="每行输入一个模型名称，例如：&#10;gpt-4-turbo&#10;gpt-3.5-turbo&#10;claude-3-opus"
                rows={4}
              />
              <div className="settings-hint">
                添加后将显示在模型选择下拉框中
              </div>
            </div>

            {/* 会话管理 */}
            <div className="settings-section">
              <label className="settings-label">会话管理</label>
              <div className="settings-buttons">
                <button
                  className="settings-button"
                  onClick={handleExportSessions}
                >
                  <Download size={14} />
                  <span>导出会话</span>
                </button>
                <button
                  className="settings-button"
                  onClick={handleImportSessions}
                >
                  <Upload size={14} />
                  <span>导入会话</span>
                </button>
              </div>
            </div>

            {/* 危险操作 */}
            <div className="settings-section danger-section">
              <label className="settings-label">危险操作</label>
              <div className="settings-buttons">
                <button
                  className="settings-button danger-button"
                  onClick={handleClearAllSessions}
                >
                  清除所有会话
                </button>
                <button
                  className="settings-button danger-button"
                  onClick={handleResetSettings}
                >
                  重置所有设置
                </button>
              </div>
            </div>
          </div>
        </aside>
      )}
    </div>
  );
};
