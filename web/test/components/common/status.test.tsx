import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ProgressIcon, StatusIcon } from "@/components/common/status";

describe("ProgressIcon", () => {
	it.each([
		["quarter", "M7 7 V3.5 A3.5 3.5 0 0 1 10.5 7 Z"],
		["half", "M7 3.5 A3.5 3.5 0 0 1 7 10.5 Z"],
		["most", "M7 7 V3.5 A3.5 3.5 0 1 1 3.5 7 Z"],
		["whole", "M7 3.5 A3.5 3.5 0 0 1 7 10.5 A3.5 3.5 0 0 1 7 3.5 Z"],
	] as const)("fills %s of its ring, as decoration", (part, d) => {
		const html = renderToStaticMarkup(<ProgressIcon part={part} />);

		expect(html).toContain(`d="${d}"`);
		expect(html).toContain('aria-hidden="true"');
	});
});

describe("StatusIcon", () => {
	it("draws each status in its own colour and shape", () => {
		const backlog = renderToStaticMarkup(<StatusIcon status="backlog" />);
		expect(backlog).toContain("text-status-backlog");
		expect(backlog).toContain('stroke-dasharray="1.4 1.74"');

		const todo = renderToStaticMarkup(<StatusIcon status="todo" />);
		expect(todo).toContain("text-status-todo");
		expect(todo).not.toContain("stroke-dasharray");

		const progress = renderToStaticMarkup(<StatusIcon status="in-progress" />);
		expect(progress).toContain("text-status-in-progress");
		expect(progress).toContain('d="M7 3.5 A3.5 3.5 0 0 1 7 10.5 Z"');

		const review = renderToStaticMarkup(<StatusIcon status="in-review" />);
		expect(review).toContain("text-status-in-progress");
		expect(review).toContain('d="M7 7 V3.5 A3.5 3.5 0 1 1 3.5 7 Z"');

		const done = renderToStaticMarkup(<StatusIcon status="done" />);
		expect(done).toContain("text-status-done");
		expect(done).toContain("<mask");
		expect(done).toContain('d="M4.2 7.2 L6.2 9.1 L9.8 5.2"');

		const stopped = renderToStaticMarkup(<StatusIcon status="stopped" />);
		expect(stopped).toContain("text-status-stopped");
		expect(stopped).toContain("<mask");
		expect(stopped).toContain('d="M5 5 L9 9 M9 5 L5 9"');
	});

	it("is named for screen readers with a label, decoration without", () => {
		const named = renderToStaticMarkup(<StatusIcon status="done" label="Published" />);
		expect(named).toContain('role="img" aria-label="Published" aria-hidden="false"');

		const decorative = renderToStaticMarkup(<StatusIcon status="done" />);
		expect(decorative).toContain('aria-hidden="true"');
		expect(decorative).not.toContain("role=");
	});

	it("cuts each done icon's check with its own mask, so icons on one page don't share one", () => {
		const html = renderToStaticMarkup(
			<>
				<StatusIcon status="done" />
				<StatusIcon status="done" />
			</>,
		);
		const ids = [...html.matchAll(/<mask id="([^"]+)"/g)].map(([, id]) => id);

		expect(ids).toHaveLength(2);
		expect(new Set(ids).size).toBe(2);
		for (const id of ids) expect(html).toContain(`mask="url(#${id})"`);
	});

	it("is 14px, or 16px on a timeline", () => {
		expect(renderToStaticMarkup(<StatusIcon status="todo" />)).toContain("size-3.5");
		expect(renderToStaticMarkup(<StatusIcon status="todo" size="md" />)).toContain("size-4");
	});
});
