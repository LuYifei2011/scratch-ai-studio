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
  const isScratch = language === "scratchblocks" || language === "sb";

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

    // 处理行内 sb 标签
    text = text.replace(/<sb>(.*?)<\/sb>/g, (_, code) => {
      return `\`${code}\`{.sb}`;
    });

    return text;
  };

  const processedContent = processContent(content);

  return (
    <ReactMarkdown
      components={{
        code: (props) => {
          const { inline, className, children } = props as {
            inline?: boolean;
            className?: string;
            children: React.ReactNode;
          };
          const codeText = Array.isArray(children)
            ? children.join("")
            : String(children ?? "");

          if (inline) {
            if (className === "language-sb") {
              return <InlineScratchBlock code={codeText} />;
            }
            return <code>{children}</code>;
          }

          const match = /language-(\w+)/.exec(className || "");
          const language = match ? match[1] : "";

          return (
            <CodeBlock language={language} code={codeText.replace(/\n$/, "")} />
          );
        },
        pre: (props) => {
          // Unwrap pre, let CodeBlock handle the container
          return <>{props.children}</>;
        },
      }}
    >
      {processedContent}
    </ReactMarkdown>
  );
};
