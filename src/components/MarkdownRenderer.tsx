import React, { useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import scratchblocks from "scratchblocks-plus";
import sbLangs from "scratchblocks-plus/locales/all";

// 加载所有语言
scratchblocks.loadLanguages(sbLangs);

// 获取所有已加载语言的代码
const allLangCodes = Object.keys(scratchblocks.allLanguages);

interface MarkdownRendererProps {
  content: string;
}

const renderBlockSvgHtml = (code: string, inline = false) => {
  const doc = scratchblocks.parse(code, {
    languages: allLangCodes.length > 0 ? allLangCodes : ["en"],
  });
  const view = scratchblocks.newView(doc, {
    style: "scratch3",
    scale: 0.675,
  });
  const svg = view.render();
  svg.classList.add("scratchblocks-style-scratch3");
  if (inline) {
    svg.style.verticalAlign = "middle";
  }
  return svg.outerHTML;
};

const ScratchBlock: React.FC<{ code: string }> = ({ code }) => {
  const svgHtml = useMemo(() => renderBlockSvgHtml(code, false), [code]);
  return <div dangerouslySetInnerHTML={{ __html: svgHtml }} />;
};

const InlineScratchBlock: React.FC<{ code: string }> = ({ code }) => {
  const svgHtml = useMemo(() => renderBlockSvgHtml(code, true), [code]);
  return (
    <span
      style={{ display: "inline-block" }}
      dangerouslySetInnerHTML={{ __html: svgHtml }}
    />
  );
};

const CodeBlock: React.FC<{ language: string; code: string }> = ({
  language,
  code,
}) => {
  const [copied, setCopied] = useState(false);
  const [activeTab, setActiveTab] = useState<"preview" | "code">("preview");

  // 宽松匹配：支持 scratch、scratchblocks、sb（忽略大小写）
  const normalizedLang = language.toLowerCase();
  const isScratch =
    normalizedLang === "scratchblocks" ||
    normalizedLang === "scratch" ||
    normalizedLang === "sb";

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error("Failed to copy:", err);
    }
  };

  return (
    <div className="code-block-wrapper">
      <div className="code-block-header">
        <div className="code-block-info">
          {isScratch ? (
            <div className="scratch-tabs">
              <button
                className={`tab-btn ${activeTab === "preview" ? "active" : ""}`}
                onClick={() => setActiveTab("preview")}
              >
                预览
              </button>
              <button
                className={`tab-btn ${activeTab === "code" ? "active" : ""}`}
                onClick={() => setActiveTab("code")}
              >
                代码
              </button>
            </div>
          ) : (
            <span className="language-label">{language || "text"}</span>
          )}
        </div>
        <button className="copy-btn" onClick={handleCopy}>
          {copied ? "已复制" : "复制"}
        </button>
      </div>
      <div
        className={`code-block-content ${isScratch ? "scratch-content" : ""}`}
      >
        {isScratch && activeTab === "preview" ? (
          <ScratchBlock code={code} />
        ) : (
          <pre>
            <code className={language ? `language-${language}` : ""}>
              {code}
            </code>
          </pre>
        )}
      </div>
    </div>
  );
};

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({
  content,
}) => {
  // 处理 <scratchblocks> 和 <sb> 标签
  const processContent = (text: string): string => {
    // 处理多行 scratchblocks 标签
    text = text.replace(
      /<scratchblocks>([\s\S]*?)<\/scratchblocks>/g,
      (_, code) => {
        const cleanCode = code.trim();
        return `\`\`\`scratchblocks\n${cleanCode}\n\`\`\``;
      },
    );

    // 处理行内 sb 标签 - 使用特殊标记
    text = text.replace(/<sb>(.*?)<\/sb>/g, (_, code) => {
      return `\`__SB_INLINE__${code}__SB_INLINE__\``;
    });

    return text;
  };

  const processedContent = processContent(content);

  return (
    <ReactMarkdown
      components={{
        code: (props) => {
          const { inline, className, children, ...rest } = props as {
            inline?: boolean;
            className?: string;
            children: React.ReactNode;
            [key: string]: unknown;
          };
          const codeText = Array.isArray(children)
            ? children.join("")
            : String(children ?? "");

          // 检查是否有 language- 前缀
          const match = /language-(\w+)/.exec(className || "");
          const language = match ? match[1] : "";
          const normalizedLanguage = language.toLowerCase();

          // 判断是否为代码块：
          // 1. 有 language 类名且不是 sb（sb 是行内块）
          // 2. 或者 inline 明确为 false
          // 3. 或者代码包含换行符（多行代码）且 inline 不是 true
          const isCodeBlock =
            (language && normalizedLanguage !== "sb") ||
            inline === false ||
            (codeText.includes("\n") && inline !== true);

          if (isCodeBlock) {
            return (
              <CodeBlock
                language={language}
                code={codeText.replace(/\n$/, "")}
              />
            );
          }

          // 行内代码或行内 sb 块
          // 检查是否是行内 sb 块（通过特殊标记识别）
          if (
            codeText.startsWith("__SB_INLINE__") &&
            codeText.endsWith("__SB_INLINE__")
          ) {
            const sbCode = codeText.slice(13, -13); // 移除前后的标记
            return <InlineScratchBlock code={sbCode} />;
          }

          // 兼容旧的 className 方式
          if (className === "language-sb") {
            return <InlineScratchBlock code={codeText} />;
          }

          return (
            <code className={className} {...rest}>
              {children}
            </code>
          );
        },
        pre: (props) => {
          const children = props.children as
            | React.ReactElement<{ className?: string; type?: string }>
            | undefined;

          // 检查 children 是否包含我们的 CodeBlock 组件
          // 如果是代码块，CodeBlock 会处理容器，所以这里 unwrap
          // 但要确保这只对 code 元素生效
          if (
            children?.type === "code" ||
            (children?.props?.className &&
              children.props.className.includes("language-"))
          ) {
            return <>{props.children}</>;
          }
          // 对于其他情况，保持 pre 标签
          return <pre>{props.children}</pre>;
        },
      }}
    >
      {processedContent}
    </ReactMarkdown>
  );
};
