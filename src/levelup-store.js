import { access, mkdir, readdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

export const LEVELUP_DIR = "levelUp";
export const DOCS_DIR = "docs";
export const LEVEL_RECORD_DIR = "level";
export const ELEMENT_RECORD_DIR = "element";
export const CONNECTOR_RECORD_DIR = "connector";
export const AGENT_SKILLS_DIR = "agentSkills";
export const LOCAL_SRC_DIR = "src";
export const CURRENT_SCHEMA_VERSION = "0.2.0";

export function getStoreDir(root) {
  return path.join(root, LEVELUP_DIR);
}

export function getStorePath(root) {
  return path.join(getStoreDir(root), DOCS_DIR);
}

export function createId(prefix = "item") {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createDefaultCanvas() {
  const now = new Date().toISOString();
  const discovery = createActivityElement({
    id: "element-discovery",
    width: 260,
    height: 132,
    value: "Map how the product works in plain, visual steps."
  });
  const implementation = createActivityElement({
    id: "element-implementation",
    width: 280,
    height: 132,
    value: "Keep documentation updated as agents and humans change the code."
  });
  const note = createPlainTextElement({
    id: "element-note",
    width: 460,
    height: 260,
    value: "LevelUp stores visual docs in `levelUp/docs/*/*.json` so documentation can be reviewed, branched, merged, and updated like source code."
  });

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    product: "LevelUp",
    updatedAt: now,
    viewport: {
      x: 80,
      y: 80,
      scale: 1
    },
    levels: [
      createLevel({
        id: "level-main",
        name: "Main",
        viewport: {
          x: 80,
          y: 80,
          scale: 1
        },
        elements: {
          [discovery.id]: {
            position: { x: 120, y: 140 },
            element: discovery
          },
          [implementation.id]: {
            position: { x: 480, y: 140 },
            element: implementation
          },
          [note.id]: {
            position: { x: 290, y: 360 },
            element: note
          }
        },
        connectors: [
          createConnector({
            id: "connector-main",
            why_behind_connection: "keeps current",
            left_element_id: discovery.id,
            right_element_id: implementation.id
          })
        ]
      })
    ],
    meta: {
      createdAt: now,
      description: "Repo-native visual documentation canvas for humans and AI agents."
    }
  };
}

export function createLevel(input = {}) {
  return normalizeLevel({
    id: input.id ?? createId("level"),
    name: input.name ?? "Main",
    viewport: input.viewport,
    elements: input.elements ?? {},
    connectors: input.connectors ?? []
  });
}

export function createActivityElement(input = {}) {
  return {
    id: input.id ?? createId("element"),
    type: "activity_box",
    width: numberOr(input.width, 260),
    height: numberOr(input.height, 132),
    value: stringOr(input.value ?? input.text, "New activity")
  };
}

export function createPlainTextElement(input = {}) {
  return {
    id: input.id ?? createId("element"),
    type: "plain_text",
    width: numberOr(input.width, 460),
    height: numberOr(input.height, 260),
    value: stringOr(input.value ?? input.code ?? input.text, "")
  };
}

export function createJsonElement(input = {}) {
  return {
    id: input.id ?? createId("element"),
    type: "json",
    width: numberOr(input.width, 520),
    height: numberOr(input.height, 300),
    value: normalizeJsonString(stringOr(input.value ?? input.code, "{\n  \n}"))
  };
}

export function createConnector(input = {}) {
  return {
    id: input.id ?? createId("connector"),
    why_behind_connection: stringOr(input.why_behind_connection ?? input.label, ""),
    left_element_id: stringOr(input.left_element_id ?? input.from, ""),
    right_element_id: stringOr(input.right_element_id ?? input.to, "")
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
  await ensureStructure(root);

  if (await hasRecordFiles(root)) {
    return;
  }

  await writeCanvas(root, createDefaultCanvas(), {
    actor: "levelup",
    reason: "init"
  });
}

export async function readCanvas(root) {
  await ensureStore(root);
  const records = await readAllRecords(root);
  return materializeCanvas(records);
}

export async function writeCanvas(root, canvas, event = {}) {
  await ensureStructure(root);

  const normalized = normalizeCanvas(canvas);
  const at = new Date().toISOString();
  const levelRecords = [];
  const elementRecords = new Map();
  const connectorRecords = new Map();

  normalized.levels.forEach((level, index) => {
    const viewport = index === 0 ? normalizeViewport(normalized.viewport) : normalizeViewport(level.viewport);
    levelRecords.push({
      id: level.id,
      name: level.name,
      viewport,
      elements: Object.fromEntries(
        Object.entries(level.elements).map(([id, record]) => [id, normalizePosition(record.position)])
      ),
      connectors: level.connectors.map((connector) => connector.id),
      updatedAt: at
    });

    for (const record of Object.values(level.elements)) {
      elementRecords.set(record.element.id, {
        ...normalizeElement(record.element, record.element.id),
        updatedAt: at
      });
    }

    for (const connector of level.connectors) {
      connectorRecords.set(connector.id, {
        ...normalizeConnector(connector),
        updatedAt: at
      });
    }
  });

  await syncRecordDirectory(getLevelRecordDir(root), levelRecords);
  await syncRecordDirectory(getElementRecordDir(root), [...elementRecords.values()]);
  await syncRecordDirectory(getConnectorRecordDir(root), [...connectorRecords.values()]);

  return materializeCanvas({
    levels: levelRecords,
    elements: [...elementRecords.values()],
    connectors: [...connectorRecords.values()],
    product: normalized.product,
    meta: normalized.meta
  });
}

export async function updateCanvas(root, mutator, event = {}) {
  const canvas = await readCanvas(root);
  const next = await mutator(canvas);
  return writeCanvas(root, next ?? canvas, event);
}

export function normalizeCanvas(canvas) {
  const now = new Date().toISOString();
  const levels = Array.isArray(canvas?.levels)
    ? canvas.levels.map(normalizeLevel).filter(Boolean)
    : [];
  const primaryViewport = normalizeViewport(canvas?.viewport ?? levels[0]?.viewport);

  if (levels.length > 0) {
    levels[0].viewport = primaryViewport;
  }

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    product: stringOr(canvas?.product, "LevelUp"),
    updatedAt: stringOr(canvas?.updatedAt, now),
    viewport: primaryViewport,
    levels: levels.length > 0 ? levels : [createLevel()],
    meta: typeof canvas?.meta === "object" && canvas.meta !== null ? canvas.meta : {}
  };
}

function normalizeLevel(level) {
  if (!level || typeof level !== "object") return null;

  const elements = normalizeLevelElements(level.elements);
  const elementIds = new Set(Object.keys(elements));
  const connectors = Array.isArray(level.connectors)
    ? level.connectors
      .map(normalizeConnector)
      .filter((connector) => connector && elementIds.has(connector.left_element_id) && elementIds.has(connector.right_element_id))
    : [];

  return {
    id: stringOr(level.id, createId("level")),
    name: stringOr(level.name, "Main"),
    viewport: normalizeViewport(level.viewport),
    elements,
    connectors
  };
}

function normalizeLevelElements(elements) {
  if (!elements || typeof elements !== "object") return {};

  return Object.fromEntries(
    Object.entries(elements)
      .map(([id, record]) => {
        const normalized = normalizeElementRecord(record, id);
        return normalized ? [normalized.element.id, normalized] : null;
      })
      .filter(Boolean)
  );
}

function normalizeElementRecord(record, idHint) {
  if (!record || typeof record !== "object") return null;

  const element = normalizeElement(record.element ?? record, idHint);
  if (!element) return null;

  return {
    position: normalizePosition(record.position ?? record),
    element
  };
}

function normalizePosition(position) {
  return {
    x: numberOr(position?.x, 0),
    y: numberOr(position?.y, 0)
  };
}

function normalizeViewport(viewport) {
  return {
    x: numberOr(viewport?.x, 0),
    y: numberOr(viewport?.y, 0),
    scale: clamp(numberOr(viewport?.scale, 1), 0.25, 2.5)
  };
}

function normalizeElement(element, idHint) {
  if (!element || typeof element !== "object") return null;

  const type = normalizeElementType(element.type);
  const value = stringOr(element.value ?? element.text ?? element.code, "");

  if (type === "json") {
    return {
      id: stringOr(element.id, idHint ?? createId("element")),
      type,
      width: clamp(numberOr(element.width, 520), 280, 1200),
      height: clamp(numberOr(element.height, 300), 180, 900),
      value: normalizeJsonString(value || "{\n  \n}")
    };
  }

  if (type === "plain_text") {
    return {
      id: stringOr(element.id, idHint ?? createId("element")),
      type,
      width: clamp(numberOr(element.width, 460), 220, 1200),
      height: clamp(numberOr(element.height, 260), 140, 900),
      value
    };
  }

  return {
    id: stringOr(element.id, idHint ?? createId("element")),
    type: "activity_box",
    width: clamp(numberOr(element.width, 260), 160, 800),
    height: clamp(numberOr(element.height, 132), 88, 600),
    value
  };
}

function normalizeConnector(connector) {
  if (!connector || typeof connector !== "object") return null;

  return {
    id: stringOr(connector.id, createId("connector")),
    why_behind_connection: stringOr(connector.why_behind_connection ?? connector.label, ""),
    left_element_id: stringOr(connector.left_element_id ?? connector.from, ""),
    right_element_id: stringOr(connector.right_element_id ?? connector.to, "")
  };
}

function normalizeElementType(type) {
  if (type === "activity_box" || type === "plain_text" || type === "json") return type;
  if (type === "activity") return "activity_box";
  return "plain_text";
}

function normalizeJsonString(value) {
  try {
    return JSON.stringify(JSON.parse(value), null, 2);
  } catch {
    return value;
  }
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

function getDocsDir(root) {
  return path.join(getStoreDir(root), DOCS_DIR);
}

function getLevelRecordDir(root) {
  return path.join(getDocsDir(root), LEVEL_RECORD_DIR);
}

function getElementRecordDir(root) {
  return path.join(getDocsDir(root), ELEMENT_RECORD_DIR);
}

function getConnectorRecordDir(root) {
  return path.join(getDocsDir(root), CONNECTOR_RECORD_DIR);
}

function getAgentSkillsDir(root) {
  return path.join(getStoreDir(root), AGENT_SKILLS_DIR);
}

function getLocalSrcDir(root) {
  return path.join(getStoreDir(root), LOCAL_SRC_DIR);
}

async function ensureStructure(root) {
  await mkdir(getLevelRecordDir(root), { recursive: true });
  await mkdir(getElementRecordDir(root), { recursive: true });
  await mkdir(getConnectorRecordDir(root), { recursive: true });
  await mkdir(getAgentSkillsDir(root), { recursive: true });
  await mkdir(getLocalSrcDir(root), { recursive: true });
  await ensureAgentSkillFiles(root);
  await ensureLocalSrcFiles(root);
}

async function hasRecordFiles(root) {
  return (await listJsonFiles(getLevelRecordDir(root))).length > 0;
}

async function readAllRecords(root) {
  const [levels, elements, connectors] = await Promise.all([
    readRecordDirectory(getLevelRecordDir(root)),
    readRecordDirectory(getElementRecordDir(root)),
    readRecordDirectory(getConnectorRecordDir(root))
  ]);

  return {
    levels,
    elements,
    connectors,
    product: "LevelUp",
    meta: {}
  };
}

function materializeCanvas(records) {
  const elementMap = new Map(records.elements.map((element) => [element.id, normalizeElement(element, element.id)]));
  const connectorMap = new Map(records.connectors.map((connector) => [connector.id, normalizeConnector(connector)]));
  const levels = records.levels
    .map((record) => materializeLevel(record, elementMap, connectorMap))
    .filter(Boolean);

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    product: stringOr(records.product, "LevelUp"),
    updatedAt: deriveUpdatedAt(records),
    viewport: levels[0]?.viewport ?? normalizeViewport(),
    levels: levels.length > 0 ? levels : [createLevel()],
    meta: typeof records.meta === "object" && records.meta !== null ? records.meta : {}
  };
}

function materializeLevel(levelRecord, elementMap, connectorMap) {
  const normalizedLevel = {
    id: stringOr(levelRecord?.id, createId("level")),
    name: stringOr(levelRecord?.name, "Main"),
    viewport: normalizeViewport(levelRecord?.viewport),
    elements: {},
    connectors: []
  };

  for (const [elementId, position] of Object.entries(levelRecord?.elements ?? {})) {
    const element = elementMap.get(elementId);
    if (!element) continue;
    normalizedLevel.elements[elementId] = {
      position: normalizePosition(position),
      element
    };
  }

  const validElementIds = new Set(Object.keys(normalizedLevel.elements));
  for (const connectorId of Array.isArray(levelRecord?.connectors) ? levelRecord.connectors : []) {
    const connector = connectorMap.get(connectorId);
    if (!connector) continue;
    if (!validElementIds.has(connector.left_element_id) || !validElementIds.has(connector.right_element_id)) continue;
    normalizedLevel.connectors.push(connector);
  }

  return normalizedLevel;
}

function deriveUpdatedAt(records) {
  const timestamps = [
    ...records.levels.map((record) => record.updatedAt),
    ...records.elements.map((record) => record.updatedAt),
    ...records.connectors.map((record) => record.updatedAt)
  ].filter((value) => typeof value === "string");

  return timestamps.sort().at(-1) ?? new Date().toISOString();
}

async function readRecordDirectory(directory) {
  const files = await listJsonFiles(directory);
  const records = await Promise.all(files.map(async (fileName) => {
    const filePath = path.join(directory, fileName);
    return JSON.parse(await readFile(filePath, "utf8"));
  }));
  return records;
}

async function syncRecordDirectory(directory, records) {
  const nextFileNames = new Set();
  for (const record of records) {
    const fileName = `${record.id}.json`;
    nextFileNames.add(fileName);
    await writeJsonFile(path.join(directory, fileName), record);
  }

  const existingFiles = await listJsonFiles(directory);
  await Promise.all(existingFiles
    .filter((fileName) => !nextFileNames.has(fileName))
    .map((fileName) => unlink(path.join(directory, fileName)))
  );
}

async function listJsonFiles(directory) {
  if (!(await pathExists(directory))) return [];
  return (await readdir(directory)).filter((fileName) => fileName.endsWith(".json"));
}

async function writeJsonFile(filePath, payload) {
  await writeFile(filePath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
}

async function ensureAgentSkillFiles(root) {
  const files = [
    {
      name: "start-levelup.md",
      body: `# Start LevelUp

1. Install the package in the repo: \`npm install --save-dev levelup-ai-docs\`.
2. Initialize the workspace from the repo root: \`npx levelup init\`.
3. Start the app from the repo root with either:
   - \`npx levelup dev\`
   - \`node levelUp/src/run-levelup.mjs\`
4. Open \`http://localhost:4317\` unless \`levelUp/src/levelup.config.json\` overrides the port.
`
    },
    {
      name: "read-levelup-docs.md",
      body: `# Read LevelUp Docs

Start the app with \`npx levelup dev\` or \`node levelUp/src/run-levelup.mjs\` if you need the local UI or HTTP API.

1. Read one file from \`levelUp/docs/level/\`.
2. Resolve every element id in its \`elements\` object by reading the matching file from \`levelUp/docs/element/\`.
3. Resolve every connector id in its \`connectors\` array by reading the matching file from \`levelUp/docs/connector/\`.
4. Render connector direction from \`left_element_id\` to \`right_element_id\`.
`
    },
    {
      name: "write-levelup-docs.md",
      body: `# Write LevelUp Docs

Start the app with \`npx levelup dev\` or \`node levelUp/src/run-levelup.mjs\` if you want the local API to validate writes.

1. Create or update element records in \`levelUp/docs/element/<id>.json\`.
2. Update the owning level record in \`levelUp/docs/level/<id>.json\` to place the element id at its canvas position.
3. Create or update connector records in \`levelUp/docs/connector/<id>.json\`.
4. Keep the level record's \`connectors\` array aligned with the connector ids that belong to that level.
5. When deleting an element, remove its position from the level and remove any connector ids that reference it.
`
    },
    {
      name: "connector-direction.md",
      body: `# Connector Direction

- \`left_element_id\` is the arrow origin.
- \`right_element_id\` is the arrow destination.
- \`why_behind_connection\` is the visible explanation for why the relationship exists.
`
    }
  ];

  for (const file of files) {
    const targetPath = path.join(getAgentSkillsDir(root), file.name);
    if (!(await pathExists(targetPath))) {
      await writeFile(targetPath, file.body, "utf8");
    }
  }
}

async function ensureLocalSrcFiles(root) {
  const files = [
    {
      name: "README.md",
      body: `# LevelUp Local Source

This folder belongs to the consuming repo.

- \`levelup.config.json\` stores local defaults like the dev port.
- \`run-levelup.mjs\` launches LevelUp using those defaults.
- Start LevelUp from the repo root with \`node levelUp/src/run-levelup.mjs\` or \`npx levelup dev\`.
`
    },
    {
      name: "levelup.config.json",
      body: `${JSON.stringify({
        port: 4317,
        workspaceRoot: "levelUp",
        docsRoot: "levelUp/docs",
        startCommand: "npx levelup dev --port 4317",
        agentStateUrl: "http://localhost:4317/api/agent/state"
      }, null, 2)}\n`
    },
    {
      name: "run-levelup.mjs",
      body: `import { readFile } from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";

const configPath = path.resolve(process.cwd(), "levelUp/src/levelup.config.json");
const raw = await readFile(configPath, "utf8");
const config = JSON.parse(raw);
const port = String(process.env.LEVELUP_PORT ?? config.port ?? 4317);
const command = process.platform === "win32" ? "npx.cmd" : "npx";
const child = spawn(command, ["levelup", "dev", "--port", port], {
  cwd: process.cwd(),
  stdio: "inherit",
  env: { ...process.env, LEVELUP_PORT: port }
});

child.on("exit", (code) => {
  process.exitCode = code ?? 0;
});
`
    }
  ];

  for (const file of files) {
    const targetPath = path.join(getLocalSrcDir(root), file.name);
    if (!(await pathExists(targetPath))) {
      await writeFile(targetPath, file.body, "utf8");
    }
  }
}
