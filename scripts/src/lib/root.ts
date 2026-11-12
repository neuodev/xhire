/** The repository's root, which every file the scripts read or write is found from. */
import path from "node:path";

/**
 * The repository's root, three folders up from this file, built or not:
 *   scripts/dist/lib/root.js → the root;  scripts/src/lib/root.ts → the root
 */
export const ROOT = path.resolve(import.meta.dirname, "../../..");
