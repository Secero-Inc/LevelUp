import {
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Connection,
  type Edge,
  type EdgeChange,
  type Node,
  type NodeChange,
  type Viewport
} from "@xyflow/react";
import { useCallback, useEffect, useMemo, useState } from "react";
import ActivityNode from "./nodes/ActivityNode";
import CodeNode from "./nodes/CodeNode";
import type {
  ActivityNodeDocument,
  CanvasDocument,
  CanvasEdgeDocument,
  CanvasNodeDocument,
  CodeLanguage,
  CodeNodeDocument
} from "./types";

type ActivityNodeData = {
  kind: "activity";
  label: string;
  details: string;
  createdAt: string;
  updatedAt: string;
  onChange: (patch: { label?: string; details?: string }) => void;
  onQuickAdd: (direction: "right" | "bottom") => void;
};

type CodeNodeData = {
  kind: "code";
  title: string;
  language: CodeLanguage;
  code: string;
  createdAt: string;
  updatedAt: string;
  onChange: (patch: {
    title?: string;
    language?: CodeLanguage;
    code?: string;
  }) => void;
};

type FlowNode = Node<ActivityNodeData | CodeNodeData>;
type FlowEdge = Edge;
type DocumentHeader = Omit<CanvasDocument, "nodes" | "edges" | "viewport"> & {
  viewport: Viewport;
};

const nodeTypes = {
  activity: ActivityNode,
  code: CodeNode
};

