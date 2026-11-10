// @vitest-environment jsdom
import { newInterviewId } from "@xhire/common";
import type { InterviewSolution } from "@xhire/db/schemas";
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Solutions } from "@/components/applicants/application/solutions";
import messages from "../../../../messages/en.json";

/** Base UI draws a tooltip only in a browser's portal: here, its trigger alone. */
vi.mock("@base-ui/react/tooltip", () => {
	const Part = ({ children }: { children: unknown }) => children;
	const Trigger = ({ render }: { render: unknown }) => render;
	return { Tooltip: { Root: Part, Trigger, Portal: () => null, Positioner: Part, Popup: Part } };
});

/** The simplest solution, judged in full. */
const NAIVE: InterviewSolution = {
	interviewId: newInterviewId(),
	approach: "naive",
	language: "python",
	code: "def naive(): pass",
	time: "O(n log n)",
	space: "O(n)",
	status: "working",
	notes: "Missed the empty input.",
	savedAt: 1,
};

/** A better solution, with nothing judged. */
const OPTIMIZED: InterviewSolution = {
	...NAIVE,
	approach: "optimized",
	code: "def better(): pass",
	time: null,
	space: null,
	status: null,
	notes: null,
};

let host: HTMLElement;
let root: Root;

/** The solutions drawn. */
async function draw(solutions: readonly InterviewSolution[]) {
	await act(async () =>
		root.render(
			<NextIntlClientProvider locale="en" messages={messages}>
				<Solutions heading={<h3>LRU Cache</h3>} solutions={solutions} />
			</NextIntlClientProvider>,
		),
	);
}

/** The tab reading `name`. */
function tab(name: string): HTMLButtonElement {
	const found = [...host.querySelectorAll("button")].find((item) => item.textContent === name);
	if (found === undefined) throw new Error(`No tab "${name}"`);
	return found;
}

beforeEach(() => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	host = document.createElement("div");
	root = createRoot(host);
});

afterEach(async () => {
	await act(async () => root.unmount());
	vi.unstubAllGlobals();
});

describe("Solutions", () => {
	it("says when none was saved", async () => {
		await draw([]);
		expect(host.textContent).toBe("LRU CacheNo solutions saved");
	});

	it("opens on the simplest, with what the interviewer judged", async () => {
		await draw([NAIVE, OPTIMIZED]);
		expect(tab("Simplest").getAttribute("aria-current")).toBe("true");
		expect(host.textContent).toContain("def naive(): pass");
		expect(host.textContent).toContain("Time O(n log n)");
		expect(host.textContent).toContain("Space O(n)");
		expect(host.querySelector('[aria-label="Works"]')).not.toBeNull();
		expect(host.querySelector('[aria-label="Works"]')?.previousElementSibling).toBeNull();
		expect(host.querySelector("header h3")?.textContent).toBe("LRU Cache");
		expect(host.textContent).toContain("Missed the empty input.");
	});

	it("moves to the better one, leaving out what was not judged", async () => {
		await draw([NAIVE, OPTIMIZED]);
		await act(async () => tab("Better").click());
		expect(tab("Better").getAttribute("aria-current")).toBe("true");
		expect(host.textContent).toContain("def better(): pass");
		expect(host.textContent).not.toContain("Time");
		expect(host.querySelector('[aria-label="Works"]')).toBeNull();
		expect(host.textContent).not.toContain("Missed the empty input.");
	});

	it("shows the only one saved, even when it is not the simplest", async () => {
		await draw([OPTIMIZED]);
		expect(tab("Better").getAttribute("aria-current")).toBe("true");
		expect(host.textContent).toContain("def better(): pass");
	});

	it("marks one that does not work yet", async () => {
		await draw([{ ...NAIVE, status: "incomplete" }]);
		expect(host.querySelector('[aria-label="Incomplete"]')).not.toBeNull();
	});
});
