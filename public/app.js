const viewport = document.querySelector("#viewport");
const world = document.querySelector("#world");
const nodesLayer = document.querySelector("#nodes");
const edgesLayer = document.querySelector("#edges");
const saveStatus = document.querySelector("#saveStatus");
const activityTemplate = document.querySelector("#activityTemplate");
const plainTextTemplate = document.querySelector("#plainTextTemplate");
const jsonTemplate = document.querySelector("#jsonTemplate");

let canvas = null;
let selectedId = null;
let dragState = null;
let copiedRecord = null;
let connectorRenderFrame = null;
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
  createElement("activity_box", centeredTopLeft("activity_box"), { value: "New activity" });
});

document.querySelector("#addPlainText").addEventListener("click", () => {
  createElement("plain_text", centeredTopLeft("plain_text"), { value: "" });
});

document.querySelector("#addJson").addEventListener("click", () => {
  createElement("json", centeredTopLeft("json"), { value: "{\n  \n}" });
});

document.querySelector("#fitCanvas").addEventListener("click", fitCanvas);
document.querySelector("#pasteNode").addEventListener("click", pasteCopiedElement);
document.querySelector("#exportCanvas").addEventListener("click", copyCanvasJson);

window.addEventListener("keydown", (event) => {
  if (isEditableTarget(event.target)) return;

  if ((event.key === "Delete" || event.key === "Backspace") && selectedId) {
    event.preventDefault();
    deleteSelectedElement();
  }

  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "c" && selectedId) {
    event.preventDefault();
    copySelectedElement();
  }

  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "v") {
    event.preventDefault();
    pasteCopiedElement();
  }
});

viewport.addEventListener("dblclick", (event) => {
  if (event.target !== viewport && event.target !== world && event.target !== nodesLayer && event.target !== edgesLayer) {
    return;
  }

  createElement("activity_box", screenToWorld(event.clientX, event.clientY), { value: "" });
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

  if (dragState.type === "element") {
    const record = getElementRecord(dragState.id);
    if (!record) return;

    const pointer = screenToWorld(event.clientX, event.clientY);
    record.position.x = pointer.x - dragState.grabOffsetX;
    record.position.y = pointer.y - dragState.grabOffsetY;
    positionElement(document.querySelector(`[data-id="${dragState.id}"]`), record);
    requestConnectorRender();
    queueSave();
  }
});

window.addEventListener("pointerup", (event) => {
  if (!dragState) return;

  if (dragState.type === "pan") {
    viewport.releasePointerCapture?.(event.pointerId);
    viewport.classList.remove("is-panning");
  }

  if (dragState.type === "element") {
    const element = document.querySelector(`[data-id="${dragState.id}"]`);
    element?.classList.remove("is-dragging");
    element?.releasePointerCapture?.(event.pointerId);
  }

  dragState = null;
});

function render() {
  nodesLayer.replaceChildren();
  for (const record of getElementRecords()) {
    nodesLayer.append(createElementNode(record));
  }
  renderConnectors();
}

function createElementNode(record) {
  const fragment = record.element.type === "activity_box"
    ? activityTemplate.content.cloneNode(true)
    : record.element.type === "json"
      ? jsonTemplate.content.cloneNode(true)
      : plainTextTemplate.content.cloneNode(true);
  const node = fragment.querySelector("[data-node]");

  node.dataset.id = record.element.id;
  node.classList.toggle("is-selected", record.element.id === selectedId);
  positionElement(node, record);
  addNodeActions(node);
  addConnectorHandles(node);

  node.addEventListener("pointerdown", (event) => {
    selectedId = record.element.id;
    updateSelection();

    const isInteractive = isEditableTarget(event.target) || event.target.closest("button");
    if (event.button !== 0 || isInteractive) return;

    const pointer = screenToWorld(event.clientX, event.clientY);
    dragState = {
      type: "element",
      id: record.element.id,
      grabOffsetX: pointer.x - record.position.x,
      grabOffsetY: pointer.y - record.position.y
    };

    node.classList.add("is-dragging");
    node.setPointerCapture(event.pointerId);
    event.preventDefault();
  });

  wireElementEditor(node, record);
  return node;
}