function createId(prefix: string) {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

function CanvasEditor() {
  const reactFlow = useReactFlow();
  const [docHeader, setDocHeader] = useState<DocumentHeader | null>(null);
  const [nodes, setNodes] = useState<FlowNode[]>([]);
  const [edges, setEdges] = useState<FlowEdge[]>([]);
  const [status, setStatus] = useState("Loading canvas...");
  const [dirty, setDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [viewportState, setViewportState] = useState<Viewport>({
    x: 0,
    y: 0,
    zoom: 1
  });

  const updateNodeData = useCallback(
    (
      nodeId: string,
      updater: (current: ActivityNodeData | CodeNodeData) => ActivityNodeData | CodeNodeData
    ) => {
      setNodes((currentNodes) =>
        currentNodes.map((node) =>
          node.id === nodeId
            ? {
                ...node,
                data: updater(node.data as ActivityNodeData | CodeNodeData)
              }
            : node
        )
      );
      setDirty(true);
    },
    []
  );

  const addActivityNode = useCallback(
    (
      position: { x: number; y: number },
      options: { connectFromId?: string } = {}
    ) => {
      const timestamp = new Date().toISOString();
      const nodeId = createId("activity");

      const nextNode: FlowNode = {
        id: nodeId,
        type: "activity",
        position,
        style: { width: 220 },
        data: {
          kind: "activity",
          label: "New activity",
          details: "",
          createdAt: timestamp,
          updatedAt: timestamp,
          onChange: (patch) => {
            updateNodeData(nodeId, (current) => ({
              ...(current as ActivityNodeData),
              ...patch,
              updatedAt: new Date().toISOString()
            }));
          },
          onQuickAdd: (direction) => {
            const offset =
              direction === "right" ? { x: 280, y: 0 } : { x: 0, y: 170 };
            const sourceNode = reactFlow.getNode(nodeId);
            const origin = sourceNode?.position ?? position;
            addActivityNode(
              { x: origin.x + offset.x, y: origin.y + offset.y },
              { connectFromId: nodeId }
            );
          }
        }
      };

      setNodes((currentNodes) => [...currentNodes, nextNode]);
      if (options.connectFromId) {
        const sourceId = options.connectFromId;
        setEdges((currentEdges) => [
          ...currentEdges,
          {
            id: createId("edge"),
            source: sourceId,
            target: nodeId,
            label: "",
            animated: false
          }
        ]);
      }
      setDirty(true);
    },
    [reactFlow, updateNodeData]
  );

  const addCodeNode = useCallback(
    (position: { x: number; y: number }) => {
      const timestamp = new Date().toISOString();
      const nodeId = createId("code");

      const nextNode: FlowNode = {
        id: nodeId,
        type: "code",
        position,
        style: { width: 420 },
        data: {
          kind: "code",
          title: "Example snippet",
          language: "typescript",
          code: "export function example() {\n  return \"LevelUp\";\n}\n",
          createdAt: timestamp,
          updatedAt: timestamp,
          onChange: (patch) => {
            updateNodeData(nodeId, (current) => ({
              ...(current as CodeNodeData),
              ...patch,
              updatedAt: new Date().toISOString()
            }));
          }
        }
      };

      setNodes((currentNodes) => [...currentNodes, nextNode]);
      setDirty(true);
    },
    [updateNodeData]
  );

  const buildFlowNode = useCallback(
    (documentNode: CanvasNodeDocument): FlowNode => {
      if (documentNode.type === "activity") {
        return {
          id: documentNode.id,
          type: "activity",
          position: documentNode.position,
          width: documentNode.size?.width,
          height: documentNode.size?.height,
          style: { width: documentNode.size?.width ?? 220 },
          data: {
            kind: "activity",
            label: documentNode.label,
            details: documentNode.details,
            createdAt: documentNode.createdAt,
            updatedAt: documentNode.updatedAt,
            onChange: (patch) => {
              updateNodeData(documentNode.id, (current) => ({
                ...(current as ActivityNodeData),
                ...patch,
                updatedAt: new Date().toISOString()
              }));
            },
            onQuickAdd: (direction) => {
              const offset =
                direction === "right" ? { x: 280, y: 0 } : { x: 0, y: 170 };
              addActivityNode(
                {
                  x: documentNode.position.x + offset.x,
                  y: documentNode.position.y + offset.y
                },
                { connectFromId: documentNode.id }
              );
            }
          }
        };
      }

      return {
        id: documentNode.id,
        type: "code",
        position: documentNode.position,
        width: documentNode.size?.width,
        height: documentNode.size?.height,
        style: { width: documentNode.size?.width ?? 420 },
        data: {
          kind: "code",
          title: documentNode.title,
          language: documentNode.language,
          code: documentNode.code,
          createdAt: documentNode.createdAt,
          updatedAt: documentNode.updatedAt,
          onChange: (patch) => {
            updateNodeData(documentNode.id, (current) => ({
              ...(current as CodeNodeData),
              ...patch,
              updatedAt: new Date().toISOString()
            }));
          }
        }
      };
    },
    [addActivityNode, updateNodeData]
  );

  const loadDocument = useCallback(async () => {
    try {
      const response = await fetch("/api/docs/main");
      if (!response.ok) {
        throw new Error(`Unable to load LevelUp doc (${response.status})`);
      }

      const payload = (await response.json()) as CanvasDocument;
      setDocHeader({
        ...payload,
        viewport: payload.viewport
      });
      setNodes(payload.nodes.map(buildFlowNode));
      setEdges(
        payload.edges.map((edge) => ({
          id: edge.id,
          source: edge.source,
          target: edge.target,
          label: edge.label
        }))
      );
      setViewportState(payload.viewport);
      setDirty(false);
      setHasLoaded(true);
      setStatus(`Loaded ${payload.title}`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Failed to load canvas");
    }
  }, [buildFlowNode]);

  useEffect(() => {
    void loadDocument();
  }, [loadDocument]);

  useEffect(() => {
    if (!hasLoaded) {
      return;
    }

    reactFlow.setViewport(viewportState, { duration: 0 });
  }, [hasLoaded, reactFlow, viewportState]);

  const serializeDocument = useCallback((): CanvasDocument | null => {
    if (!docHeader) {
      return null;
    }

    const serializedNodes: CanvasNodeDocument[] = nodes.map((node) => {
      const width = node.width ?? Number.parseInt(String(node.style?.width ?? 220), 10);
      const height = node.height ?? (node.type === "code" ? 280 : 140);

      if ((node.data as ActivityNodeData).kind === "activity") {
        const data = node.data as ActivityNodeData;
        const activityNode: ActivityNodeDocument = {
          id: node.id,
          type: "activity",
          label: data.label,
          details: data.details,
          position: node.position,
          size: { width, height },
          createdAt: data.createdAt,
          updatedAt: data.updatedAt
        };

        return activityNode;
      }

      const data = node.data as CodeNodeData;
      const codeNode: CodeNodeDocument = {
        id: node.id,
        type: "code",
        title: data.title,
        language: data.language,
        code: data.code,
        position: node.position,
        size: { width, height },
        createdAt: data.createdAt,
        updatedAt: data.updatedAt
      };

      return codeNode;
    });

    const serializedEdges: CanvasEdgeDocument[] = edges.map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      label: edge.label ? String(edge.label) : "",
      createdAt: new Date().toISOString()
    }));

    return {
      ...docHeader,
      updatedAt: new Date().toISOString(),
      viewport: reactFlow.getViewport(),
      nodes: serializedNodes,
      edges: serializedEdges
    };
  }, [docHeader, edges, nodes, reactFlow]);

  const saveDocument = useCallback(async () => {
    const documentToSave = serializeDocument();
    if (!documentToSave) {
      return;
    }

    setIsSaving(true);
    setStatus("Saving canvas...");

    try {
      const response = await fetch(`/api/docs/${documentToSave.id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(documentToSave)
      });

      if (!response.ok) {
        throw new Error(`Unable to save LevelUp doc (${response.status})`);
      }

      const savedDocument = (await response.json()) as CanvasDocument;
      setDocHeader({
        ...savedDocument,
        viewport: savedDocument.viewport
      });
      setDirty(false);
      setStatus(`Saved ${savedDocument.title} at ${new Date().toLocaleTimeString()}`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Failed to save canvas");
    } finally {
      setIsSaving(false);
    }
  }, [serializeDocument]);

  useEffect(() => {
    if (!dirty || !hasLoaded) {
      return;
    }

    const timeout = window.setTimeout(() => {
      void saveDocument();
    }, 900);

    return () => window.clearTimeout(timeout);
  }, [dirty, hasLoaded, saveDocument]);

  const onNodesChange = useCallback((changes: NodeChange<FlowNode>[]) => {
    setNodes((currentNodes) => applyNodeChanges(changes, currentNodes));
    setDirty(true);
  }, []);

  const onEdgesChange = useCallback((changes: EdgeChange<FlowEdge>[]) => {
    setEdges((currentEdges) => applyEdgeChanges(changes, currentEdges));
    setDirty(true);
  }, []);

  const onConnect = useCallback((connection: Connection) => {
    setEdges((currentEdges) =>
      addEdge({ ...connection, id: createId("edge"), label: "" }, currentEdges)
    );
    setDirty(true);
  }, []);

  const onPaneClick = useCallback(
    (event: React.MouseEvent) => {
      if (event.detail !== 2) {
        return;
      }
      const position = reactFlow.screenToFlowPosition({
        x: event.clientX,
        y: event.clientY
      });
      addActivityNode(position);
    },
    [addActivityNode, reactFlow]
  );

  const addNodeAtViewportCenter = useCallback(
    (kind: "activity" | "code") => {
      const position = reactFlow.screenToFlowPosition({
        x: window.innerWidth / 2,
        y: window.innerHeight / 2
      });

      if (kind === "activity") {
        addActivityNode(position);
      } else {
        addCodeNode(position);
      }
    },
    [addActivityNode, addCodeNode, reactFlow]
  );

  const statusTone = useMemo(() => {
    if (isSaving) {
      return "app-shell__status--saving";
    }

    return dirty ? "app-shell__status--dirty" : "app-shell__status--clean";
  }, [dirty, isSaving]);

  return (
    <div className="app-shell">
      <header className="app-shell__header">
        <div>
          <p className="app-shell__eyebrow">Local-first visual documentation</p>
          <h1>{docHeader?.title ?? "LevelUp"}</h1>
          <p className="app-shell__subtitle">
            Users and agents both edit the same repo-backed canvas.
          </p>
        </div>
        <div className={`app-shell__status ${statusTone}`}>{status}</div>
      </header>

      <div className="canvas-frame">
        <ReactFlow
          nodeTypes={nodeTypes}
          nodes={nodes}
          edges={edges}
          fitView
          panOnDrag
          zoomOnPinch
          onPaneClick={onPaneClick}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onMoveEnd={(_, viewport) => {
            setViewportState(viewport);
            setDirty(true);
          }}
        >
          <MiniMap pannable zoomable />
          <Controls />
          <Background
            variant={BackgroundVariant.Dots}
            gap={20}
            size={1}
            color="#d6d9e4"
          />
        </ReactFlow>
      </div>

      <div className="toolbar">
        <button type="button" onClick={() => addNodeAtViewportCenter("activity")}>
          Add activity box
        </button>
        <button type="button" onClick={() => addNodeAtViewportCenter("code")}>
          Add code block
        </button>
        <button type="button" onClick={() => void saveDocument()}>
          Save now
        </button>
        <button type="button" onClick={() => void loadDocument()}>
          Reload from repo
        </button>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ReactFlowProvider>
      <CanvasEditor />
    </ReactFlowProvider>
  );
}
