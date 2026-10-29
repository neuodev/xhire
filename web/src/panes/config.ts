/**
 * How the user left the shell's panes, kept in cookies as the theme is, so the server draws the
 * next page as they left it, with no jump before hydration: the width of the panes they resize by
 * dragging their edge (components/common/resize.tsx), the sidebar and the agent's panel, which
 * the root layout sets as CSS variables on <html>; and whether the agent's panel is open, which
 * the recruiter's layout hands its dock (AgentDock).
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
export type Pane = "sidebar" | "agent";

/** What a pane's width is kept and drawn by, and the widths it may take, in pixels. */
type PaneWidth = {
	/** The cookie keeping the width, kebab-case as every cookie of ours. */
	cookie: string;
	/** The CSS variable the pane takes its width from, set on <html>. */
	variable: `--${string}`;
	/** The narrowest it goes. */
	min: number;
	/** The widest it goes. */
	max: number;
	/** Its width until the user drags it, and once they double-click its edge. */
	initial: number;
};

/**
 * Each pane's width and bounds. The sidebar is 192px, Linear's own (DESIGN.md §6), from 176 (its
 * company switcher and links still read) to 320 (room for a long company name); the agent's
 * panel 448px (28rem), from 360 (a message still reads on a line) to 720 (half a 1440px screen,
 * so the page keeps the rest).
 */
export const PANES: Record<Pane, PaneWidth> = {
	sidebar: {
		cookie: "sidebar-width",
		variable: "--sidebar-width",
		min: 176,
		max: 320,
		initial: 192,
	},
	agent: { cookie: "agent-width", variable: "--agent-width", min: 360, max: 720, initial: 448 },
};

/**
 * `width` held within the pane's bounds, in whole pixels.
 *   sidebar: 150 → 176;  260.4 → 260;  400 → 320
 */
export function clampWidth(pane: Pane, width: number): number {
	const { min, max } = PANES[pane];
	return Math.round(Math.min(Math.max(width, min), max));
}

/**
 * Every pane's width as the CSS variable it is drawn by, from the cookies `read` gives, for
 * <html>'s style.
 *   no cookies → { "--sidebar-width": "192px", "--agent-width": "448px" }
 */
export function paneWidths(read: (cookie: string) => string | undefined): Record<string, string> {
	const panes: Pane[] = ["sidebar", "agent"];
	return Object.fromEntries(
		panes.map((pane) => [PANES[pane].variable, `${toWidth(pane, read(PANES[pane].cookie))}px`]),
	);
}

/**
 * The width a pane's cookie holds, within its bounds; its initial width when it holds none or
 * something that is no number.
 *   sidebar: "260" → 260;  "9000" → 320;  undefined, "wide" → 192
 */
export function toWidth(pane: Pane, value: string | undefined): number {
	const width = Number(value);
	if (value === undefined || !Number.isFinite(width)) return PANES[pane].initial;
	return clampWidth(pane, width);
}
