import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  createDefaultDocument,
  documentUpdateSchema,
  edgeCreateSchema,
  levelupDocumentSchema,
  nodeCreateSchema,
  nodePatchSchema,
  nowIso,
  type LevelUpDocument,
  type LevelUpEdgeInput,
  type LevelUpNodeInput,
  type LevelUpNodePatch
} from "./schema.js";
import { createAgentsTemplate } from "./templates.js";

type DocumentSummary = Pick<LevelUpDocument, "id" | "title" | "updatedAt" | "createdAt">;

export class LevelUpStore {
  readonly rootDir: string;
  readonly levelUpDir: string;
  readonly docsDir: string;

  constructor(rootDir = process.cwd()) {
    this.rootDir = rootDir;
    this.levelUpDir = path.join(rootDir, ".levelup");
    this.docsDir = path.join(this.levelUpDir, "docs");
  }

  async initialize() {
    await mkdir(this.docsDir, { recursive: true });
    await writeIfMissing(
      path.join(this.levelUpDir, "AGENTS.md"),
      createAgentsTemplate()
    );

    const mainDocPath = this.getDocumentPath("main");
    await writeIfMissing(
      mainDocPath,
      `${JSON.stringify(createDefaultDocument("main"), null, 2)}\n`
    );
    const contents = await readFile(mainDocPath, "utf8");
    return levelupDocumentSchema.parse(JSON.parse(contents));
  }

  getDocumentPath(id: string) {
    return path.join(this.docsDir, `${id}.levelup.json`);
  }

  async listDocuments(): Promise<DocumentSummary[]> {
    await this.initialize();
    const entries = await readdir(this.docsDir, { withFileTypes: true });
    const docs = await Promise.all(
      entries
        .filter((entry) => entry.isFile() && entry.name.endsWith(".levelup.json"))
        .map(async (entry) => {
          const fullPath = path.join(this.docsDir, entry.name);
          const contents = await readFile(fullPath, "utf8");
          const document = levelupDocumentSchema.parse(JSON.parse(contents));

          return {
            id: document.id,
            title: document.title,
            createdAt: document.createdAt,
            updatedAt: document.updatedAt
          };
        })
    );

    return docs.sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  }

  async readDocument(id: string) {
    await this.initialize();
    const filePath = this.getDocumentPath(id);
    const contents = await readFile(filePath, "utf8");

    return levelupDocumentSchema.parse(JSON.parse(contents));
  }

  async writeDocument(id: string, input: unknown) {
    await this.initialize();
    const validated = documentUpdateSchema.parse(input);
    const now = nowIso();
    const nextDocument: LevelUpDocument = {
      ...validated,
      id,
      updatedAt: validated.updatedAt ?? now
    };

    return this.persistDocument(nextDocument);
  }

  async createNode(id: string, input: LevelUpNodeInput) {
    const parsed = nodeCreateSchema.parse(input);
    const document = await this.readDocument(id);
    const timestamp = nowIso();
    const nextNode =
      parsed.type === "activity"
        ? {
            ...parsed,
            createdAt: timestamp,
            updatedAt: timestamp
          }
        : {
            ...parsed,
            createdAt: timestamp,
            updatedAt: timestamp
          };

    document.nodes.push(nextNode);
    document.updatedAt = timestamp;

    return this.persistDocument(document);
  }

  async updateNode(id: string, nodeId: string, patch: LevelUpNodePatch) {
    const parsedPatch = nodePatchSchema.parse(patch);
    const document = await this.readDocument(id);
    const node = document.nodes.find((candidate) => candidate.id === nodeId);

    if (!node) {
      throw new Error(`Node "${nodeId}" was not found in document "${id}".`);
    }

    Object.assign(node, parsedPatch, { updatedAt: nowIso() });
    document.updatedAt = nowIso();

    return this.persistDocument(document);
  }

  async createEdge(id: string, input: LevelUpEdgeInput) {
    const parsed = edgeCreateSchema.parse(input);
    const document = await this.readDocument(id);
    const edge = {
      ...parsed,
      createdAt: nowIso()
    };

    document.edges = dedupeEdges([...document.edges, edge]);
    document.updatedAt = nowIso();

    return this.persistDocument(document);
  }

  private async persistDocument(document: LevelUpDocument) {
    const validated = levelupDocumentSchema.parse(document);
    const filePath = this.getDocumentPath(validated.id);
    await writeFile(filePath, `${JSON.stringify(validated, null, 2)}\n`, "utf8");

    return validated;
  }
}

async function writeIfMissing(filePath: string, contents: string) {
  try {
    await readFile(filePath, "utf8");
  } catch {
    await writeFile(filePath, contents, "utf8");
  }
}

function dedupeEdges(edges: LevelUpDocument["edges"]) {
  const seen = new Map<string, (typeof edges)[number]>();

  for (const edge of edges) {
    seen.set(edge.id, edge);
  }

  return [...seen.values()];
}
