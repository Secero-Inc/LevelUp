import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Directory containing compiled `dist/*.js` (i.e. `packages/levelup` when published).
 */
export function getPackageRoot(): string {
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
}

/**
 * Prebuilt web UI shipped with the npm package (`static/index.html`), if present.
 */
export function getBundledWebRoot(): string | null {
  const staticRoot = path.join(getPackageRoot(), "static");
  if (existsSync(path.join(staticRoot, "index.html"))) {
    return staticRoot;
  }
  return null;
}
