import { readFile } from "node:fs/promises";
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
