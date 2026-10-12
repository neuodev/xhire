import { describe, expect, it } from "vitest";

import { Jobs, local, models, remote, setDb } from "@/node";

describe("@xhire/db/node", () => {
	it("exports every model, and the databases to plug in", () => {
		expect(models.jobs).toBeInstanceOf(Jobs);
		expect(local).toBeTypeOf("function");
		expect(remote).toBeTypeOf("function");
		expect(setDb).toBeTypeOf("function");
	});
});
