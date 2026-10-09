import { LINE, type View } from "@/projects/explainer/components/line/layout";

// The calls scene, read right to left: the call card on the right, the line of 300 queuing for
// it from its left edge and running off the frame.

// The card. Its seat sits on the line's centre line, so a person glides straight across into it.
export const CARD = { x: 1430, y: LINE.y - 170, width: 380, height: 480 };

// The top band of the card, with its "screening call" label and phone, over a hairline.
export const HEADER = 88;

// The seat: an empty dashed circle until someone sits in it, at a larger size than in line.
export const SEAT = { x: CARD.x + CARD.width / 2, y: LINE.y, radius: 56, avatar: 104 };

// The voice, under the seat, and the call's clock near the card's bottom.
export const WAVE = { y: SEAT.y + 120, height: 56 };
export const CLOCK = { bottom: CARD.y + CARD.height - 40 };

// The line holds still with its front 140 px left of the card: at x 1290.
export const view: View = { anchor: CARD.x - 140, focus: 0, scale: 1 };

// The people drawn: the 3 who are called and enough behind them to run off the frame's left.
export const DRAWN = 20;
