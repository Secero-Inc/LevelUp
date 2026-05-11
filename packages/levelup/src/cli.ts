#!/usr/bin/env node

import { existsSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { spawn } from "node:child_process";
import { Command } from "commander";
import { getBundledWebRoot } from "./paths.js";
import { LevelUpStore } from "./store.js";
import { startLevelUpServer } from "./server.js";

const program = new Command();

program
  .name("levelup")
  .description("Local-first visual documentation for humans and AI agents.")
  .version("0.1.0");

program
  .command("init")
  .description("Create .levelup and the starter canvas document.")
  .action(async () => {
    const store = new LevelUpStore(process.cwd());
    const doc = await store.initialize();
    console.log(`Initialized LevelUp in ${store.levelUpDir}`);
    console.log(`Starter document: ${doc.id}`);
  });

program
  .command("dev")
  .description("Start the local LevelUp API server and web app.")
  .option("--port <port>", "API port", "4310")
  .option("--web-port <port>", "Web port", "5173")
  .option("--host <host>", "Bind host", "127.0.0.1")
  .option("--no-web", "Start only the API server")
  .action(async (options) => {
    const port = Number.parseInt(options.port, 10);
    const server = await startLevelUpServer(port, { rootDir: process.cwd() });
    console.log(`LevelUp API running at http://${options.host}:${port}`);

    let webProcess: ReturnType<typeof spawn> | undefined;
    if (options.web) {
      const bundledWeb = getBundledWebRoot();
      if (bundledWeb) {
        console.log(`Canvas and API: http://${options.host}:${port}/`);
      } else {
        const webDir = path.resolve(process.cwd(), "apps/web");
        if (existsSync(path.join(webDir, "package.json"))) {
          webProcess = spawn(
            "npm",
            ["run", "dev", "--", "--host", options.host, "--port", options.webPort],
            {
              cwd: webDir,
              stdio: "inherit",
              shell: process.platform === "win32"
            }
          );
          console.log(`LevelUp web app starting at http://${options.host}:${options.webPort}`);
        } else {
          console.warn(
            "Bundled UI not found and apps/web is missing. Run from the LevelUp monorepo, or install a published build that includes static assets."
          );
        }
      }
    }

    const shutdown = () => {
      webProcess?.kill("SIGTERM");
      server.close(() => {
        process.exit(0);
      });
    };

    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
  });

const docs = program.command("docs").description("Read and write LevelUp documents.");

docs
  .command("list")
  .description("List available LevelUp documents.")
  .action(async () => {
    const store = new LevelUpStore(process.cwd());
    const documents = await store.listDocuments();
    console.log(JSON.stringify(documents, null, 2));
  });

docs
  .command("read")
  .argument("<id>", "Document id")
  .description("Read a LevelUp document as JSON.")
  .action(async (id: string) => {
    const store = new LevelUpStore(process.cwd());
    const doc = await store.readDocument(id);
    console.log(JSON.stringify(doc, null, 2));
  });

docs
  .command("write")
  .argument("<id>", "Document id")
  .requiredOption("--json <payload>", "JSON payload for the document")
  .description("Write a full LevelUp document payload.")
  .action(async (id: string, options: { json: string }) => {
    const store = new LevelUpStore(process.cwd());
    const payload = JSON.parse(options.json) as unknown;
    const doc = await store.writeDocument(id, payload);
    console.log(JSON.stringify(doc, null, 2));
  });

// Default to `dev` when invoked with no subcommand (or only flags), so
// `npx levelup-visual` is enough to init and start the canvas + API.
const knownSubcommands = new Set([
  "init",
  "dev",
  "docs",
  "help",
  "--help",
  "-h",
  "--version",
  "-V"
]);
const firstArg = process.argv[2];
if (!firstArg || !knownSubcommands.has(firstArg)) {
  process.argv.splice(2, 0, "dev");
}

program.parseAsync(process.argv);
