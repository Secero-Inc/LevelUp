const viewport = document.querySelector("#viewport");
const world = document.querySelector("#world");
const nodesLayer = document.querySelector("#nodes");
const edgesLayer = document.querySelector("#edges");
const saveStatus = document.querySelector("#saveStatus");
const activityTemplate = document.querySelector("#activityTemplate");
const codeTemplate = document.querySelector("#codeTemplate");

let canvas = null;
let selectedId = null;
let dragState = null;
let saveTimer = null;
let lastSavedAt = "";
let localEditInFlight = false;

boot();

async function boot() {
  canvas = await apiGet("/api/canvas");
  lastSavedAt = canvas.updatedAt;
  applyViewport();
  render();
  setStatus("Saved to repo", "saved");
  window.setInterval(refreshFromDisk, 2200);
}

document.querySelector("#addActivity").addEventListener("click", () => {
  createNode("activity", centerPoint(), { text: "New activity" });
});

document.querySelector("#addCode").addEventListener("click", () => {
  createNode("code", centerPoint(), {
    language: "javascript",
    code: "// Capture the implementation detail here"
  });
});

document.querySelector("#fitCanvas").addEventListener("click", fitCanvas);
document.querySelector("#exportCanvas").addEventListener("click", copyCanvasJson);

viewport.addEventListener("dblclick", (event) => {
  if (event.target !== viewport && event.target !== world && event.target !== nodesLayer && event.target !== edgesLayer) {
    return;
  }

  createNode("activity", screenToWorld(event.clientX, event.clientY), { text: "" });
});

viewport.addEventListener("pointerdown", (event) => {
  if (event.button !== 0) return;
  if (event.target !== viewport && event.target !== world && event.target !== nodesLayer && event.target !== edgesLayer) {
    return;
  }

  dragState = {
    type: "pan",
    startX: event.clientX,
    startY: event.clientY,
    viewportX: canvas.viewport.x,
    viewportY: canvas.viewport.y
  };
  viewport.classList.add("is-panning");
  viewport.setPointerCapture(event.pointerId);
});

viewport.addEventListener("wheel", (event) => {
  event.preventDefault();
  const before = screenToWorld(event.clientX, event.clientY);
  const delta = event.deltaY > 0 ? 0.92 : 1.08;
  canvas.viewport.scale = clamp(canvas.viewport.scale * delta, 0.35, 2.1);
  const after = screenToWorld(event.clientX, event.clientY);
  canvas.viewport.x += (after.x - before.x) * canvas.viewport.scale;
  canvas.viewport.y += (after.y - before.y) * canvas.viewport.scale;
  applyViewport();
  queueSave();
}, { passive: false });

window.addEventListener("pointermove", (event) => {
  if (!dragState) return;

  if (dragState.type === "pan") {
    canvas.viewport.x = dragState.viewportX + event.clientX - dragState.startX;
    canvas.viewport.y = dragState.viewportY + event.clientY - dragState.startY;
    applyViewport();
    queueSave();
  }

  if (dragState.type === "node") {
    const node = getNode(dragState.id);
    node.x = dragState.nodeX + (event.clientX - dragState.startX) / canvas.viewport.scale;
    node.y = dragState.nodeY + (event.clientY - dragState.startY) / canvas.viewport.scale;
    positionNode(document.querySelector(`[data-id="${dragState.id}"]`), node);
    renderEdges();
    queueSave();
  }
});

window.addEventListener("pointerup", (event) => {
  if (!dragState) return;

  if (dragState.type === "pan") {
    viewport.releasePointerCapture?.(event.pointerId);
    viewport.classList.remove("is-panning");
  }

  if (dragState.type === "node") {
    document.querySelector(`[data-id="${dragState.id}"]`)?.classList.remove("is-dragging");
  }

  dragState = null;
});

function render() {
  nodesLayer.replaceChildren();
  for (const node of canvas.nodes) {
    nodesLayer.append(createNodeElement(node));
  }
  renderEdges();
}

function createNodeElement(node) {
  const fragment = node.type === "code"
    ? codeTemplate.content.cloneNode(true)
    : activityTemplate.content.cloneNode(true);
  const element = fragment.querySelector("[data-node]");

  element.dataset.id = node.id;
  element.classList.toggle("is-selected", node.id === selectedId);
  positionNode(element, node);

  element.addEventListener("pointerdown", (event) => {
    selectedId = node.id;
    updateSelection();

    const isInteractive = event.target.matches("textarea, select, button, option");
    if (event.button !== 0 || isInteractive) return;

    dragState = {
      type: "node",
      id: node.id,
      startX: event.clientX,
      startY: event.clientY,
      nodeX: node.x,
      nodeY: node.y
    };

    element.classList.add("is-dragging");
    event.preventDefault();
  });

  if (node.type === "code") {
    wireCodeNode(element, node);
  } else {
    wireActivityNode(element, node);
  }

  return element;
}

