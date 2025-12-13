import React, { useEffect, useRef, useState } from "react";
import { OpenRouter } from "@openrouter/sdk";
import { MarkdownRenderer } from "./MarkdownRenderer";
import { Copy, Edit2, RefreshCw, ChevronDown } from "lucide-react";
import "./ChatInterface.css";

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  thinking?: string;
}

interface ChatSession {
  id: string;
  title: string;
  messages: Message[];
  createdAt: number;
}

export const ChatInterface: React.FC = () => {
  const STORAGE_KEY = "chat_sessions_v1";

  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [inputValue, setInputValue] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [model, setModel] = useState<string>("mistralai/devstral-2512:free");
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editingContent, setEditingContent] = useState("");
  const [isInitialized, setIsInitialized] = useState(false);
  const [thinkingExpanded, setThinkingExpanded] = useState<
    Record<string, boolean>
  >({});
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
  const messages = activeSession?.messages || [];

  const systemMessage = {
    role: "system" as const,
    content:
      "你是一个友好的编程助手，专门帮助用户学习Scratch编程。当用户要求提供Scratch脚本代码时，使用<scratchblocks></scratchblocks>标签（多行）或<sb></sb>标签（行内）来渲染Scratch块。代码使用用户的语言编写。",
  };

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
  ) => ({
    model,
    stream: true as const,
    messages: [systemMessage, ...history],
    ...(isReasoningModel(model)
      ? { reasoning: { effort: "medium" as const } }
      : {}),
  });

  const createClient = (apiKey: string) =>
    new OpenRouter({
      apiKey,
      serverURL: "https://openrouter.ai/api/v1",
      httpReferer: window.location.origin,
      xTitle: "Scratch AI Studio",
    });

  const streamCompletion = async (
    apiKey: string,
    history: Array<{ role: "user" | "assistant"; content: string }>,
    sessionId: string,
    aiResponseId: string,
  ) => {
    const client = createClient(apiKey);
    const stream = await client.chat.send(buildChatBody(history));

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
    if (messages.length > prevMessagesLength.current) {
      scrollToBottom("smooth");
    }
    prevMessagesLength.current = messages.length;
  }, [messages]);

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
        JSON.stringify({ sessions, activeSessionId, model }),
      );
    } catch (err) {
      console.error("Failed to save chat history:", err);
    }
  }, [sessions, activeSessionId, model, isInitialized]);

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

      await streamCompletion(
        apiKey,
        [
          ...messages.map((m) => ({ role: m.role, content: m.content })),
          { role: "user", content: userMessage.content },
        ],
        sessionId,
        aiResponseId,
      );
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

      await streamCompletion(
        apiKey,
        [...messagesToSend.map((m) => ({ role: m.role, content: m.content }))],
        sessionId,
        aiResponseId,
      );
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
                消息 {session.messages.length}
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
            <span className="history-count">消息 {messages.length}</span>
          </div>
          <div className="toolbar-actions">
            <button
              className="secondary-button"
              onClick={handleClearMessages}
              disabled={isLoading || messages.length === 0}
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
            {messages.map((msg, index) => (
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
