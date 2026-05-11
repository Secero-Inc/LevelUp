# LevelUp

LevelUp is a local-first visual documentation workspace for humans and AI agents.
It treats system diagrams, process maps, and code-aware notes as repo-backed assets
so documentation evolves with the codebase instead of drifting away from it.

## MVP included here

- A React canvas app with a white grid backdrop
- Activity boxes with inline editing, dragging, resizing, and quick-add flow creation
- Code block nodes with language switching for JSON, Markdown, JavaScript, TypeScript, C#, and C++
- A repo-backed `.levelup` document store that versions naturally with Git
- A local API and CLI so agents can read and write the same docs users see

## Workspace layout

- `apps/web`: browser canvas UI
- `packages/levelup`: schema, file store, HTTP API, CLI, and tests

## Use it in any repo

One command, no install required:

```bash
npx levelup-visual
```

That auto-creates `.levelup/` in your current directory and starts the canvas
plus API on `http://127.0.0.1:4310`. Open that URL in your browser.

Once it's running, your AI agent (Cursor, Claude Code, Replit, etc.) can read
and write the same canvas via the local HTTP API or the `levelup docs`
sub-commands.

The generated `.levelup/AGENTS.md` file documents the stable commands and API
shape an external agent can use.

## Develop on this monorepo

```bash
npm install
npm run dev
```

Web UI on `http://localhost:5173`, API on `http://localhost:4310`.

## npm package

The CLI and server are published as **`levelup-visual`** because the package
name [`levelup`](https://www.npmjs.com/package/levelup) is already taken on npm
(it's an existing LevelDB wrapper). The CLI binary is still `levelup`; running
it with no arguments defaults to `dev`.

To ship under a name you control (for example `@your-org/levelup`), change the
`"name"` field in `packages/levelup/package.json`, ensure the scope exists on
npm, then publish with `--access public`.

Publish from the monorepo (builds UI into `packages/levelup/static` and
compiles `dist/`):

```bash
npm run build --workspace levelup-visual
npm publish --workspace levelup-visual --access public
```