function wireElementEditor(node, record) {
  if (record.element.type === "activity_box") {
    const textarea = node.querySelector(".activity-text");
    textarea.value = record.element.value;
    textarea.addEventListener("input", () => {
      record.element.value = textarea.value;
      queueSave();
    });
    if (record.element.value === "") {
      requestAnimationFrame(() => textarea.focus());
    }
    return;
  }

  if (record.element.type === "plain_text") {
    const textarea = node.querySelector(".plain-text");
    textarea.value = record.element.value;
    textarea.addEventListener("input", () => {
      record.element.value = textarea.value;
      queueSave();
    });
    return;
  }

  const textarea = node.querySelector(".json-text");
  const formatButton = node.querySelector(".format-json");
  textarea.value = record.element.value;
  textarea.addEventListener("input", () => {
    record.element.value = textarea.value;
    queueSave();
  });
  formatButton.addEventListener("click", () => {
    record.element.value = formatJson(textarea.value);
    textarea.value = record.element.value;
    queueSave();
  });
}

function addNodeActions(node) {
  const actions = document.createElement("div");
  actions.className = "node-actions";
  actions.innerHTML = `
    <button class="node-action" type="button" data-node-action="copy" aria-label="Copy element">Copy</button>
    <button class="node-action node-action-danger" type="button" data-node-action="delete" aria-label="Delete element">Delete</button>
  `;
  actions.addEventListener("click", (event) => {
    const button = event.target.closest("[data-node-action]");
    if (!button) return;

    selectedId = node.dataset.id;
    updateSelection();

    if (button.dataset.nodeAction === "copy") {
      copySelectedElement();
    } else {
      deleteSelectedElement();
    }
  });
  node.append(actions);
}

function addConnectorHandles(node) {
  const handles = document.createElement("div");
  handles.innerHTML = `
    <button class="edge-handle edge-handle-top" type="button" data-edge-direction="top" aria-label="Add connected activity above">+</button>
    <button class="edge-handle edge-handle-right" type="button" data-edge-direction="right" aria-label="Add connected activity to the right">+</button>
    <button class="edge-handle edge-handle-bottom" type="button" data-edge-direction="bottom" aria-label="Add connected activity below">+</button>
    <button class="edge-handle edge-handle-left" type="button" data-edge-direction="left" aria-label="Add connected activity to the left">+</button>
  `;
  for (const handle of handles.querySelectorAll("[data-edge-direction]")) {
    handle.addEventListener("click", () => {
      createConnectedActivity(node.dataset.id, handle.dataset.edgeDirection);
    });
  }
  node.append(...handles.children);
}

function renderConnectors() {
  connectorRenderFrame = null;
  const marker = `
    <defs>
      <marker id="arrow" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto" markerUnits="strokeWidth">
        <path d="M0,0 L0,6 L9,3 z" fill="rgba(41, 71, 55, 0.72)"></path>
      </marker>
    </defs>
  `;

  const paths = getActiveLevel().connectors.map((connector) => {
    const left = getElementRecord(connector.left_element_id);
    const right = getElementRecord(connector.right_element_id);
    if (!left || !right) return "";

    const start = anchorPoint(left, right);
    const end = anchorPoint(right, left);
    const dx = Math.max(80, Math.abs(end.x - start.x) * 0.48);
    const path = `M ${start.x} ${start.y} C ${start.x + dx} ${start.y}, ${end.x - dx} ${end.y}, ${end.x} ${end.y}`;
    const labelX = (start.x + end.x) / 2;
    const labelY = (start.y + end.y) / 2 - 10;
    const label = connector.why_behind_connection
      ? `<text class="edge-label" x="${labelX}" y="${labelY}" text-anchor="middle">${escapeHtml(connector.why_behind_connection)}</text>`
      : "";

    return `<path class="edge-path" d="${path}" marker-end="url(#arrow)"></path>${label}`;
  });

  edgesLayer.innerHTML = `${marker}${paths.join("")}`;
}

