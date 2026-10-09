// Where the scene's parts sit on the 1920x1080 frame, in px. Submissions travel one lane from
// the queue on the right, through the gate in the middle, to the column on the left.

// Every submission card, in the queue, the gate and the column alike.
export const CARD = { width: 440, height: 128 };

// The lane's centre line: the queue's front card, the gate, and where a card lands in the
// column.
export const LANE = 440;

// The gate: its centre, the air round a card inside its frame, the length and stroke of each
// corner bracket, its tab's height, and how many frames the frame stays lit after a verdict.
export const GATE = { x: 970, pad: 32, corner: 48, stroke: 4, tab: 56, glow: 14 };

// The queue's front card, and how far each card behind it steps up and to the right.
export const DECK = { x: 1550, step: 10 };

// The column of passed work: its centre, the distance between two cards' centres, and the
// lowest a card's bottom edge may reach.
export const COLUMN = { x: 320, pitch: 144, bottom: 860 };

// How far right of its queue place a card starts, outside the frame.
export const ENTRY = 600;

// How far a flagged card falls before it has faded out.
export const FALL = 300;

// The scan line's reach to either side of the gate's centre, and its height.
export const SCAN = { reach: 220, height: 160 };
