#!/usr/bin/env node

import { startServer } from "../src/server.js";
import { ensureStore, getStorePath, readCanvas } from "../src/levelup-store.js";

const args = process.argv.slice(2);
const command = args[0] ?? "help";

function getFlag(name, fallback) {
  const index = args.indexOf(name);
  if (index === -1) return fallback;
  return args[index + 1] ?? fallback;
}

function printHelp() {
  console.log(`
LevelUp - repo-native visual documentation for humans and AI agents.

Usage:
  levelup init                 Create .levelup/canvas.json in this repo
  levelup dev [--port 4317]    Start the local LevelUp canvas
  levelup tools                Print agent API instructions
  levelup help                 Show this help

Repo state:
  .levelup/canvas.json         Versioned visual documentation
  .levelup/events.ndjson       Append-only edit history for agent/human actions
`);
}

async function main() {
  if (command === "init") {
    await ensureStore(process.cwd());
    const canvas = await readCanvas(process.cwd());
    console.log(`LevelUp initialized at ${getStorePath(process.cwd())}`);
    console.log(`${canvas.nodes.length} nodes and ${canvas.edges.length} links are ready to edit.`);
    return;
  }

  if (command === "dev" || command === "start") {
    const port = Number.parseInt(getFlag("--port", process.env.LEVELUP_PORT ?? "4317"), 10);
    await startServer({ root: process.cwd(), port });
    return;
  }

  if (command === "tools") {
    console.log(`
Agent workflow:
  1. Run: levelup dev
  2. Read:  GET  http://localhost:4317/api/agent/state
  3. Tools: GET  http://localhost:4317/api/agent/tools
  4. Write: POST http://localhost:4317/api/agent/actions

Example write:
  curl -X POST http://localhost:4317/api/agent/actions \\
    -H "Content-Type: application/json" \\
    -d '{"actor":"claude-code","actions":[{"type":"create_activity","text":"Authentication flow","x":160,"y":160}]}'

Everything is saved into .levelup/ so docs travel with branches, PRs, and merges.
`);
    return;
  }

  printHelp();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
