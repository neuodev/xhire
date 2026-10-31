/**
 * Keeps agents/.env out of the unit tests: config.ts loads it when it is there, which would hand
 * the tests real API keys and settings. Node's existsSync says it is not there; every other path
 * is looked up as usual. A test that wants the file there says so with
 * `vi.mocked(existsSync).mockReturnValueOnce(true)`.
 */
import type { PathLike } from "node:fs";
import { vi } from "vitest";

/** Whether `path` is agents/.env: /…/xhire/agents/.env as a path or a file: URL. */
function isEnvFile(path: PathLike): boolean {
	return String(path).endsWith("/agents/.env");
}

vi.mock("node:fs", async (importOriginal) => {
	const fs = await importOriginal<typeof import("node:fs")>();
	return { ...fs, existsSync: vi.fn((path: PathLike) => !isEnvFile(path) && fs.existsSync(path)) };
});
