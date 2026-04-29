# LevelUp

LevelUp is a repo-native visual documentation canvas for humans and AI agents. It is the "Miro for documentation" layer that lives with your code, so product flow, implementation notes, and architecture context can be updated in the same branch and reviewed in the same PR as the code.

## Why

Teams build tech debt when the code changes faster than the shared mental model. LevelUp gives the team and their agents a shared visual second brain:

- Humans open a local canvas, add activity boxes, connect flows, and write code or markdown notes.
- Agents read the same canvas, update it when behavior changes, and write directly to repo-saved state.
- Documentation versions with Git because the source of truth is `.levelup/canvas.json`.

## Quick Start

```bash
npm install
npm run dev
```

Then open `http://localhost:4317`.

For package-style usage in another repo, the intended workflow is:

```bash
npm install --save-dev levelup-ai-docs
npx levelup init
npx levelup dev
```

## Canvas Basics

- Double-click the white grid to add an activity box.
- Drag the canvas background to pan.
- Drag a box by its top grip.
- Hover a box and click a `+` edge handle to add a connected activity box.
- Use the bottom toolbar to add activity boxes, add code blocks, fit the view, or copy the canvas JSON.
- Code blocks support JSON, Markdown, JavaScript, TypeScript, C#, C++, Python, Shell, SQL, and YAML labels. JSON can be pretty-formatted in place.

## Agent API

When LevelUp is running locally, agents can use:

```text
GET  http://localhost:4317/api/agent/state
GET  http://localhost:4317/api/agent/tools
POST http://localhost:4317/api/agent/actions
```

Example:

```bash
curl -X POST http://localhost:4317/api/agent/actions \
  -H "Content-Type: application/json" \
  -d '{
    "actor": "claude-code",
    "actions": [
      {
        "type": "create_activity",
        "text": "Document the checkout retry behavior",
        "x": 180,
        "y": 220
      }
    ]
  }'
```

Agents can also edit `.levelup/canvas.json` directly when the server is not running. The HTTP API is safer for live collaboration because it validates and normalizes writes.

## Data Model

LevelUp stores a single canvas document:

```text
.levelup/canvas.json
```

The document contains:

- `nodes`: activity boxes and code blocks.
- `edges`: directional links between nodes.
- `viewport`: the saved canvas position and zoom.
- `meta`: product-level metadata.

An append-only edit trail is stored at:

```text
.levelup/events.ndjson
```

## CLI

```bash
levelup init
levelup dev --port 4317
levelup tools
```

## Product Direction

This MVP proves the core loop: install LevelUp, open a local visual canvas, let agents read/write documentation, and commit the resulting docs with the repo. Natural next steps are real-time collaboration, richer diagram primitives, agent SDK adapters, merge-aware doc conflict handling, and deeper codebase context indexing.
