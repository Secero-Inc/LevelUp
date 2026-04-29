import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createActivityNode,
  createCodeNode,
  createEdge,
  createId,
  ensureStore,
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
  console.log(`Canvas state is saved in ${path.join(root, ".levelup", "canvas.json")}`);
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
    const node = body.type === "code" ? createCodeNode(body) : createActivityNode(body);
    const canvas = await updateCanvas(
      root,
      (draft) => {
        draft.nodes.push(node);
        return draft;
      },
      { actor: body.actor ?? "web", reason: "create_node", actions: [{ type: "create_node", id: node.id }] }
    );
    sendJson(response, 201, { node, canvas });
    return;
  }

  const nodeMatch = url.pathname.match(/^\/api\/nodes\/([^/]+)$/);
  if (nodeMatch && request.method === "PATCH") {
    const id = decodeURIComponent(nodeMatch[1]);
    const body = await readJson(request);
    const canvas = await updateCanvas(
      root,
      (draft) => {
        const node = draft.nodes.find((item) => item.id === id);
        if (!node) throw Object.assign(new Error(`Node ${id} was not found.`), { statusCode: 404 });
        Object.assign(node, pick(body, ["x", "y", "width", "height", "text", "language", "code"]));
        return draft;
      },
      { actor: body.actor ?? "web", reason: "update_node", actions: [{ type: "update_node", id }] }
    );
    sendJson(response, 200, canvas);
    return;
  }

  if (nodeMatch && request.method === "DELETE") {
    const id = decodeURIComponent(nodeMatch[1]);
    const canvas = await updateCanvas(
      root,
      (draft) => {
        draft.nodes = draft.nodes.filter((node) => node.id !== id);
        draft.edges = draft.edges.filter((edge) => edge.from !== id && edge.to !== id);
        return draft;
      },
      { actor: "web", reason: "delete_node", actions: [{ type: "delete_node", id }] }
    );
    sendJson(response, 200, canvas);
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/edges") {
    const body = await readJson(request);
    const edge = createEdge(body);
    const canvas = await updateCanvas(
      root,
      (draft) => {
        assertNodeExists(draft, edge.from);
        assertNodeExists(draft, edge.to);
        draft.edges.push(edge);
        return draft;
      },
      { actor: body.actor ?? "web", reason: "create_edge", actions: [{ type: "create_edge", id: edge.id }] }
    );
    sendJson(response, 201, { edge, canvas });
    return;
  }

  const edgeMatch = url.pathname.match(/^\/api\/edges\/([^/]+)$/);
  if (edgeMatch && request.method === "DELETE") {
    const id = decodeURIComponent(edgeMatch[1]);
    const canvas = await updateCanvas(
      root,
      (draft) => {
        draft.edges = draft.edges.filter((edge) => edge.id !== id);
        return draft;
      },
      { actor: "web", reason: "delete_edge", actions: [{ type: "delete_edge", id }] }
    );
    sendJson(response, 200, canvas);
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/agent/state") {
    const canvas = await readCanvas(root);
    sendJson(response, 200, {
      canvas,
      summary: summarizeCanvas(canvas),
      guidance: "Use /api/agent/actions for batch writes or edit .levelup/canvas.json directly when the server is not running."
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
    const node = createActivityNode(action);
    draft.nodes.push(node);
    return { type: action.type, id: node.id };
  }

  if (action.type === "create_code") {
    const node = createCodeNode(action);
    draft.nodes.push(node);
    return { type: action.type, id: node.id };
  }

  if (action.type === "update_node") {
    const node = draft.nodes.find((item) => item.id === action.id);
    if (!node) throw Object.assign(new Error(`Node ${action.id} was not found.`), { statusCode: 404 });
    Object.assign(node, pick(action, ["x", "y", "width", "height", "text", "language", "code"]));
    return { type: action.type, id: node.id };
  }

  if (action.type === "connect") {
    assertNodeExists(draft, action.from);
    assertNodeExists(draft, action.to);
    const edge = createEdge({
      id: action.id,
      from: action.from,
      to: action.to,
      label: action.label
    });
    draft.edges.push(edge);
    return { type: action.type, id: edge.id };
  }

  if (action.type === "delete_node") {
    draft.nodes = draft.nodes.filter((node) => node.id !== action.id);
    draft.edges = draft.edges.filter((edge) => edge.from !== action.id && edge.to !== action.id);
    return { type: action.type, id: action.id };
  }

  if (action.type === "delete_edge") {
    draft.edges = draft.edges.filter((edge) => edge.id !== action.id);
    return { type: action.type, id: action.id };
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

function assertNodeExists(canvas, id) {
  if (!canvas.nodes.some((node) => node.id === id)) {
    throw Object.assign(new Error(`Node ${id} was not found.`), { statusCode: 404 });
  }
}

function pick(source, keys) {
  return Object.fromEntries(keys.filter((key) => source[key] !== undefined).map((key) => [key, source[key]]));
}

function summarizeCanvas(canvas) {
  return {
    nodeCount: canvas.nodes.length,
    edgeCount: canvas.edges.length,
    activityCount: canvas.nodes.filter((node) => node.type === "activity").length,
    codeBlockCount: canvas.nodes.filter((node) => node.type === "code").length,
    updatedAt: canvas.updatedAt
  };
}

function getAgentTools() {
  return {
    product: "LevelUp",
    purpose: "Read and update repo-native visual documentation while coding.",
    storage: ".levelup/canvas.json",
    endpoints: [
      {
        method: "GET",
        path: "/api/agent/state",
        use: "Read the current visual documentation and a compact summary."
      },
      {
        method: "POST",
        path: "/api/agent/actions",
        use: "Batch create/update/delete activity boxes, code blocks, and links."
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
          type: "create_activity",
          text: "Human-readable step or product behavior",
          x: 120,
          y: 120,
          width: 260,
          height: 132
        },
        {
          type: "create_code",
          language: "json | markdown | javascript | typescript | csharp | cpp | python | shell | sql | yaml",
          code: "{ \"example\": true }",
          x: 420,
          y: 120,
          width: 460,
          height: 260
        },
        {
          type: "connect",
          from: "source-node-id",
          to: "target-node-id",
          label: "optional edge label"
        },
        {
          type: "update_node",
          id: "node-id",
          text: "Updated activity text",
          code: "Updated code when this is a code block"
        }
      ]
    },
    agentInstruction: "When code behavior changes, read /api/agent/state, update the relevant LevelUp nodes via /api/agent/actions, and keep changes scoped to the current branch."
  };
}
