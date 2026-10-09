// Where the screening scene's parts sit in the 1920x1080 frame. The flow reads right to left:
// CVs stream in from the right edge, pass through the lens, and leave on the left as profiles.

// The lens holding the Xhire mark: its centre and diameter.
export const LENS = { x: 1120, y: 420, size: 300 };

// Where the lens is introduced on "فبنينا إكس هاير": the mark drawing itself, centred in the
// frame above the captions at twice its working size (192 px tall), so the name lands as the
// brand's own moment before the lens gets to work.
export const HERO = { x: 960, y: 420, scale: 2 };

// The progress ring just outside the lens.
export const RING = { gap: 12, stroke: 4 };

// How far from the lens centre a connector stops: the ring's outer edge.
export const REACH = LENS.size / 2 + RING.gap + RING.stroke;

// A source node: a white circle with its logo.
export const NODE = { size: 96, icon: 44 };

export type Source = "github" | "linkedin" | "portfolio";

// Source nodes in an arc above the lens, the first one Ahmed names on the right.
export const SOURCES: Source[] = ["github", "linkedin", "portfolio"];

export const NODES: Record<Source, { x: number; y: number }> = {
	github: { x: 1300, y: 196 },
	linkedin: { x: LENS.x, y: 140 },
	portfolio: { x: 940, y: 196 },
};

// The dots that carry data along a connector into the lens.
export const DOT = { radius: 5, interval: 10, travel: 20 };

// A CV card in the stream. It starts with its centre past the right edge, fully off frame.
export const CV = { width: 80, height: 104, icon: 32, enter: 1920 + 80 };

// A CV every `interval` frames, each taking `travel` frames to reach the lens centre.
export const STREAM = { interval: 10, travel: 40 };

// A profile row in the column.
export const ROW = { width: 520, height: 104, avatar: 64, mark: 24 };

// The column of profiles: the newest row sits level with the lens, older ones step down by
// `pitch` and fade out between `fadeFrom` and `fadeTo` (their bottom edge), above the captions.
export const COLUMN = {
	x: 140,
	top: LENS.y - ROW.height / 2,
	pitch: 120,
	fadeFrom: 800,
	fadeTo: 860,
};

// The counter under the lens.
export const COUNTER = { top: 616, width: 800, check: 56, total: 300 };
