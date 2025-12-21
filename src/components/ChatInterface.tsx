import React, { useEffect, useMemo, useRef, useState } from "react";
import OpenAI from "openai";
import { MarkdownRenderer } from "./MarkdownRenderer";
import { Copy, Edit2, RefreshCw, ChevronDown } from "lucide-react";
import blocksInfo from "../libs/blocks-info";
import "./ChatInterface.css";

type ToolCall = OpenAI.Chat.Completions.ChatCompletionMessageToolCall;
type ChatCompletionMessageParam = OpenAI.Chat.Completions.ChatCompletionMessageParam;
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
      const pool = normalizeText([block.id, block.description || "", zh].join("\n"));

      // 所有词片段都需命中，支持中文分字和英文/数字分词
      const isMatch = tokens.every((token) => pool.includes(token));
      if (isMatch) {
        matches.push({ block, category: group.category });
      }
    });
  });

  return matches.slice(0, Math.min(Math.max(limit, 1), 20));
};

const runLocalTool = (name: string, args: unknown) => {
  if (name !== "search_block_info") {
    return `不支持的工具：${name}`;
  }

  const limitRaw = (args as { limit?: number })?.limit;
  const queryRaw = (args as { query?: string })?.query ?? "";
  const limit = typeof limitRaw === "number" ? limitRaw : 5;
  const results = searchBlocks(queryRaw, limit);

  if (results.length === 0) {
    return `未找到与“${queryRaw}”相关的积木。可尝试提供积木中文文案或积木 id。`;
  }

  const raw = results.map(({ block, category }) => ({ category, ...block }));
  return JSON.stringify(raw, null, 2);
};

