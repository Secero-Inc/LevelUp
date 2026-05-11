import { memo } from "react";
import { Handle, NodeResizer, Position, type NodeProps } from "@xyflow/react";
import Editor from "@monaco-editor/react";
import type { CodeLanguage } from "../types";

type CodeNodeData = {
  title: string;
  language: CodeLanguage;
  code: string;
  onChange: (patch: {
    title?: string;
    language?: CodeLanguage;
    code?: string;
  }) => void;
};

const monacoLanguageMap: Record<CodeLanguage, string> = {
  plaintext: "plaintext",
  json: "json",
  markdown: "markdown",
  javascript: "javascript",
  typescript: "typescript",
  csharp: "csharp",
  cpp: "cpp"
};

function CodeNode({ data, selected }: NodeProps) {
  const typedData = data as CodeNodeData;

  return (
    <div className={`code-node ${selected ? "selected" : ""}`}>
      <NodeResizer minWidth={360} minHeight={220} isVisible={selected} />
      <Handle type="target" position={Position.Left} />
      <Handle type="source" position={Position.Right} />

      <div className="code-node__header">
        <input
          className="code-node__title"
          value={typedData.title}
          onChange={(event) => typedData.onChange({ title: event.target.value })}
          placeholder="Code block title"
        />
        <select
          className="code-node__language"
          value={typedData.language}
          onChange={(event) =>
            typedData.onChange({ language: event.target.value as CodeLanguage })
          }
        >
          <option value="plaintext">Text</option>
          <option value="json">JSON</option>
          <option value="markdown">Markdown</option>
          <option value="javascript">JavaScript</option>
          <option value="typescript">TypeScript</option>
          <option value="csharp">C#</option>
          <option value="cpp">C++</option>
        </select>
      </div>

      <div className="code-node__editor">
        <Editor
          height="200px"
          language={monacoLanguageMap[typedData.language]}
          theme="vs-light"
          value={typedData.code}
          options={{
            minimap: { enabled: false },
            fontSize: 13,
            wordWrap: "on",
            scrollBeyondLastLine: false
          }}
          onChange={(value) => typedData.onChange({ code: value ?? "" })}
        />
      </div>
    </div>
  );
}

export default memo(CodeNode);
