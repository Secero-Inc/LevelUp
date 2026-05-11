import { describe, expect, it } from "vitest";
import {
  createDefaultDocument,
  levelupDocumentSchema,
  parseDocument
} from "./schema.js";

describe("levelup schema", () => {
  it("creates a valid starter document", () => {
    const doc = createDefaultDocument("main");
    const parsed = parseDocument(doc);

    expect(parsed.id).toBe("main");
    expect(parsed.nodes).toHaveLength(1);
    expect(parsed.nodes[0]?.type).toBe("activity");
  });

  it("rejects an invalid schema version", () => {
    const doc = createDefaultDocument("main");
    const result = levelupDocumentSchema.safeParse({
      ...doc,
      schemaVersion: 2
    });

    expect(result.success).toBe(false);
  });
});