function wireActivityNode(element, node) {
  const textarea = element.querySelector(".activity-text");
  textarea.value = node.text;
  textarea.addEventListener("input", () => {
    node.text = textarea.value;
    queueSave();
  });

  if (node.text === "") {
    requestAnimationFrame(() => textarea.focus());
  }

  for (const handle of element.querySelectorAll("[data-edge-direction]")) {
    handle.addEventListener("click", () => {
      const direction = handle.dataset.edgeDirection;
      createConnectedActivity(node, direction);
    });
  }
}

function wireCodeNode(element, node) {
  const select = element.querySelector(".language-select");
  const textarea = element.querySelector(".code-text");
  const formatButton = element.querySelector(".format-code");

  select.value = node.language;
  textarea.value = node.code;
  textarea.dataset.language = node.language;

  select.addEventListener("change", () => {
    node.language = select.value;
    node.code = formatCode(textarea.value, node.language);
    textarea.value = node.code;
    textarea.dataset.language = node.language;
    queueSave();
  });

  textarea.addEventListener("input", () => {
    node.code = textarea.value;
    queueSave();
  });

  formatButton.addEventListener("click", () => {
    node.code = formatCode(textarea.value, node.language);
    textarea.value = node.code;
    queueSave();
  });
}

function renderEdges() {
  const marker = `
    <defs>
      <marker id="arrow" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto" markerUnits="strokeWidth">
        <path d="M0,0 L0,6 L9,3 z" fill="rgba(41, 71, 55, 0.72)"></path>
      </marker>
    </defs>
  `;

  const paths = canvas.edges.map((edge) => {
    const from = getNode(edge.from);
    const to = getNode(edge.to);
    if (!from || !to) return "";

    const start = anchorPoint(from, to);
    const end = anchorPoint(to, from);
    const dx = Math.max(80, Math.abs(end.x - start.x) * 0.48);
    const path = `M ${start.x} ${start.y} C ${start.x + dx} ${start.y}, ${end.x - dx} ${end.y}, ${end.x} ${end.y}`;
    const labelX = (start.x + end.x) / 2;
    const labelY = (start.y + end.y) / 2 - 10;
    const label = edge.label ? `<text class="edge-label" x="${labelX}" y="${labelY}" text-anchor="middle">${escapeHtml(edge.label)}</text>` : "";

    return `<path class="edge-path" d="${path}" marker-end="url(#arrow)"></path>${label}`;
  });

  edgesLayer.innerHTML = `${marker}${paths.join("")}`;
}

function positionNode(element, node) {
  if (!element) return;
  element.style.left = `${node.x}px`;
  element.style.top = `${node.y}px`;
  element.style.width = `${node.width}px`;
  element.style.height = `${node.height}px`;
}

function applyViewport() {
  world.style.transform = `translate(${canvas.viewport.x}px, ${canvas.viewport.y}px) scale(${canvas.viewport.scale})`;
  viewport.style.backgroundPosition = `${canvas.viewport.x}px ${canvas.viewport.y}px`;
  viewport.style.backgroundSize = `${32 * canvas.viewport.scale}px ${32 * canvas.viewport.scale}px`;
}

function updateSelection() {
  for (const element of nodesLayer.querySelectorAll("[data-node]")) {
    element.classList.toggle("is-selected", element.dataset.id === selectedId);
  }
}

async function createNode(type, point, overrides = {}) {
  const node = type === "code"
    ? {
        id: createId("code"),
        type,
        x: point.x,
        y: point.y,
        width: 460,
        height: 260,
        language: overrides.language ?? "javascript",
        code: overrides.code ?? ""
      }
    : {
        id: createId("act"),
        type,
        x: point.x,
        y: point.y,
        width: 260,
        height: 132,
        text: overrides.text ?? "New activity"
      };

  canvas.nodes.push(node);
  selectedId = node.id;
  render();
  queueSave();

  return node;
}

function createConnectedActivity(source, direction) {
  const offset = {
    top: { x: 0, y: -220 },
    right: { x: 360, y: 0 },
    bottom: { x: 0, y: 220 },
    left: { x: -360, y: 0 }
  }[direction] ?? { x: 360, y: 0 };

  const node = {
    id: createId("act"),
    type: "activity",
    x: source.x + offset.x,
    y: source.y + offset.y,
    width: 260,
    height: 132,
    text: "Next activity"
  };

  canvas.nodes.push(node);
  canvas.edges.push({
    id: createId("edge"),
    from: direction === "left" || direction === "top" ? node.id : source.id,
    to: direction === "left" || direction === "top" ? source.id : node.id,
    label: ""
  });

  selectedId = node.id;
  render();
  queueSave();
}

