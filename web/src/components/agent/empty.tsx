/**
 * The picture in the agent's chat before its first message, in the isometric line art of
 * Linear's empty states (DESIGN.md §13). The agent is a block with its cursor on top. Dashed
 * lines reach out from it along the floor to the tools around it: a cube, a ball and a
 * cylinder. A dashed ring on the floor marks its reach. It shows an agent at work, not any one
 * task. In Arabic it is mirrored, as the agent's cursor icon is.
 *
 *     ▢ ·.       .· ○
 *         ┌─────┐
 *         │  ↖  │ ·.
 *         └─────┘   ◎
 */

import { Ball, Block, Cylinder, Flat, type Spot, toPicture } from "@/components/common/isometric";

/** Where the agent's block stands, in the middle of the scene, and its size, in the picture's units. */
const CORE = { at: { x: 0, y: 0, z: 0 }, size: 22, radius: 5, height: 17 };

/** The radius of the dashed ring round the agent's block, along the floor. */
const REACH = 22;

/** The cube at the back on the left. */
const CUBE = { at: { x: -30, y: 6, z: 0 }, size: 11, radius: 2.5, height: 11 };

/** The ball at the back on the right, resting on the floor: its middle is its radius up. */
const BALL = { at: { x: 6, y: -30, z: 6.5 }, radius: 6.5 };

/** The cylinder in front, on the right. */
const CYLINDER = { at: { x: 24, y: 16, z: 0 }, radius: 6, height: 9 };

/** Where each dashed line ends, at the foot of each tool. */
const TOOLS: Spot[] = [CUBE.at, { ...BALL.at, z: 0 }, CYLINDER.at];

/**
 * The picture's view, cropped to the drawing, strokes included. The cube's left corner and the
 * ball's right edge set its sides. The cube's top sets its top, and the cylinder's foot its
 * bottom. Each is less half a stroke.
 *   cube: −36 × 0.8944 − 8.53 ≈ −40.73 across, −24 × 0.4472 − 11 − 4.26 ≈ −26.0 down
 *   ball: 36 × 0.8944 + 8.22 ≈ 40.42 across
 *   cylinder: 40 × 0.4472 + 3.79 ≈ 21.68 down
 *   x −41.5 → 41.25 (82.75 wide), y −26.75 → 22.5 (49.25 high)
 */
const VIEW_BOX = "-41.5 -26.75 82.75 49.25";

/**
 * Its size on the page, in px: the view at 1.16×, within Linear's 80–100px for empty-state art.
 *   82.75 × 1.16 ≈ 96, 49.25 × 1.16 ≈ 57
 */
const WIDTH = 96;
const HEIGHT = 57;

/**
 * The picture, drawn back to front. First the ring and the dashed lines on the floor, then the
 * cube and the ball behind the agent, then the agent's block with its cursor, then the cylinder
 * in front of it. Tools are outlined in the mute grey, the agent in the body grey, and the floor's
 * marks in the faint one.
 */
export function EmptyAgent() {
	return (
		<svg
			width={WIDTH}
			height={HEIGHT}
			viewBox={VIEW_BOX}
			fill="none"
			stroke="currentColor"
			strokeWidth="1.5"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
			className="text-mute rtl:-scale-x-100 [&_*]:[vector-effect:non-scaling-stroke]"
		>
			<Flat at={CORE.at} className="text-faint">
				<circle r={REACH} strokeDasharray="1 2.5" />
			</Flat>
			{TOOLS.map((tool) => (
				<Tether key={`${tool.x} ${tool.y}`} to={tool} />
			))}
			<Block {...CUBE} />
			<Ball {...BALL} />
			<Block {...CORE} className="text-body" />
			<Flat at={{ ...CORE.at, z: CORE.height }} className="text-body">
				<Cursor />
			</Flat>
			<Cylinder {...CYLINDER} />
		</svg>
	);
}

/** A dashed line along the floor, from under the agent's block to a tool's foot. */
function Tether({ to }: { to: Spot }) {
	const from = toPicture(CORE.at);
	const end = toPicture(to);
	return (
		<path
			d={`M${from.x} ${from.y}L${end.x} ${end.y}`}
			strokeDasharray="2 2.5"
			className="text-faint"
		/>
	);
}

/**
 * The agent's cursor, drawn flat for Flat to lay on the block's top: the shape of the panel's
 * cursor icon, its tip toward the back on the left. Its tip is 6 from the middle. Its wings
 * are 12.15 behind the tip and 5.18 to each side, and its notch 9.3 behind the tip, its
 * lengths at 0.75 of the icon's 16.2, 6.9 and 12.4.
 *   tip (−6, 0), wings (−6 + 12.15, ±5.18) = (6.15, ±5.18), notch (−6 + 9.3, 0) = (3.3, 0)
 */
function Cursor() {
	return <path d="M-6 0L6.15 5.18L3.3 0L6.15 -5.18Z" fill="var(--canvas-elevated)" />;
}
