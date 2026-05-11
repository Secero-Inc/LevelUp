import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { createLevelUpApp } from "./server.js";

const tempDirs: string[] = [];

async function createTempRoot() {
  const root = await mkdtemp(path.join(os.tmpdir(), "levelup-api-"));
  tempDirs.push(root);
  return root;
}

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0, tempDirs.length).map((dir) =>
      rm(dir, { recursive: true, force: true })
    )
  );
});

describe("LevelUp API", () => {
  it("creates nodes and edges through the HTTP API", async () => {
    const root = await createTempRoot();
    const { app, store } = createLevelUpApp({ rootDir: root });
    await store.initialize();

    const nodeResponse = await request(app).post("/api/docs/main/nodes").send({
      id: "api-activity",
      type: "activity",
      label: "Investigate bug",
      details: "Agent-created node",
      position: { x: 320, y: 160 },
      size: { width: 220, height: 120 }
    });

    expect(nodeResponse.status).toBe(201);
    expect(nodeResponse.body.nodes).toHaveLength(2);

    const edgeResponse = await request(app).post("/api/docs/main/edges").send({
      id: "api-edge",
      source: "activity-root",
      target: "api-activity",
      label: "next"
    });

    expect(edgeResponse.status).toBe(201);
    expect(edgeResponse.body.edges[0].source).toBe("activity-root");

    const patchResponse = await request(app)
      .patch("/api/docs/main/nodes/api-activity")
      .send({ details: "Patched from API" });

    expect(patchResponse.status).toBe(200);
    const patched = patchResponse.body.nodes.find(
      (node: { id: string; details?: string }) => node.id === "api-activity"
    );
    expect(patched?.details).toBe("Patched from API");
  });
});
