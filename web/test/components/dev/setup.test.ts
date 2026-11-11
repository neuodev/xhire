import { DEFAULT_SETUP, VoiceSetupSchema } from "@xhire/common";
import { describe, expect, it } from "vitest";

import {
	buildStartingSetup,
	describeSetup,
	readSetupKind,
	SETUP_KINDS,
} from "@/components/dev/setup";

describe("buildStartingSetup", () => {
	it("starts each kind on a setup a call takes, of that kind", () => {
		for (const kind of SETUP_KINDS) {
			const setup = buildStartingSetup(kind);
			expect(VoiceSetupSchema.parse(setup)).toEqual(setup);
			expect(readSetupKind(setup)).toBe(kind);
		}
	});

	it("starts the pipeline on its usual models, and Gemini on puck, thinking least", () => {
		expect(buildStartingSetup("pipeline")).toEqual(DEFAULT_SETUP);
		expect(buildStartingSetup("realtime")).toEqual({ kind: "realtime", voice: "cedar" });
		expect(buildStartingSetup("live")).toEqual({ kind: "live", voice: "cinder" });
		expect(buildStartingSetup("gemini")).toEqual({
			kind: "gemini",
			model: "gemini-3.8-live",
			voice: "puck",
		});
		expect(buildStartingSetup("gemini-thinking")).toEqual({
			kind: "gemini",
			model: "gemini-3.8-live-extended-thinking",
			voice: "puck",
			thinking: "low",
		});
	});
});

describe("readSetupKind", () => {
	it("tells Gemini's two models apart by whether it thinks", () => {
		expect(readSetupKind({ kind: "gemini", model: "gemini-3.8-live", voice: "kore" })).toBe(
			"gemini",
		);
		expect(
			readSetupKind({
				kind: "gemini",
				model: "gemini-3.8-live-extended-thinking",
				voice: "kore",
				thinking: "high",
			}),
		).toBe("gemini-thinking");
		expect(readSetupKind(DEFAULT_SETUP)).toBe("pipeline");
	});
});

describe("describeSetup", () => {
	it("names a setup by its models' ids and its voice", () => {
		expect(describeSetup(DEFAULT_SETUP)).toBe(
			"google/gemini-3.5-transcribe-live · claude-haiku-5-5 · google/gemini-3.8-flash-tts",
		);
		expect(describeSetup({ kind: "realtime", voice: "marin" })).toBe("gpt-realtime-2.1 · marin");
		expect(describeSetup({ kind: "live", voice: "stone" })).toBe("gpt-live-1 · stone");
		expect(describeSetup({ kind: "gemini", model: "gemini-3.8-live", voice: "kore" })).toBe(
			"gemini-3.8-live · kore",
		);
		expect(
			describeSetup({
				kind: "gemini",
				model: "gemini-3.8-live-extended-thinking",
				voice: "kore",
				thinking: "high",
			}),
		).toBe("gemini-3.8-live-extended-thinking · kore · high");
	});
});
