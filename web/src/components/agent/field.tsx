import { AgentCursor } from "@/components/agent/cursor";

/**
 * The field over the agent's greeting, as Linear's agent opens. It is a grid of the agent's
 * cursor (agent/cursor.tsx) in the faint grey. One cursor in the middle of its bottom row is
 * drawn larger and in ink: the agent itself.
 *
 * The grid fades as it spreads from that cursor, to nothing at its sides and top. Each small
 * cursor breathes from 28% to full and back (`animate-breathe`, DESIGN.md §13, Motion), a beat
 * later the further it is from the agent, so a wave runs out from it. With reduced motion the
 * field stays still.
 *
 *   ·  ·  ·  ·  ·  ·  ·
 *   ·  ↖  ↖  ↖  ↖  ↖  ·
 *   ↖  ↖  ↖  ↖  ↖  ↖  ↖
 *   ↖  ↖  ↖  ⬉  ↖  ↖  ↖
 */

/** How far apart the cursors' cells are, in px. */
const PITCH = 24;

/** How many cells the field has across. */
const COLUMNS = 15;

/** How many rows it has, the agent's last. */
const ROWS = 8;

/** How large each small cursor is, in px, centred in its cell. */
const GLYPH = 12;

/** How large the agent's cursor is, in px. */
const AGENT_GLYPH = 16;

/** The agent's cell: the middle of the bottom row. 15 columns → column 7; 8 rows → row 7. */
const AGENT = { column: Math.floor(COLUMNS / 2), row: ROWS - 1 };

/**
 * How far the field reaches from the agent before it has faded away, in cells: to the sides
 * and up. A cell's opacity falls with its distance, measured against these.
 *   3 across, 2 up → 1 − √((3 / 8)² + (2 / 8)²) ≈ 1 − 0.45 = 0.55
 *   7 across, 7 up → 1 − √(0.77 + 0.77) < 0, so 0: the top corners are empty
 */
const REACH_ACROSS = 8;
const REACH_UP = 8;

/** How much later each cell breathes than one a cell nearer the agent, in seconds. */
const WAVE_STEP = 0.18;

/**
 * How long one breath takes, in seconds, as `animate-breathe` runs it (globals.css). Each delay
 * has a breath taken off it, so every cursor starts mid-breath, already in the wave, instead of
 * standing still until its turn. The farthest cell is 8 away, 8 × 0.18 = 1.44s, under a breath.
 *   distance 3.61 → 3.61 × 0.18 − 2.8 ≈ −2.15s
 */
const BREATH = 2.8;

/**
 * The field's size, in px: its cells, edge to edge. It scales down with the panel, never up.
 *   15 × 24 = 360 wide, 8 × 24 = 192 high
 */
const WIDTH = COLUMNS * PITCH;
const HEIGHT = ROWS * PITCH;

/** A cell of the field: its column and row, how far it is from the agent, and how much it shows. */
type Cell = { column: number; row: number; distance: number; opacity: number };

/**
 * Every cell but the agent's, with its distance from the agent in cells and the opacity that
 * gives it. Cells that fade to nothing are left out.
 *   column 10, row 5 → 3 across, 2 up → distance √13 ≈ 3.61, opacity ≈ 0.55
 */
const CELLS: Cell[] = Array.from({ length: COLUMNS * ROWS }, (_, index) => {
	const column = index % COLUMNS;
	const row = Math.floor(index / COLUMNS);
	const across = column - AGENT.column;
	const up = AGENT.row - row;
	const opacity = 1 - Math.hypot(across / REACH_ACROSS, up / REACH_UP);
	return { column, row, distance: Math.hypot(across, up), opacity };
}).filter((cell) => cell.opacity > 0 && cell.distance > 0);

/** The field: its cursors, faded and breathing out from the agent's, then the agent's own. */
export function CursorField() {
	return (
		<svg
			width={WIDTH}
			height={HEIGHT}
			viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
			aria-hidden="true"
			className="h-auto max-w-full"
		>
			{CELLS.map((cell) => (
				<Glyph key={`${cell.column} ${cell.row}`} cell={cell} />
			))}
			<AgentGlyph />
		</svg>
	);
}

/**
 * A small cursor, centred in its cell, faded by its distance from the agent, and breathing a
 * beat later the further it is.
 *   column 10, row 5 → x 10 × 24 + (24 − 12) / 2 = 246, y 5 × 24 + 6 = 126; delay ≈ −2.15s
 */
function Glyph({ cell }: { cell: Cell }) {
	const inset = (PITCH - GLYPH) / 2;
	return (
		<g opacity={cell.opacity}>
			<AgentCursor
				x={cell.column * PITCH + inset}
				y={cell.row * PITCH + inset}
				width={GLYPH}
				height={GLYPH}
				className="animate-breathe text-faint motion-reduce:animate-none"
				style={{ animationDelay: `${cell.distance * WAVE_STEP - BREATH}s` }}
			/>
		</g>
	);
}

/**
 * The agent's cursor, larger and in ink, centred in its cell.
 *   x 7 × 24 + (24 − 16) / 2 = 172, y 7 × 24 + 4 = 172
 */
function AgentGlyph() {
	const inset = (PITCH - AGENT_GLYPH) / 2;
	return (
		<AgentCursor
			x={AGENT.column * PITCH + inset}
			y={AGENT.row * PITCH + inset}
			width={AGENT_GLYPH}
			height={AGENT_GLYPH}
			className="text-ink"
		/>
	);
}
