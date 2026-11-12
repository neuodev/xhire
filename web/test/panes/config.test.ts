import { describe, expect, it } from "vitest";

import { agentPanelState, clampSize, isAgentOpen, paneSizes, toSize } from "@/panes/config";

describe("isAgentOpen", () => {
	it("is open only when its cookie says so, closed on a first visit", () => {
		expect(isAgentOpen("open")).toBe(true);
		expect(isAgentOpen("closed")).toBe(false);
		expect(isAgentOpen(undefined)).toBe(false);
		expect(isAgentOpen("yes")).toBe(false);
	});

	it("reads back what agentPanelState keeps", () => {
		expect(isAgentOpen(agentPanelState(true))).toBe(true);
		expect(isAgentOpen(agentPanelState(false))).toBe(false);
	});
});

describe("clampSize", () => {
	it("holds a size within the pane's bounds, in whole pixels", () => {
		expect(clampSize("sidebar", 150)).toBe(176);
		expect(clampSize("sidebar", 260.4)).toBe(260);
		expect(clampSize("sidebar", 400)).toBe(320);
		expect(clampSize("agent", 200)).toBe(360);
		expect(clampSize("agent", 2000)).toBe(720);
		expect(clampSize("call", 100)).toBe(160);
		expect(clampSize("call", 900)).toBe(480);
	});
});

describe("toSize", () => {
	it("reads the cookie's size, within the pane's bounds", () => {
		expect(toSize("sidebar", "260")).toBe(260);
		expect(toSize("sidebar", "9000")).toBe(320);
	});

	it("falls back to the pane's initial size without a number", () => {
		expect(toSize("sidebar", undefined)).toBe(192);
		expect(toSize("sidebar", "wide")).toBe(192);
		expect(toSize("agent", undefined)).toBe(448);
		expect(toSize("call", undefined)).toBe(224);
		expect(toSize("files", undefined)).toBe(320);
	});
});

describe("paneSizes", () => {
	it("draws each pane at its cookie's size, or its initial one", () => {
		const cookies: Record<string, string> = { "sidebar-width": "280", "call-height": "300" };

		expect(paneSizes((name) => cookies[name])).toEqual({
			"--sidebar-width": "280px",
			"--agent-width": "448px",
			"--question-width": "480px",
			"--files-width": "320px",
			"--call-height": "300px",
			"--calls-width": "360px",
		});
	});
});