const getSystemMessage = (agentEnabled: boolean): ChatCompletionMessageParam => ({
  role: "system",
  content: agentEnabled
    ? `${BASE_SYSTEM_PROMPT}\n- 如需查询积木含义、参数或类别，请调用工具 search_block_info 并基于返回结果作答。`
    : BASE_SYSTEM_PROMPT,
});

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
  const [agentMode, setAgentMode] = useState(false);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editingContent, setEditingContent] = useState("");
  const [isInitialized, setIsInitialized] = useState(false);
  const [thinkingExpanded, setThinkingExpanded] = useState<
    Record<string, boolean>
  >({});
  const [toolExpanded, setToolExpanded] = useState<Record<string, boolean>>({});
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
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
  const visibleMessages = useMemo(
    () => messages.filter((msg) => msg.role !== "tool"),
    [messages],
  );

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
    () => getSystemMessage(agentMode),
    [agentMode],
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

  const isReasoningModel = (modelId: string) =>
    /deepseek/i.test(modelId) && /r1/i.test(modelId);

  const buildChatBody = (
    history: Array<{ role: "user" | "assistant"; content: string }>,
    agentEnabled = false,
  ) => ({
    model,
    stream: true as const,
    messages: [agentEnabled ? getSystemMessage(true) : systemMessage, ...history],
    ...(isReasoningModel(model)
      ? { reasoning: { effort: "medium" as const } }
      : {}),
  });

  const createClient = (apiKey: string) =>
    new OpenAI({
      apiKey,
      baseURL: "https://openrouter.ai/api/v1",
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
      getSystemMessage(true),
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
      const delta = (choice?.delta ?? {}) as OpenAI.Chat.Completions.ChatCompletionChunk["choices"][number]["delta"];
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
          if (callDelta.function?.name) target.function.name = callDelta.function.name;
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
                  ? { ...msg, role: "assistant" as const, content: fullContent, toolCalls }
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
  ) => {
    let workingHistory = [...history];

    // Pass 1: let model decide tool calls
    const pass1 = await streamAgentPass(
      apiKey,
      workingHistory,
      sessionId,
      aiResponseId,
    );

    const assistantRecord: Message = {
      id: aiResponseId,
      role: "assistant",
      content: pass1.content || "",
      toolCalls: pass1.toolCalls.length
        ? pass1.toolCalls.map((t, idx) => ({
            id: t.id || `${aiResponseId}-tool-${idx}`,
            type: "function" as const,
            function: {
              name: t.function.name || "",
              arguments: t.function.arguments,
            },
          }))
        : undefined,
    };

    if (pass1.finishReason === "tool_calls" && assistantRecord.toolCalls?.length) {
      setThinkingExpanded((prev) => ({ ...prev, [aiResponseId]: false }));

      const toolMessages = assistantRecord.toolCalls.map((call) => {
        const parsedArgs = safeJsonParse(call.function.arguments || "{}") || {};
        const result = runLocalTool(call.function.name, parsedArgs);

        return {
          id: `tool-${call.id}`,
          role: "tool",
          content: result,
          toolCallId: call.id,
          name: call.function.name,
        } as Message;
      });

      // Persist tool results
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

      const nextAssistantId = `${aiResponseId}-final`;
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

      // Pass 2: final answer after tools
      await streamAgentPass(
        apiKey,
        workingHistory,
        sessionId,
        nextAssistantId,
      );

      setThinkingExpanded((prev) => ({ ...prev, [nextAssistantId]: false }));
      return;
    }

    // No tools path, just finalize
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
    if (visibleMessages.length > prevMessagesLength.current) {
      scrollToBottom("smooth");
    }
    prevMessagesLength.current = visibleMessages.length;
  }, [visibleMessages]);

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
        JSON.stringify({ sessions, activeSessionId, model, agentMode }),
      );
    } catch (err) {
      console.error("Failed to save chat history:", err);
    }
  }, [sessions, activeSessionId, model, agentMode, isInitialized]);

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
      if (!apiKey) {
        throw new Error("缺少 VITE_OPENROUTER_API_KEY，请在 .env 中配置");
      }

      if (agentMode) {
        await runAgentTurn(apiKey, conversation, sessionId, aiResponseId);
      } else {
        await streamCompletion(
          apiKey,
          toSendableHistory(conversation),
          sessionId,
          aiResponseId,
        );
      }
    } catch (error) {
      console.error("Error sending message:", error);
      const errorMessage = `调用失败：${error instanceof Error ? error.message : "未知错误"}`;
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

  const handleRegenerateMessage = async (messageId: string) => {
    if (!activeSession || isLoading) return;

    const sessionId = activeSession.id;
    const messageIndex = activeSession.messages.findIndex(
      (m) => m.id === messageId,
    );
    if (messageIndex === -1) return;

    const message = activeSession.messages[messageIndex];

    // 只能对 assistant 消息重新生成
    if (message.role !== "assistant") return;

    // 删除当前消息及之后的所有消息
    setSessions((prev) =>
      prev.map((s) =>
        s.id === sessionId
          ? { ...s, messages: s.messages.slice(0, messageIndex) }
          : s,
      ),
    );

    // 从前一条用户消息重新生成
    await regenerateFromMessage(sessionId, messageIndex - 1);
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
      if (!apiKey) {
        throw new Error("缺少 VITE_OPENROUTER_API_KEY，请在 .env 中配置");
      }

      const messagesToSend = session.messages.slice(0, fromIndex + 1);

      if (agentMode) {
        await runAgentTurn(apiKey, messagesToSend, sessionId, aiResponseId);
      } else {
        await streamCompletion(
          apiKey,
          toSendableHistory(messagesToSend),
          sessionId,
          aiResponseId,
        );
      }
    } catch (error) {
      console.error("Error regenerating message:", error);
      const errorMessage = `调用失败：${error instanceof Error ? error.message : "未知错误"}`;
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
            <span className="history-count">消息 {visibleMessages.length}</span>
          </div>
          <div className="toolbar-actions">
            <button
              className="secondary-button"
              onClick={handleClearMessages}
              disabled={isLoading || visibleMessages.length === 0}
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
          </div>
        </div>

        <div className="messages-area">
          <div ref={messagesContainerRef} className="messages-list">
            {visibleMessages.map((msg, index) => (
              <div key={msg.id} className={`message-wrapper ${msg.role}`}>
                {editingMessageId === msg.id ? (
                  <div className="message-edit-container">
                    <textarea
                      className="message-edit-textarea"
                      value={editingContent}
                      onChange={(e) => setEditingContent(e.target.value)}
                      autoFocus
                    />
                    <div className="message-edit-actions">
                      <button
                        className="message-action-btn save-btn"
                        onClick={() => handleSaveEdit(msg.id)}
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
                    {msg.role === "assistant" && msg.thinking && (
                      <div className="thinking-bubble">
                        <div className="thinking-header">
                          <div className="thinking-label">思考</div>
                          <button
                            className="thinking-toggle-btn"
                            onClick={() =>
                              setThinkingExpanded((prev) => ({
                                ...prev,
                                [msg.id]: !(prev[msg.id] ?? false),
                              }))
                            }
                            aria-expanded={thinkingExpanded[msg.id] ?? false}
                            title={
                              (thinkingExpanded[msg.id] ?? false)
                                ? "折叠思考"
                                : "展开思考"
                            }
                          >
                            <ChevronDown
                              size={14}
                              className={`thinking-toggle-icon ${(thinkingExpanded[msg.id] ?? false) ? "" : "collapsed"}`}
                            />
                            <span>
                              {(thinkingExpanded[msg.id] ?? false)
                                ? "收起"
                                : "展开"}
                            </span>
                          </button>
                        </div>
                        {(thinkingExpanded[msg.id] ?? false) && (
                          <div className="thinking-content">
                            <MarkdownRenderer content={msg.thinking} />
                          </div>
                        )}
                      </div>
                    )}
                    <div className={`message ${msg.role}`}>
                      {msg.role === "assistant" && msg.toolCalls?.length ? (
                        <div className="tool-call-block">
                          <div className="tool-call-header">
                            <div className="tool-call-title">工具调用</div>
                            <button
                              className="tool-call-toggle"
                              onClick={() =>
                                setToolExpanded((prev) => ({
                                  ...prev,
                                  [msg.id]: !(prev[msg.id] ?? false),
                                }))
                              }
                              aria-expanded={toolExpanded[msg.id] ?? false}
                            >
                              {(toolExpanded[msg.id] ?? false) ? "收起" : "展开"}
                            </button>
                          </div>
                          {(toolExpanded[msg.id] ?? false) &&
                            msg.toolCalls.map((call) => {
                              const result = toolResults[call.id];
                              return (
                                <div key={call.id} className="tool-call-item">
                                  <div className="tool-call-meta">
                                    <span className="tool-name">{call.function.name}</span>
                                    <span className="tool-args">{call.function.arguments}</span>
                                  </div>
                                  <div className="tool-call-result">
                                    {result?.content ? (
                                      <MarkdownRenderer content={result.content} />
                                    ) : (
                                      <span className="tool-call-muted">等待结果</span>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                        </div>
                      ) : null}
                      <MarkdownRenderer content={msg.content} />
                    </div>
                    <div className="message-actions">
                      <button
                        className="message-action-btn"
                        onClick={() => handleCopyMessage(msg.content)}
                        title="复制消息"
                        disabled={isLoading}
                      >
                        <Copy size={14} />
                      </button>
                      <button
                        className="message-action-btn"
                        onClick={() => handleEditMessage(msg.id, msg.content)}
                        title="编辑消息"
                        disabled={isLoading}
                      >
                        <Edit2 size={14} />
                      </button>
                      {msg.role === "assistant" && index > 0 && (
                        <button
                          className="message-action-btn"
                          onClick={() => handleRegenerateMessage(msg.id)}
                          title="重新生成"
                          disabled={isLoading}
                        >
                          <RefreshCw size={14} />
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            ))}
            {isLoading && (
              <div className="loading-indicator">AI 正在思考...</div>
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
          </select>
          <label className="agent-toggle">
            <input
              type="checkbox"
              checked={agentMode}
              onChange={(e) => setAgentMode(e.target.checked)}
              disabled={isLoading}
            />
            <span>Agent工具</span>
          </label>
          <input
            type="text"
            className="chat-input"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="输入消息..."
            disabled={isLoading || !activeSession}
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
    </div>
  );
};
