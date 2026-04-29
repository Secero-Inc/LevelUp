import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createActivityElement,
  createConnector,
  createId,
  createJsonElement,
  createLevel,
  createPlainTextElement,
  ensureStore,
  getStoreDir,
  readCanvas,
  updateCanvas,
  writeCanvas
} from "./levelup-store.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(__dirname, "../public");

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml; charset=utf-8"
};

export async function startServer({ root = process.cwd(), port = 4317 } = {}) {
  await ensureStore(root);

  const server = createServer((request, response) => {
    handleRequest(request, response, root).catch((error) => {
      const statusCode = Number.isInteger(error?.statusCode) ? error.statusCode : 500;
      const code = statusCode === 500 ? "internal_error" : "request_error";
      console.error(error);
      sendJson(response, statusCode, {
        error: code,
        message: error instanceof Error ? error.message : "Unknown server error"
      });
    });
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });

  console.log(`LevelUp is running at http://localhost:${port}`);
  console.log(`Documentation records are saved in ${getStoreDir(root)}`);
  console.log(`Agent tools: http://localhost:${port}/api/agent/tools`);

  return server;
}

async function handleRequest(request, response, root) {
  const url = new URL(request.url ?? "/", "http://localhost");

  if (url.pathname.startsWith("/api/")) {
    await handleApi(request, response, root, url);
    return;
  }

  await serveStatic(url.pathname, response);
}

async function handleApi(request, response, root, url) {
  if (request.method === "GET" && url.pathname === "/api/health") {
    sendJson(response, 200, { ok: true, product: "LevelUp" });
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/canvas") {
    sendJson(response, 200, await readCanvas(root));
    return;
  }

  if (request.method === "PUT" && url.pathname === "/api/canvas") {
    const body = await readJson(request);
    const current = await readCanvas(root);

    if (!body.force && body.updatedAt && body.updatedAt !== current.updatedAt) {
      sendJson(response, 409, {
        error: "stale_canvas",
        message: "The canvas changed after this client loaded it. Reload the latest canvas before replacing it.",
        currentUpdatedAt: current.updatedAt,
        attemptedUpdatedAt: body.updatedAt
      });
      return;
    }

    const canvas = await writeCanvas(root, body, {
      actor: body.actor ?? "web",
      reason: "replace_canvas"
    });
    sendJson(response, 200, canvas);
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/nodes") {
    const body = await readJson(request);
    const record = createElementRecordFromInput(body);
    const canvas = await updateCanvas(
      root,
      (draft) => {
        const level = getPrimaryLevel(draft);
        level.elements[record.element.id] = record;
        return draft;
      },
      { actor: body.actor ?? "web", reason: "create_element", actions: [{ type: "create_element", id: record.element.id }] }
    );
    sendJson(response, 201, { element: record, canvas });
    return;
  }

  const nodeMatch = url.pathname.match(/^\/api\/nodes\/([^/]+)$/);
  if (nodeMatch && request.method === "PATCH") {
    const id = decodeURIComponent(nodeMatch[1]);
    const body = await readJson(request);
    const canvas = await updateCanvas(
      root,
      (draft) => {
        const level = getPrimaryLevel(draft);
        const record = level.elements[id];
        if (!record) throw Object.assign(new Error(`Element ${id} was not found.`), { statusCode: 404 });
        updateElementRecord(record, body);
        return draft;
      },
      { actor: body.actor ?? "web", reason: "update_element", actions: [{ type: "update_element", id }] }
    );
    sendJson(response, 200, canvas);
    return;
  }

  if (nodeMatch && request.method === "DELETE") {
    const id = decodeURIComponent(nodeMatch[1]);
    const canvas = await updateCanvas(
      root,
      (draft) => {
        const level = getPrimaryLevel(draft);
        delete level.elements[id];
        level.connectors = level.connectors.filter((connector) => connector.left_element_id !== id && connector.right_element_id !== id);
        return draft;
      },
      { actor: "web", reason: "delete_element", actions: [{ type: "delete_element", id }] }
    );
    sendJson(response, 200, canvas);
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/edges") {
    const body = await readJson(request);
    const connector = createConnector(body);
    const canvas = await updateCanvas(
      root,
      (draft) => {
        const level = getPrimaryLevel(draft);
        assertElementExists(level, connector.left_element_id);
        assertElementExists(level, connector.right_element_id);
        level.connectors.push(connector);
        return draft;
      },
      { actor: body.actor ?? "web", reason: "create_connector", actions: [{ type: "create_connector", id: connector.id }] }
    );
    sendJson(response, 201, { connector, canvas });
    return;
  }

  const edgeMatch = url.pathname.match(/^\/api\/edges\/([^/]+)$/);
  if (edgeMatch && request.method === "DELETE") {
    const id = decodeURIComponent(edgeMatch[1]);
    const canvas = await updateCanvas(
      root,
      (draft) => {
        const level = getPrimaryLevel(draft);
        level.connectors = level.connectors.filter((connector) => connector.id !== id);
        return draft;
      },
      { actor: "web", reason: "delete_connector", actions: [{ type: "delete_connector", id }] }
    );
    sendJson(response, 200, canvas);
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/agent/state") {
    const canvas = await readCanvas(root);
    sendJson(response, 200, {
      canvas,
      summary: summarizeCanvas(canvas),
      guidance: "Use /api/agent/actions for batch writes or edit the JSON files in levelUp/docs/{level,element,connector} directly when the server is not running."
    });
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/agent/tools") {
    sendJson(response, 200, getAgentTools());
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/agent/actions") {
    const body = await readJson(request);
    const actor = body.actor ?? "agent";
    const actions = Array.isArray(body.actions) ? body.actions : [];

    if (actions.length === 0) {
      sendJson(response, 400, {
        error: "missing_actions",
        message: "Provide an actions array."
      });
      return;
    }

    const results = [];
    const canvas = await updateCanvas(
      root,
      (draft) => {
        for (const action of actions) {
          results.push(applyAgentAction(draft, action));
        }
        return draft;
      },
      { actor, reason: "agent_actions", actions }
    );

    sendJson(response, 200, { canvas, results });
    return;
  }

  sendJson(response, 404, {
    error: "not_found",
    message: `${request.method} ${url.pathname} is not a LevelUp endpoint.`
  });
}

