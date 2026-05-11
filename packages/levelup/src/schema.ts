import { z } from "zod";

export const LEVELUP_SCHEMA_VERSION = 1;

const positionSchema = z.object({
  x: z.number(),
  y: z.number()
});

const sizeSchema = z.object({
  width: z.number().positive(),
  height: z.number().positive()
});

const baseNodeSchema = z.object({
  id: z.string().min(1),
  position: positionSchema,
  size: sizeSchema.optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime()
});

export const activityNodeSchema = baseNodeSchema.extend({
  type: z.literal("activity"),
  label: z.string().min(1),
  details: z.string().default("")
});

export const codeLanguageSchema = z.enum([
  "plaintext",
  "json",
  "markdown",
  "javascript",
  "typescript",
  "csharp",
  "cpp"
]);

export const codeNodeSchema = baseNodeSchema.extend({
  type: z.literal("code"),
  title: z.string().min(1),
  language: codeLanguageSchema,
  code: z.string()
});

export const levelupNodeSchema = z.discriminatedUnion("type", [
  activityNodeSchema,
  codeNodeSchema
]);

export const levelupEdgeSchema = z.object({
  id: z.string().min(1),
  source: z.string().min(1),
  target: z.string().min(1),
  label: z.string().default(""),
  createdAt: z.string().datetime()
});

export const levelupDocumentSchema = z.object({
  schemaVersion: z.literal(LEVELUP_SCHEMA_VERSION),
  id: z.string().min(1),
  title: z.string().min(1),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  viewport: z.object({
    x: z.number(),
    y: z.number(),
    zoom: z.number().positive()
  }),
  metadata: z.object({
    source: z.enum(["user", "agent", "system"]).default("system"),
    description: z.string().default("")
  }),
  nodes: z.array(levelupNodeSchema),
  edges: z.array(levelupEdgeSchema)
});

export const nodeCreateSchema = z.union([
  activityNodeSchema.omit({ createdAt: true, updatedAt: true }),
  codeNodeSchema.omit({ createdAt: true, updatedAt: true })
]);

export const nodePatchSchema = z.object({
  position: positionSchema.optional(),
  size: sizeSchema.optional(),
  label: z.string().min(1).optional(),
  details: z.string().optional(),
  title: z.string().min(1).optional(),
  language: codeLanguageSchema.optional(),
  code: z.string().optional()
});

export const edgeCreateSchema = levelupEdgeSchema.omit({ createdAt: true });

export const documentUpdateSchema = levelupDocumentSchema.extend({
  updatedAt: z.string().datetime().optional()
});

export type ActivityNode = z.infer<typeof activityNodeSchema>;
export type CodeNode = z.infer<typeof codeNodeSchema>;
export type CodeLanguage = z.infer<typeof codeLanguageSchema>;
export type LevelUpNode = z.infer<typeof levelupNodeSchema>;
export type LevelUpEdge = z.infer<typeof levelupEdgeSchema>;
export type LevelUpDocument = z.infer<typeof levelupDocumentSchema>;
export type LevelUpNodeInput = z.infer<typeof nodeCreateSchema>;
export type LevelUpNodePatch = z.infer<typeof nodePatchSchema>;
export type LevelUpEdgeInput = z.infer<typeof edgeCreateSchema>;

export function nowIso() {
  return new Date().toISOString();
}

export function createDefaultDocument(id = "main"): LevelUpDocument {
  const now = nowIso();

  return {
    schemaVersion: LEVELUP_SCHEMA_VERSION,
    id,
    title: "Main System Map",
    createdAt: now,
    updatedAt: now,
    viewport: {
      x: 0,
      y: 0,
      zoom: 1
    },
    metadata: {
      source: "system",
      description: "Primary LevelUp canvas"
    },
    nodes: [
      {
        id: "activity-root",
        type: "activity",
        label: "Start here",
        details: "Describe the first user or system action.",
        position: { x: 200, y: 120 },
        size: { width: 220, height: 96 },
        createdAt: now,
        updatedAt: now
      }
    ],
    edges: []
  };
}

export function parseDocument(input: unknown) {
  return levelupDocumentSchema.parse(input);
}
