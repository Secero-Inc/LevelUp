# LevelUp

LevelUp is a repo-native visual documentation canvas for humans and AI agents. It is the "Miro for documentation" layer that lives with your code, so product flow, implementation notes, and architecture context can be updated in the same branch and reviewed in the same PR as the code.

## Why

Teams build tech debt when the code changes faster than the shared mental model. LevelUp gives the team and their agents a shared visual second brain:

- Humans open a local canvas, add activity boxes, plain text notes, and JSON blocks, then connect them into a flow.
- Agents read the same canvas, update it when behavior changes, and write directly to repo-saved state.
- Documentation versions with Git because the source of truth is the `levelUp/docs/` record set.

## Quick Start

```bash
npm install
npm run init
npm run dev
```

Then open `http://localhost:4317`.

For package-style usage in another repo, the intended workflow is:

```bash
npm install --save-dev levelup-ai-docs
npx levelup init
npx levelup dev
# or
node levelUp/src/run-levelup.mjs
```

## Canvas Basics

- Double-click the white grid to add an activity box.
- Drag the canvas background to pan.
- Drag a box by its top grip.
- Hover a box and click a `+` edge handle to add a connected activity box.
- Use the bottom toolbar to add activity boxes, plain text elements, JSON elements, fit the view, paste a copied element, or copy the canvas JSON.
- Use `Cmd+C` / `Cmd+V` to copy and paste the selected element, and `Delete` / `Backspace` to remove it when you are not typing.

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
        "type": "create_activity_box",
        "value": "Document the checkout retry behavior",
        "x": 180,
        "y": 220
      }
    ]
  }'
```

Agents can also edit the JSON files in `levelUp/docs/level`, `levelUp/docs/element`, and `levelUp/docs/connector` directly when the server is not running. The HTTP API is safer for live collaboration because it validates and rewrites the record set coherently.

## Data Model

LevelUp stores documentation in a dedicated workspace:

```text
levelUp/
  docs/
    level/
    element/
    connector/
  agentSkills/
  src/
```

The document contains:

- `levelUp/docs/level/<id>.json`: level records, including name, viewport, element positions, and connector ids.
- `levelUp/docs/element/<id>.json`: element records, including `type`, `width`, `height`, and `value`.
- `levelUp/docs/connector/<id>.json`: connector records, including `left_element_id`, `right_element_id`, and `why_behind_connection`.
- `levelUp/agentSkills/*.md`: guidance for agents reading and writing the docs safely.
- `levelUp/src/`: consumer-owned launcher and config files for starting the app in that repo.

Example:

```json
{
  "id": "level-main",
  "name": "Main",
  "viewport": { "x": 80, "y": 80, "scale": 1 },
  "elements": {
    "element-a": { "x": 120, "y": 140 },
    "element-b": { "x": 520, "y": 160 }
  },
  "connectors": ["connector-a-b"],
  "updatedAt": "2026-04-29T00:00:00.000Z"
}
```

An element file looks like:

```json
{
  "id": "element-a",
  "type": "activity_box",
  "width": 260,
  "height": 132,
  "value": "Plain-language product step",
  "updatedAt": "2026-04-29T00:00:00.000Z"
}
```

A connector file looks like:

```json
{
  "id": "connector-a-b",
  "why_behind_connection": "explains",
  "left_element_id": "element-a",
  "right_element_id": "element-b",
  "updatedAt": "2026-04-29T00:00:00.000Z"
}
```

## CLI

```bash
levelup init
levelup dev --port 4317
levelup tools
```

## Local Testing

Use this workflow before publishing so you know the package works in another repo.

### 1. Build a tarball

From the LevelUp package repo:

```bash
npm pack
```

That produces a file like `levelup-ai-docs-0.1.0.tgz`.

### 2. Install it into a separate test repo

Create or pick another local repo, then install the tarball there:

```bash
mkdir ../levelup-package-test
cd ../levelup-package-test
npm init -y
npm install --save-dev ../LevelUp/levelup-ai-docs-0.1.0.tgz
```

### 3. Initialize the workspace

From the test repo root:

```bash
npx levelup init
```

You should now see:

```text
levelUp/
  docs/
    level/
    element/
    connector/
  agentSkills/
  src/
```

The generated `levelUp/src/` folder should include:

- `README.md`
- `levelup.config.json`
- `run-levelup.mjs`

### 4. Start the app

From the same test repo:

```bash
npx levelup dev
# or
node levelUp/src/run-levelup.mjs
```

Then open `http://localhost:4317`.

### 5. Verify persistence

In the UI:

- create a new activity box or JSON block
- move it
- connect it
- delete or copy/paste an element

Then confirm the changes were written as individual files under:

- `levelUp/docs/level/`
- `levelUp/docs/element/`
- `levelUp/docs/connector/`

The quick API check is:

```bash
curl http://localhost:4317/api/canvas
curl http://localhost:4317/api/agent/tools
```

### 6. Verify docs are git-trackable

Still in the test repo:

```bash
git status
```

You should see the `levelUp/` files as normal repo content that can be reviewed and committed like source code.

## Product Direction

This MVP proves the core loop: install LevelUp, open a local visual canvas, let agents read/write documentation, and commit the resulting docs with the repo. Natural next steps are real-time collaboration, richer diagram primitives, agent SDK adapters, merge-aware doc conflict handling, and deeper codebase context indexing.