function applyAgentAction(draft, action) {
  if (!action || typeof action !== "object") {
    throw Object.assign(new Error("Each action must be an object."), { statusCode: 400 });
  }

  if (action.type === "create_activity") {
    const level = getPrimaryLevel(draft);
    const record = createElementRecordFromInput({ ...action, type: "activity_box" });
    level.elements[record.element.id] = record;
    return { type: "create_activity_box", id: record.element.id };
  }

  if (action.type === "create_activity_box") {
    const level = getPrimaryLevel(draft);
    const record = createElementRecordFromInput(action);
    level.elements[record.element.id] = record;
    return { type: action.type, id: record.element.id };
  }

  if (action.type === "create_code" || action.type === "create_plain_text") {
    const level = getPrimaryLevel(draft);
    const record = createElementRecordFromInput({
      ...action,
      type: action.type === "create_code" ? (action.language === "json" ? "json" : "plain_text") : "plain_text"
    });
    level.elements[record.element.id] = record;
    return { type: action.type === "create_code" ? "create_plain_text" : action.type, id: record.element.id };
  }

  if (action.type === "create_json") {
    const level = getPrimaryLevel(draft);
    const record = createElementRecordFromInput({ ...action, type: "json" });
    level.elements[record.element.id] = record;
    return { type: action.type, id: record.element.id };
  }

  if (action.type === "update_node" || action.type === "update_element") {
    const level = getPrimaryLevel(draft);
    const record = level.elements[action.id];
    if (!record) throw Object.assign(new Error(`Element ${action.id} was not found.`), { statusCode: 404 });
    updateElementRecord(record, action);
    return { type: "update_element", id: record.element.id };
  }

  if (action.type === "connect") {
    const level = getPrimaryLevel(draft);
    const connector = createConnector({
      id: action.id,
      left_element_id: action.left_element_id ?? action.from,
      right_element_id: action.right_element_id ?? action.to,
      why_behind_connection: action.why_behind_connection ?? action.label
    });
    assertElementExists(level, connector.left_element_id);
    assertElementExists(level, connector.right_element_id);
    level.connectors.push(connector);
    return { type: action.type, id: connector.id };
  }

  if (action.type === "delete_node" || action.type === "delete_element") {
    const level = getPrimaryLevel(draft);
    delete level.elements[action.id];
    level.connectors = level.connectors.filter((connector) => connector.left_element_id !== action.id && connector.right_element_id !== action.id);
    return { type: "delete_element", id: action.id };
  }

  if (action.type === "delete_edge" || action.type === "delete_connector") {
    const level = getPrimaryLevel(draft);
    level.connectors = level.connectors.filter((connector) => connector.id !== action.id);
    return { type: "delete_connector", id: action.id };
  }

  throw Object.assign(new Error(`Unsupported action type: ${action.type}`), { statusCode: 400 });
}

async function serveStatic(urlPath, response) {
  const requestedPath = urlPath === "/" ? "/index.html" : urlPath;
  const filePath = path.normalize(path.join(publicDir, requestedPath));

  if (!filePath.startsWith(publicDir)) {
    sendText(response, 403, "Forbidden");
    return;
  }

  try {
    const body = await readFile(filePath);
    const contentType = mimeTypes[path.extname(filePath)] ?? "application/octet-stream";
    response.writeHead(200, { "Content-Type": contentType });
    response.end(body);
  } catch {
    const body = await readFile(path.join(publicDir, "index.html"));
    response.writeHead(200, { "Content-Type": mimeTypes[".html"] });
    response.end(body);
  }
}