function requestConnectorRender() {
  if (connectorRenderFrame) return;
  connectorRenderFrame = window.requestAnimationFrame(renderConnectors);
}

function positionElement(node, record) {
  if (!node) return;
  node.style.transform = `translate3d(${record.position.x}px, ${record.position.y}px, 0)`;
  node.style.width = `${record.element.width}px`;
  node.style.height = `${record.element.height}px`;
}

function applyViewport() {
  world.style.transform = `translate(${canvas.viewport.x}px, ${canvas.viewport.y}px) scale(${canvas.viewport.scale})`;
  viewport.style.backgroundPosition = `${canvas.viewport.x}px ${canvas.viewport.y}px`;
  viewport.style.backgroundSize = `${32 * canvas.viewport.scale}px ${32 * canvas.viewport.scale}px`;
}

function updateSelection() {
  for (const node of nodesLayer.querySelectorAll("[data-node]")) {
    node.classList.toggle("is-selected", node.dataset.id === selectedId);
  }
}

async function deleteSelectedElement() {
  const record = getElementRecord(selectedId);
  if (!record) return;

  delete getActiveLevel().elements[selectedId];
  getActiveLevel().connectors = getActiveLevel().connectors.filter((connector) => {
    return connector.left_element_id !== selectedId && connector.right_element_id !== selectedId;
  });
  selectedId = null;
  render();
  queueSave();
}

async function copySelectedElement() {
  const record = getElementRecord(selectedId);
  if (!record) return;

  copiedRecord = structuredClone(record);

  try {
    await navigator.clipboard.writeText(JSON.stringify({
      type: "levelup-element-record",
      record
    }, null, 2));
  } catch {
    // Clipboard access can be blocked outside a direct browser gesture.
  }

  setStatus("Element copied", "saved");
}

async function pasteCopiedElement() {
  const sourceRecord = copiedRecord ?? await readCopiedElementFromClipboard();
  if (!sourceRecord) {
    setStatus("Copy an element first", "error");
    return;
  }

  const next = structuredClone(sourceRecord);
  next.element.id = createId("element");
  next.position.x += 32;
  next.position.y += 32;

  copiedRecord = structuredClone(next);
  getActiveLevel().elements[next.element.id] = next;
  selectedId = next.element.id;
  render();
  queueSave();
}

async function readCopiedElementFromClipboard() {
  try {
    const raw = await navigator.clipboard.readText();
    const parsed = JSON.parse(raw);
    if (parsed?.type !== "levelup-element-record" || !parsed.record?.element?.type) return null;
    return parsed.record;
  } catch {
    return null;
  }
}

function createElement(type, point, overrides = {}) {
  const record = {
    position: {
      x: point.x,
      y: point.y
    },
    element: createElementPayload(type, overrides)
  };

  getActiveLevel().elements[record.element.id] = record;
  selectedId = record.element.id;
  render();
  queueSave();
  return record;
}

function createElementPayload(type, overrides = {}) {
  if (type === "activity_box") {
    return {
      id: createId("element"),
      type,
      width: overrides.width ?? 260,
      height: overrides.height ?? 132,
      value: overrides.value ?? "New activity"
    };
  }

  if (type === "json") {
    return {
      id: createId("element"),
      type,
      width: overrides.width ?? 520,
      height: overrides.height ?? 300,
      value: formatJson(overrides.value ?? "{\n  \n}")
    };
  }

  return {
    id: createId("element"),
    type: "plain_text",
    width: overrides.width ?? 460,
    height: overrides.height ?? 260,
    value: overrides.value ?? ""
  };
}

