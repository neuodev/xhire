/**
 * How the user left the app's panes, kept in cookies as the theme is, so the server draws the
 * next page as they left it, with no jump before hydration: the size of the panes they resize by
 * dragging their edge (components/common/resize.tsx), the sidebar, the agent's panel and the
 * technical interview's question and call, which the root layout sets as CSS variables on <html>;
 * and whether the agent's panel is open, which the recruiter's layout hands its dock (AgentDock).
 */

/** The cookie keeping whether the agent's panel is open: "open" or "closed". */
export const AGENT_OPEN_COOKIE = "agent-open";

/** The agent panel's states, as its cookie holds them. */
export type AgentPanelState = "open" | "closed";

/** The state the cookie keeps for a panel open or not: true → "open";  false → "closed". */
export function agentPanelState(open: boolean): AgentPanelState {
	if (open) return "open";
	return "closed";
}

/**
 * Whether the agent's panel cookie says it is open; closed for none or anything else, as a first
 * visit starts.
 *   "open" → true;  "closed", undefined, "yes" → false
 */
export function isAgentOpen(value: string | undefined): boolean {
	return value === "open";
}

/** A pane that resizes. */
export type Pane = "sidebar" | "agent" | "question" | "files" | "call" | "calls";

/** What a pane's size is kept and drawn by, and the sizes it may take, in pixels. */
type PaneSize = {
	/** What resizes: its width (x) or its height (y). */
	axis: "x" | "y";
	/** The cookie keeping the size, kebab-case as every cookie of ours. */
	cookie: string;
	/** The CSS variable the pane takes its size from, set on <html>. */
	variable: `--${string}`;
	/** The smallest it goes. */
	min: number;
	/** The largest it goes. */
	max: number;
	/** Its size until the user drags it, and once they double-click its edge. */
	initial: number;
};

/**
 * Each pane's size and bounds. The sidebar is 192px wide, Linear's own (DESIGN.md §6), from 176
 * (its company switcher and links still read) to 320 (room for a long company name); the agent's
 * panel 448px (28rem), from 360 (a message still reads on a line) to 720 (half a 1440px screen,
 * so the page keeps the rest); the question 480px beside the candidate's code, from 320 (its
 * examples still read on a line) to 720 (half a 1440px screen, so the code keeps the rest); the
 * repository's files as the question's bounds, starting at the smallest, as a tree of names needs
 * little room and the file beside it the most; the call 224px tall under the code, from 160 (its
 * camera still 160 − 32 header − 24 padding = 104px tall) to 480 (half a 960px screen, so the
 * code keeps the rest); the test calls' list 360px beside the selected call, as Linear's inbox,
 * from 280 (a row's model and date still read) to 560 (the call's video keeps the rest).
 */
export const PANES: Record<Pane, PaneSize> = {
	sidebar: {
		axis: "x",
		cookie: "sidebar-width",
		variable: "--sidebar-width",
		min: 176,
		max: 320,
		initial: 192,
	},
	agent: {
		axis: "x",
		cookie: "agent-width",
		variable: "--agent-width",
		min: 360,
		max: 720,
		initial: 448,
	},
	question: {
		axis: "x",
		cookie: "question-width",
		variable: "--question-width",
		min: 320,
		max: 720,
		initial: 480,
	},
	files: {
		axis: "x",
		cookie: "files-width",
		variable: "--files-width",
		min: 320,
		max: 720,
		initial: 320,
	},
	call: {
		axis: "y",
		cookie: "call-height",
		variable: "--call-height",
		min: 160,
		max: 480,
		initial: 224,
	},
	calls: {
		axis: "x",
		cookie: "calls-width",
		variable: "--calls-width",
		min: 280,
		max: 560,
		initial: 360,
	},
};

/**
 * `size` held within the pane's bounds, in whole pixels.
 *   sidebar: 150 → 176;  260.4 → 260;  400 → 320
 */
export function clampSize(pane: Pane, size: number): number {
	const { min, max } = PANES[pane];
	return Math.round(Math.min(Math.max(size, min), max));
}

/**
 * Every pane's size as the CSS variable it is drawn by, from the cookies `read` gives, for
 * <html>'s style.
 *   no cookies → { "--sidebar-width": "192px", "--agent-width": "448px",
 *                  "--question-width": "480px", "--files-width": "320px", "--call-height": "224px",
 *                  "--calls-width": "360px" }
 */
export function paneSizes(read: (cookie: string) => string | undefined): Record<string, string> {
	const panes: Pane[] = ["sidebar", "agent", "question", "files", "call", "calls"];
	return Object.fromEntries(
		panes.map((pane) => [PANES[pane].variable, `${toSize(pane, read(PANES[pane].cookie))}px`]),
	);
}

/**
 * The size a pane's cookie holds, within its bounds; its initial size when it holds none or
 * something that is no number.
 *   sidebar: "260" → 260;  "9000" → 320;  undefined, "wide" → 192
 */
export function toSize(pane: Pane, value: string | undefined): number {
	const size = Number(value);
	if (value === undefined || !Number.isFinite(size)) return PANES[pane].initial;
	return clampSize(pane, size);
}
