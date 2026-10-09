import { COLUMN, ROW } from "@/projects/explainer/components/screening/layout";

// Where the call scene's parts sit in the 1920x1080 frame, everything centred on y 450 and
// kept between x 140 and 1780. Reading left to right: the shortlist column (where the
// screening scene left its profiles), the call, then the CV it is checking.
//
//   140      660  708        1156  1204              1780
//   | shortlist |48| call      |48| CV                |

export const CENTRE_Y = 450;

// The space between the column, the call and the CV.
const GAP = 48;

// The shortlist rows, the same size as the screening scene's profiles and in its column.
export const SHORTLIST = {
	x: COLUMN.x,
	width: ROW.width,
	height: ROW.height,
	pitch: 120,
	avatar: ROW.avatar,
	mark: ROW.mark,
};

// The top of row `slot` in a column of `count` rows centred on CENTRE_Y. Five rows run from
// y 158 to 742; three from 278 to 622, the middle one at 398 in both.
export function rowTop({ slot, count }: { slot: number; count: number }): number {
	const height = (count - 1) * SHORTLIST.pitch + SHORTLIST.height;
	return CENTRE_Y - height / 2 + slot * SHORTLIST.pitch;
}

// The small call inside a row: the Xhire mark on ink and its voice.
export const MINI = { disc: 40, mark: 16, bars: 5, bar: 4, gap: 3, height: 24 };

// Both big cards: the same height and top, so their headers and dividers line up. `divider`
// is measured from the card's top; the header is centred above it.
export const CARD = { top: 222, height: 456, pad: 32, divider: 152 };

// The call: the Xhire interviewer, its voice under it and the question it is asking. Centres
// are measured from the card's top: the disc sits level with the focused row (y 450).
export const CALL = {
	left: SHORTLIST.x + SHORTLIST.width + GAP,
	width: 448,
	disc: { size: 96, mark: 36, y: 228 },
	wave: { bars: 9, bar: 10, gap: 8, height: 56, y: 316 },
	question: { y: 392 },
};

// The CV: a header with the candidate, then one row per claim. Claim centres are measured
// from the card's top; each claim's status badge sits at the card's left padding.
export const CV = {
	left: CALL.left + CALL.width + GAP,
	width: 1780 - (CALL.left + CALL.width + GAP),
	avatar: 88,
	claim: { first: 216, pitch: 84, height: 68 },
	badge: 32,
};

// The voice's right end in the frame, where each dot leaves for its claim: the wave is
// centred in the call, 9 bars of 10 px with 8 px gaps (154 px), so it ends 77 px right of
// the centre, and the dot leaves 20 px further on. x = 708 + 224 + 77 + 20 = 1029.
const waveWidth = CALL.wave.bars * CALL.wave.bar + (CALL.wave.bars - 1) * CALL.wave.gap;
export const VOICE = {
	x: CALL.left + CALL.width / 2 + waveWidth / 2 + 20,
	y: CARD.top + CALL.wave.y,
};

// The centre of claim `index`'s badge in the frame. The first is at (1252, 438).
export function badge(index: number): { x: number; y: number } {
	return {
		x: CV.left + CARD.pad + CV.badge / 2,
		y: CARD.top + CV.claim.first + index * CV.claim.pitch,
	};
}