function createConnectedActivity(sourceId, direction) {
  const source = getElementRecord(sourceId);
  if (!source) return;

  const offset = {
    top: { x: 0, y: -220 },
    right: { x: 360, y: 0 },
    bottom: { x: 0, y: 220 },
    left: { x: -360, y: 0 }
  }[direction] ?? { x: 360, y: 0 };

  const next = {
    position: {
      x: source.position.x + offset.x,
      y: source.position.y + offset.y
    },
    element: createElementPayload("activity_box", { value: "Next activity" })
  };

  getActiveLevel().elements[next.element.id] = next;
  getActiveLevel().connectors.push({
    id: createId("connector"),
    why_behind_connection: "",
    left_element_id: direction === "left" || direction === "top" ? next.element.id : sourceId,
    right_element_id: direction === "left" || direction === "top" ? sourceId : next.element.id
  });

  selectedId = next.element.id;
  render();
  queueSave();
}

function centeredTopLeft(type) {
  const rect = viewport.getBoundingClientRect();
  const size = {
    activity_box: { width: 260, height: 132 },
    plain_text: { width: 460, height: 260 },
    json: { width: 520, height: 300 }
  }[type];

  return screenToWorld(
    rect.left + rect.width / 2 - size.width / 2,
    rect.top + rect.height / 2 - size.height / 2
  );
}

function screenToWorld(clientX, clientY) {
  const rect = viewport.getBoundingClientRect();
  return {
    x: (clientX - rect.left - canvas.viewport.x) / canvas.viewport.scale,
    y: (clientY - rect.top - canvas.viewport.y) / canvas.viewport.scale
  };
}

function anchorPoint(source, target) {
  const sourceCenter = {
    x: source.position.x + source.element.width / 2,
    y: source.position.y + source.element.height / 2
  };
  const targetCenter = {
    x: target.position.x + target.element.width / 2,
    y: target.position.y + target.element.height / 2
  };
  const horizontal = Math.abs(targetCenter.x - sourceCenter.x) > Math.abs(targetCenter.y - sourceCenter.y);

  if (horizontal) {
    return {
      x: targetCenter.x > sourceCenter.x ? source.position.x + source.element.width : source.position.x,
      y: sourceCenter.y
    };
  }

  return {
    x: sourceCenter.x,
    y: targetCenter.y > sourceCenter.y ? source.position.y + source.element.height : source.position.y
  };
}

function fitCanvas() {
  const records = getElementRecords();
  if (records.length === 0) return;

  const bounds = records.reduce((acc, record) => {
    acc.minX = Math.min(acc.minX, record.position.x);
    acc.minY = Math.min(acc.minY, record.position.y);
    acc.maxX = Math.max(acc.maxX, record.position.x + record.element.width);
    acc.maxY = Math.max(acc.maxY, record.position.y + record.element.height);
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

function getActiveLevel() {
  if (!Array.isArray(canvas.levels) || canvas.levels.length === 0) {
    canvas.levels = [{
      id: createId("level"),
      name: "Main",
      elements: {},
      connectors: []
    }];
  }
  return canvas.levels[0];
}

function getElementRecords() {
  return Object.values(getActiveLevel().elements);
}

function getElementRecord(id) {
  return getActiveLevel().elements[id] ?? null;
}

function setStatus(message, state) {
  saveStatus.textContent = message;
  saveStatus.classList.remove("is-saved", "is-saving", "is-error");
  saveStatus.classList.add(`is-${state}`);
}

function formatJson(raw) {
  const value = raw.replace(/\s+$/g, "");
  try {
    return JSON.stringify(JSON.parse(value), null, 2);
  } catch {
    return value;
  }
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

function isEditableTarget(target) {
  return target instanceof HTMLElement && Boolean(target.closest("textarea, input, select, option, [contenteditable='true']"));
}
