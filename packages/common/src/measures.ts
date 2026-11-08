import { COUNT, COUNT_SCALE, Q, type Units } from "@/math";

/**
 * The units we measure with, shared by the engine and the database. A number of each is a plain whole
 * number with its own type (math.ts), so it is stored and sent as it is, and its scale lives here.
 */

/** A percent, in hundredths of 1: 70% is 70. */
export const percent = Q.unit("percent", 2);

/** A share from 0 to 1, finer than a percent, in ten-thousandths: 0.8125 is 8,125. */
export const fraction = Q.unit("fraction", 4);

/** Points of a score, from 0 to 100, in hundredths of a point: 87.5 is 8,750. */
export const points = Q.unit("points", 2);

/**
 * A count of anything: seats, invitations, candidates. Kept in ten-thousandths, as one we only expect can
 * be part of a whole: 3.5 is 35,000. What we show or act on is rounded to a whole number first.
 */
export const count = Q.unit(COUNT, COUNT_SCALE);

/** Egyptian pounds, in piastres: 8 EGP is 800. */
export const egp = Q.unit("egp", 2);

/** Each unit's typed whole number: how a value is stored and passed around. */
export type Egp = Units<"egp">;
export type Percent = Units<"percent">;
export type Fraction = Units<"fraction">;
export type Points = Units<"points">;
export type Count = Units<typeof COUNT>;

/** Each unit with the math on it: only while calculating. */
export type EgpQ = Q<"egp">;
export type PercentQ = Q<"percent">;
export type FractionQ = Q<"fraction">;
export type PointsQ = Q<"points">;
export type CountQ = Q<typeof COUNT>;
