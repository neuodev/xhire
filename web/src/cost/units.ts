import { Q, type Units } from "@xhire/common";

/**
 * The units the cost model calculates in (calc.ts), besides the `egp` everything ends up in. Vendors
 * bill in amounts far under a cent, so a dollar amount is much finer than a pound.
 */

/** US dollars, in ten-millionths, the finest a vendor bills in: $0.0000025 is 25. */
export const usd = Q.unit("usd", 7);

/** A number of US dollars, as a line item keeps it. */
export type Usd = Units<"usd">;

/** Tokens, in tenths, as an average turn can hold part of one: 31.4 is 314. */
export const tokens = Q.unit("tokens", 1);

/** Candidates, whole people: an expected 7.5 reaching a stage is 8. */
export const candidates = Q.unit("candidates", 0);

/** A number of candidates, as the model hands it to the simulator. */
export type Candidates = Units<"candidates">;

/** Hours of a company's people, in hundredths: 1.5 is 150. */
export const hours = Q.unit("hours", 2);

/** A number of hours, as the model hands it to the simulator. */
export type Hours = Units<"hours">;

/** A multiplier or share to two decimals, for the whole percents we show and set: 0.63 is 63. */
export const hundredths = Q.unit("hundredths", 2);
