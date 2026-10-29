import { describe, expect, it } from "vitest";

import { agentPanelState, clampWidth, isAgentOpen, paneWidths, toWidth } from "@/panes/config";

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

describe("clampWidth", () => {
	it("holds a width within the pane's bounds, in whole pixels", () => {
		expect(clampWidth("sidebar", 150)).toBe(176);
		expect(clampWidth("sidebar", 260.4)).toBe(260);
		expect(clampWidth("sidebar", 400)).toBe(320);
		expect(clampWidth("agent", 200)).toBe(360);
		expect(clampWidth("agent", 2000)).toBe(720);
	});
});

describe("toWidth", () => {
	it("reads the cookie's width, within the pane's bounds", () => {
		expect(toWidth("sidebar", "260")).toBe(260);
		expect(toWidth("sidebar", "9000")).toBe(320);
	});

	it("falls back to the pane's initial width without a number", () => {
		expect(toWidth("sidebar", undefined)).toBe(192);
		expect(toWidth("sidebar", "wide")).toBe(192);
		expect(toWidth("agent", undefined)).toBe(448);
	});
});

describe("paneWidths", () => {
	it("draws each pane at its cookie's width, or its initial one", () => {
		const cookies: Record<string, string> = { "sidebar-width": "280" };

		expect(paneWidths((name) => cookies[name])).toEqual({
			"--sidebar-width": "280px",
			"--agent-width": "448px",
		});
	});
});
