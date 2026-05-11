export type CodeLanguage =
  | "plaintext"
  | "json"
  | "markdown"
  | "javascript"
  | "typescript"
  | "csharp"
  | "cpp";

export type ActivityNodeDocument = {
  id: string;
  type: "activity";
  label: string;
  details: string;
  position: { x: number; y: number };
  size?: { width: number; height: number };
  createdAt: string;
  updatedAt: string;
};

export type CodeNodeDocument = {
  id: string;
  type: "code";
  title: string;
  language: CodeLanguage;
  code: string;
  position: { x: number; y: number };
  size?: { width: number; height: number };
  createdAt: string;
  updatedAt: string;
};

export type CanvasNodeDocument = ActivityNodeDocument | CodeNodeDocument;

export type CanvasEdgeDocument = {
  id: string;
  source: string;
  target: string;
  label: string;
  createdAt: string;
};

export type CanvasDocument = {
  schemaVersion: number;
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  viewport: { x: number; y: number; zoom: number };
  metadata: {
    source: "user" | "agent" | "system";
    description: string;
  };
  nodes: CanvasNodeDocument[];
  edges: CanvasEdgeDocument[];
};
