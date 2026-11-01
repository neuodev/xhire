import { prompt } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { liveBackendRules, liveVoiceRules } from "@/tasks/live";

describe("liveVoiceRules", () => {
	const rules = prompt(liveVoiceRules);

	it("tell Live's voice to delegate each tool, ending the call above all", () => {
		const voice = rules.render({ live: true });

		expect(voice).toContain("# Keeping the record");
		for (const line of ["start-question", "finish-question", "end-interview candidate-asked"])
			expect(voice).toContain(line);
	});

	it("add nothing for any other model, which sees the tools itself", () => {
		expect(rules.render({ live: false })).toBe("");
	});
});

describe("liveBackendRules", () => {
	it("tell Live's backend to act on what it is asked, and to get the end through", () => {
		const backend = prompt(liveBackendRules).render();

		expect(backend).toContain("# Your job");
		expect(backend).toContain("never\nspeak to the candidate");
		expect(backend).toContain("end-interview must go through");
	});
});
