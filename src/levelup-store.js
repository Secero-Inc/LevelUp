import { mkdir, readFile, writeFile, appendFile, access } from "node:fs/promises";
import path from "node:path";

export const LEVELUP_DIR = ".levelup";
export const CANVAS_FILE = "canvas.json";
export const EVENTS_FILE = "events.ndjson";

export function getStoreDir(root) {
  return path.join(root, LEVELUP_DIR);
}

export function getStorePath(root) {
  return path.join(getStoreDir(root), CANVAS_FILE);
}

export function getEventsPath(root) {
  return path.join(getStoreDir(root), EVENTS_FILE);
}

export function createId(prefix = "item") {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createDefaultCanvas() {
  const now = new Date().toISOString();
  const discovery = createId("act");
  const implementation = createId("act");
  const agentNote = createId("code");

  return {
    schemaVersion: "0.1.0",
    product: "LevelUp",
    updatedAt: now,
    viewport: {
      x: 80,
      y: 80,
      scale: 1
    },
    nodes: [
      {
        id: discovery,
        type: "activity",
        x: 120,
        y: 140,
        width: 260,
        height: 132,
        text: "Map how the product works in plain, visual steps."
      },
      {
        id: implementation,
        type: "activity",
        x: 480,
        y: 140,
        width: 280,
        height: 132,
        text: "Keep documentation updated as agents and humans change the code."
      },
      {
        id: agentNote,
        type: "code",
        x: 290,
        y: 360,
        width: 460,
        height: 260,
        language: "markdown",
        code: "## Agent note\n\nLevelUp stores visual docs in `.levelup/canvas.json` so documentation can be reviewed, branched, merged, and updated like source code."
      }
    ],
    edges: [
      {
        id: createId("edge"),
        from: discovery,
        to: implementation,
        label: "keeps current"
      }
    ],
    meta: {
      createdAt: now,
      description: "Repo-native visual documentation canvas for humans and AI agents."
    }
  };
}

async function pathExists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

export async function ensureStore(root) {
  const storeDir = getStoreDir(root);
  const storePath = getStorePath(root);

  await mkdir(storeDir, { recursive: true });

  if (!(await pathExists(storePath))) {
    await writeCanvas(root, createDefaultCanvas(), {
      actor: "levelup",
      reason: "init"
    });
  }
}

export async function readCanvas(root) {
  await ensureStore(root);
  const raw = await readFile(getStorePath(root), "utf8");
  return normalizeCanvas(JSON.parse(raw));
}

export async function writeCanvas(root, canvas, event = {}) {
  await mkdir(getStoreDir(root), { recursive: true });

  const normalized = normalizeCanvas({
    ...canvas,
    updatedAt: new Date().toISOString()
  });

  await writeFile(getStorePath(root), `${JSON.stringify(normalized, null, 2)}\n`, "utf8");

  await appendEvent(root, {
    actor: event.actor ?? "unknown",
    reason: event.reason ?? "write_canvas",
    actions: event.actions ?? [],
    at: normalized.updatedAt
  });

  return normalized;
}

export async function appendEvent(root, event) {
  await mkdir(getStoreDir(root), { recursive: true });
  const payload = {
    at: new Date().toISOString(),
    ...event
  };
  await appendFile(getEventsPath(root), `${JSON.stringify(payload)}\n`, "utf8");
}

export async function updateCanvas(root, mutator, event = {}) {
  const canvas = await readCanvas(root);
  const next = await mutator(canvas);
  return writeCanvas(root, next ?? canvas, event);
}

export function createActivityNode(input = {}) {
  return {
    id: input.id ?? createId("act"),
    type: "activity",
    x: numberOr(input.x, 120),
    y: numberOr(input.y, 120),
    width: numberOr(input.width, 260),
    height: numberOr(input.height, 132),
    text: stringOr(input.text, "New activity")
  };
}

export function createCodeNode(input = {}) {
  return {
    id: input.id ?? createId("code"),
    type: "code",
    x: numberOr(input.x, 160),
    y: numberOr(input.y, 180),
    width: numberOr(input.width, 460),
    height: numberOr(input.height, 260),
    language: stringOr(input.language, "javascript"),
    code: stringOr(input.code, "// Explain the implementation here")
  };
}

export function createEdge(input = {}) {
  return {
    id: input.id ?? createId("edge"),
    from: stringOr(input.from, ""),
    to: stringOr(input.to, ""),
    label: stringOr(input.label, "")
  };
}

export function normalizeCanvas(canvas) {
  const now = new Date().toISOString();
  const nodes = Array.isArray(canvas.nodes) ? canvas.nodes.map(normalizeNode).filter(Boolean) : [];
  const nodeIds = new Set(nodes.map((node) => node.id));
  const edges = Array.isArray(canvas.edges)
    ? canvas.edges.map(normalizeEdge).filter((edge) => edge && nodeIds.has(edge.from) && nodeIds.has(edge.to))
    : [];

  return {
    schemaVersion: stringOr(canvas.schemaVersion, "0.1.0"),
    product: stringOr(canvas.product, "LevelUp"),
    updatedAt: stringOr(canvas.updatedAt, now),
    viewport: {
      x: numberOr(canvas.viewport?.x, 0),
      y: numberOr(canvas.viewport?.y, 0),
      scale: clamp(numberOr(canvas.viewport?.scale, 1), 0.25, 2.5)
    },
    nodes,
    edges,
    meta: typeof canvas.meta === "object" && canvas.meta !== null ? canvas.meta : {}
  };
}

function normalizeNode(node) {
  if (!node || typeof node !== "object") return null;

  if (node.type === "code") {
    return {
      id: stringOr(node.id, createId("code")),
      type: "code",
      x: numberOr(node.x, 0),
      y: numberOr(node.y, 0),
      width: clamp(numberOr(node.width, 460), 240, 1200),
      height: clamp(numberOr(node.height, 260), 160, 900),
      language: stringOr(node.language, "javascript"),
      code: stringOr(node.code, "")
    };
  }

  return {
    id: stringOr(node.id, createId("act")),
    type: "activity",
    x: numberOr(node.x, 0),
    y: numberOr(node.y, 0),
    width: clamp(numberOr(node.width, 260), 160, 800),
    height: clamp(numberOr(node.height, 132), 88, 600),
    text: stringOr(node.text, "")
  };
}

function normalizeEdge(edge) {
  if (!edge || typeof edge !== "object") return null;

  return {
    id: stringOr(edge.id, createId("edge")),
    from: stringOr(edge.from, ""),
    to: stringOr(edge.to, ""),
    label: stringOr(edge.label, "")
  };
}

function stringOr(value, fallback) {
  return typeof value === "string" ? value : fallback;
}

function numberOr(value, fallback) {
  return Number.isFinite(value) ? value : fallback;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