function centerPoint() {
  const rect = viewport.getBoundingClientRect();
  return screenToWorld(rect.left + rect.width / 2 - 130, rect.top + rect.height / 2 - 80);
}

function screenToWorld(clientX, clientY) {
  const rect = viewport.getBoundingClientRect();
  return {
    x: (clientX - rect.left - canvas.viewport.x) / canvas.viewport.scale,
    y: (clientY - rect.top - canvas.viewport.y) / canvas.viewport.scale
  };
}

function anchorPoint(node, other) {
  const center = {
    x: node.x + node.width / 2,
    y: node.y + node.height / 2
  };
  const otherCenter = {
    x: other.x + other.width / 2,
    y: other.y + other.height / 2
  };
  const horizontal = Math.abs(otherCenter.x - center.x) > Math.abs(otherCenter.y - center.y);

  if (horizontal) {
    return {
      x: otherCenter.x > center.x ? node.x + node.width : node.x,
      y: center.y
    };
  }

  return {
    x: center.x,
    y: otherCenter.y > center.y ? node.y + node.height : node.y
  };
}

function fitCanvas() {
  if (canvas.nodes.length === 0) return;

  const bounds = canvas.nodes.reduce((acc, node) => {
    acc.minX = Math.min(acc.minX, node.x);
    acc.minY = Math.min(acc.minY, node.y);
    acc.maxX = Math.max(acc.maxX, node.x + node.width);
    acc.maxY = Math.max(acc.maxY, node.y + node.height);
    return acc;
  }, { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });

  const rect = viewport.getBoundingClientRect();
  const width = bounds.maxX - bounds.minX;
  const height = bounds.maxY - bounds.minY;
  const scale = clamp(Math.min((rect.width - 180) / width, (rect.height - 180) / height), 0.45, 1.35);

  canvas.viewport.scale = scale;
  canvas.viewport.x = rect.width / 2 - (bounds.minX + width / 2) * scale;
  canvas.viewport.y = rect.height / 2 - (bounds.minY + height / 2) * scale;
  applyViewport();
  queueSave();
}

async function copyCanvasJson() {
  const raw = JSON.stringify(canvas, null, 2);
  await navigator.clipboard.writeText(raw);
  setStatus("Canvas JSON copied", "saved");
}

async function refreshFromDisk() {
  if (localEditInFlight || dragState || document.activeElement?.matches("textarea, select")) return;

  const next = await apiGet("/api/canvas");
  if (next.updatedAt === lastSavedAt) return;

  canvas = next;
  lastSavedAt = next.updatedAt;
  applyViewport();
  render();
  setStatus("Synced from repo", "saved");
}

function queueSave() {
  window.clearTimeout(saveTimer);
  setStatus("Saving...", "saving");
  saveTimer = window.setTimeout(saveCanvas, 320);
}

async function saveCanvas() {
  localEditInFlight = true;

  try {
    canvas = await apiPut("/api/canvas", {
      ...canvas,
      actor: "web"
    });
    lastSavedAt = canvas.updatedAt;
    setStatus("Saved to repo", "saved");
  } catch (error) {
    console.error(error);
    if (error.status === 409) {
      canvas = await apiGet("/api/canvas");
      lastSavedAt = canvas.updatedAt;
      applyViewport();
      render();
      setStatus("Synced newer repo version", "saved");
      return;
    }
    setStatus("Save failed", "error");
  } finally {
    localEditInFlight = false;
  }
}

function setStatus(message, state) {
  saveStatus.textContent = message;
  saveStatus.classList.remove("is-saved", "is-saving", "is-error");
  saveStatus.classList.add(`is-${state}`);
}

function getNode(id) {
  return canvas.nodes.find((node) => node.id === id);
}

function formatCode(raw, language) {
  const code = raw.replace(/\s+$/g, "");

  if (language === "json") {
    try {
      return JSON.stringify(JSON.parse(code), null, 2);
    } catch {
      return code;
    }
  }

  if (["javascript", "typescript", "csharp", "cpp"].includes(language)) {
    return softBraceFormat(code);
  }

  if (language === "markdown") {
    return code.replace(/\n{3,}/g, "\n\n");
  }

  return code;
}

function softBraceFormat(code) {
  let depth = 0;
  const tokens = code
    .replace(/\{/g, "{\n")
    .replace(/\}/g, "\n}\n")
    .replace(/;/g, ";\n")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  return tokens.map((line) => {
    if (line.startsWith("}")) depth = Math.max(0, depth - 1);
    const output = `${"  ".repeat(depth)}${line}`;
    if (line.endsWith("{")) depth += 1;
    return output;
  }).join("\n");
}

async function apiGet(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(await response.text());
  return response.json();
}

async function apiPut(path, body) {
  const response = await fetch(path, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  if (!response.ok) {
    const error = new Error(await response.text());
    error.status = response.status;
    throw error;
  }
  return response.json();
}

function createId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
