import path from "node:path";
import express, { type Request, type Response } from "express";
import cors from "cors";
import {
  edgeCreateSchema,
  levelupDocumentSchema,
  nodeCreateSchema,
  nodePatchSchema
} from "./schema.js";
import { getBundledWebRoot } from "./paths.js";
import { LevelUpStore } from "./store.js";

type ServerOptions = {
  rootDir?: string;
};

export function createLevelUpApp(options: ServerOptions = {}) {
  const app = express();
  const store = new LevelUpStore(options.rootDir);

  app.use(cors());
  app.use(express.json({ limit: "2mb" }));

  app.get("/health", async (_request: Request, response: Response) => {
    await store.initialize();
    response.json({ ok: true });
  });

  app.get("/api/docs", async (_request: Request, response: Response) => {
    const docs = await store.listDocuments();
    response.json({ docs });
  });

  app.get("/api/docs/:id", async (request: Request, response: Response) => {
    const doc = await store.readDocument(getRouteParam(request.params.id));
    response.json(doc);
  });

  app.put("/api/docs/:id", async (request: Request, response: Response) => {
    const documentId = getRouteParam(request.params.id);
    const doc = levelupDocumentSchema.parse({
      ...request.body,
      id: documentId
    });
    const saved = await store.writeDocument(documentId, doc);
    response.json(saved);
  });

  app.post("/api/docs/:id/nodes", async (request: Request, response: Response) => {
    const node = nodeCreateSchema.parse(request.body);
    const saved = await store.createNode(getRouteParam(request.params.id), node);
    response.status(201).json(saved);
  });

  app.patch(
    "/api/docs/:id/nodes/:nodeId",
    async (request: Request, response: Response) => {
      const patch = nodePatchSchema.parse(request.body);
      const saved = await store.updateNode(
        getRouteParam(request.params.id),
        getRouteParam(request.params.nodeId),
        patch
      );
      response.json(saved);
    }
  );

  app.post("/api/docs/:id/edges", async (request: Request, response: Response) => {
    const edge = edgeCreateSchema.parse(request.body);
    const saved = await store.createEdge(getRouteParam(request.params.id), edge);
    response.status(201).json(saved);
  });

  const bundledWeb = getBundledWebRoot();
  if (bundledWeb) {
    app.use(express.static(bundledWeb, { index: false }));
    app.use((request: Request, response: Response, next: () => void) => {
      if (request.method !== "GET" && request.method !== "HEAD") {
        next();
        return;
      }
      if (request.path.startsWith("/api")) {
        next();
        return;
      }
      response.sendFile(path.join(bundledWeb, "index.html"), (error) => {
        if (error) {
          next();
        }
      });
    });
  }

  app.use(
    (error: unknown, _request: Request, response: Response, _next: unknown) => {
      const message = error instanceof Error ? error.message : "Unknown error";
      response.status(400).json({ error: message });
    }
  );

  return { app, store };
}

export async function startLevelUpServer(
  port = 4310,
  options: ServerOptions = {}
) {
  const { app, store } = createLevelUpApp(options);
  await store.initialize();

  return new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const server = app.listen(port, () => {
      resolve(server);
    });
  });
}

function getRouteParam(value: string | string[]) {
  return Array.isArray(value) ? value[0] : value;
}
