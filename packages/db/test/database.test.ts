import { expect, it, vi } from "vitest";

// The setup file plugs in the test database for every other test, so this one loads its own
// copy of the module, where nothing is plugged in yet.
it("refuses to run a query before a database is plugged in", async () => {
	vi.resetModules();
	const { db } = await import("@/database");

	expect(() => db()).toThrow("No database: call setDb() first");
});
