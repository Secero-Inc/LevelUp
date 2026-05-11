import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { LevelUpStore } from "./store.js";

const tempDirs: string[] = [];

async function createTempRoot() {
  const root = await mkdtemp(path.join(os.tmpdir(), "levelup-store-"));
  tempDirs.push(root);
  return root;
}

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0, tempDirs.length).map(async (dir) => {
      await import("node:fs/promises").then(({ rm }) =>
        rm(dir, { recursive: true, force: true })
      );
    })
  );
});

describe("LevelUpStore", () => {
  it("initializes repo-backed docs and agent instructions", async () => {
    const root = await createTempRoot();
    const store = new LevelUpStore(root);

    const mainDoc = await store.initialize();
    const agentsPath = path.join(root, ".levelup", "AGENTS.md");
    const agentsContents = await readFile(agentsPath, "utf8");

    expect(mainDoc.id).toBe("main");
    expect(agentsContents).toContain("LevelUp Agent Guide");
  });

  it("creates and updates nodes inside the saved document", async () => {
    const root = await createTempRoot();
    const store = new LevelUpStore(root);

    await store.initialize();
    await store.createNode("main", {
      id: "activity-next",
      type: "activity",
      label: "Next step",
      details: "Created from a test",
      position: { x: 400, y: 200 },
      size: { width: 220, height: 120 }
    });
    const updated = await store.updateNode("main", "activity-next", {
      details: "Updated details"
    });

    const node = updated.nodes.find((entry) => entry.id === "activity-next");
    expect(node?.type).toBe("activity");
    expect(node && "details" in node ? node.details : "").toBe("Updated details");
  });
});