async function readJson(request) {
  const chunks = [];
  for await (const chunk of request) {
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw.trim()) return {};

  try {
    return JSON.parse(raw);
  } catch {
    throw Object.assign(new Error("Request body must be valid JSON."), { statusCode: 400 });
  }
}

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  response.end(`${JSON.stringify(payload, null, 2)}\n`);
}

function sendText(response, statusCode, text) {
  response.writeHead(statusCode, { "Content-Type": "text/plain; charset=utf-8" });
  response.end(text);
}

function getPrimaryLevel(canvas) {
  if (!Array.isArray(canvas.levels) || canvas.levels.length === 0) {
    canvas.levels = [createLevel()];
  }
  return canvas.levels[0];
}

function createElementRecordFromInput(input = {}) {
  const type = normalizeInputElementType(input);
  const element = type === "activity_box"
    ? createActivityElement(input)
    : type === "json"
      ? createJsonElement(input)
      : createPlainTextElement(input);

  return {
    position: {
      x: Number.isFinite(input.x) ? input.x : 120,
      y: Number.isFinite(input.y) ? input.y : 120
    },
    element
  };
}

function normalizeInputElementType(input = {}) {
  if (input.type === "activity" || input.type === "activity_box" || input.actionType === "create_activity") {
    return "activity_box";
  }
  if (input.type === "json") return "json";
  if (input.type === "plain_text") return "plain_text";
  if (input.type === "code") return input.language === "json" ? "json" : "plain_text";
  return input.language === "json" ? "json" : "plain_text";
}

function updateElementRecord(record, patch) {
  if (patch.x !== undefined) record.position.x = patch.x;
  if (patch.y !== undefined) record.position.y = patch.y;
  if (patch.width !== undefined) record.element.width = patch.width;
  if (patch.height !== undefined) record.element.height = patch.height;
  if (patch.value !== undefined) record.element.value = patch.value;
  if (patch.text !== undefined) record.element.value = patch.text;
  if (patch.code !== undefined) record.element.value = patch.code;

  if (patch.type && patch.type !== record.element.type) {
    const next = createElementRecordFromInput({
      ...record.position,
      ...record.element,
      ...patch,
      id: record.element.id
    });
    record.position = next.position;
    record.element = next.element;
  }
}

function assertElementExists(level, id) {
  if (!level.elements[id]) {
    throw Object.assign(new Error(`Element ${id} was not found.`), { statusCode: 404 });
  }
}

function summarizeCanvas(canvas) {
  const level = getPrimaryLevel(canvas);
  const elements = Object.values(level.elements);
  return {
    levelCount: canvas.levels.length,
    elementCount: elements.length,
    connectorCount: level.connectors.length,
    activityBoxCount: elements.filter((record) => record.element.type === "activity_box").length,
    plainTextCount: elements.filter((record) => record.element.type === "plain_text").length,
    jsonCount: elements.filter((record) => record.element.type === "json").length,
    updatedAt: canvas.updatedAt
  };
}

function getAgentTools() {
  return {
    product: "LevelUp",
    purpose: "Read and update repo-native visual documentation while coding.",
    storage: "levelUp/docs/{level,element,connector}/*.json",
    endpoints: [
      {
        method: "GET",
        path: "/api/agent/state",
        use: "Read the current visual documentation and a compact summary."
      },
      {
        method: "POST",
        path: "/api/agent/actions",
        use: "Batch create, update, and delete elements and connectors."
      },
      {
        method: "GET",
        path: "/api/canvas",
        use: "Read the raw canvas document."
      },
      {
        method: "PUT",
        path: "/api/canvas",
        use: "Replace the raw canvas document."
      }
    ],
    actionSchema: {
      actor: "cursor | claude-code | replit-agent | codex | human",
      actions: [
        {
          type: "create_activity_box",
          value: "Human-readable step or product behavior",
          x: 120,
          y: 120,
          width: 260,
          height: 132
        },
        {
          type: "create_plain_text",
          value: "Design notes or implementation context",
          x: 420,
          y: 120,
          width: 460,
          height: 260
        },
        {
          type: "create_json",
          value: "{ \"example\": true }",
          x: 420,
          y: 120,
          width: 520,
          height: 300
        },
        {
          type: "connect",
          left_element_id: "source-element-id",
          right_element_id: "target-element-id",
          why_behind_connection: "optional reason for the arrow"
        },
        {
          type: "update_element",
          id: "element-id",
          value: "Updated rendered content"
        }
      ]
    },
    agentInstruction: "When code behavior changes, read /api/agent/state, update the relevant LevelUp elements via /api/agent/actions, and keep changes scoped to the current branch."
  };
}
