import { z } from "zod";
import { ThemeSchema } from "@/shared/theme";

/**
 * LinkedIn has two cover shapes, and the cover is drawn in both from the same parts:
 *
 * - profile: 1584x396 (4:1), LinkedIn's recommended size. The profile photo covers the bottom
 *   left (about x 30 to 300, y 240 to the bottom on desktop), and phones trim the sides.
 * - company: LinkedIn's 1128x191 (about 5.9:1), drawn at 1584 wide so the type keeps the
 *   profile's size: 191 x 1584 / 1128 = 268. The page's logo sits over the bottom left, and the
 *   page already shows the company's logo and name, so this one leaves out the logo and the
 *   tagline to fit the shorter height.
 *
 * Render either at scale 2 for a sharp upload: 3168x792 and 3168x536.
 */
export const FormatSchema = z.enum(["profile", "company"]);
export type Format = z.infer<typeof FormatSchema>;

export const CoverPropsSchema = z.strictObject({ format: FormatSchema, theme: ThemeSchema });
export type CoverProps = z.infer<typeof CoverPropsSchema>;

export const WIDTH = 1584;

/**
 * The heights of the block's parts, and the gaps above them, theme.ts doubling DESIGN.md's
 * spacing (space("md") is 32): the logo 44, a 32 gap and the slogan 80, a 16 gap and the
 * tagline 40, a 48 gap and the button 64.
 */
export const LOGO = 44;
/** The button's height. */
export const BUTTON = 64;

type Layout = {
	height: number;
	/** Which of the optional parts the block shows. */
	logo: boolean;
	tagline: boolean;
	/** How tall the block is, so it can be centred top to bottom. */
	block: number;
};

export const LAYOUTS: Record<Format, Layout> = {
	/** 44 + 32 + 80 + 16 + 40 + 48 + 64 = 324, leaving (396 - 324) / 2 = 36 above and below. */
	profile: { height: 396, logo: true, tagline: true, block: 324 },
	/** 80 + 48 + 64 = 192, leaving (268 - 192) / 2 = 38 above and below. */
	company: { height: 268, logo: false, tagline: false, block: 192 },
};

/**
 * The copy keeps to one block on the right, 96 from the edge and 1100 wide: it ends at
 * 1584 - 96 - 1100 = 388, clear of the photo or the page's logo on the left.
 */
export const BLOCK = { right: 96, width: 1100 };

/**
 * Where the block, and the discount mark across from it, start: 36 down on the profile cover,
 * 38 on the company one.
 */
export function top(format: Format): number {
	const { height, block } = LAYOUTS[format];
	return (height - block) / 2;
}

/**
 * The discount mark in the top left corner mirrors the block: the same 96 in from the edge and
 * the same distance down. Its amount (96) and label (40) end at 36 + 136 = 172 on the profile
 * cover and 38 + 136 = 174 on the company one, above the photo and the page's logo.
 */
export const DISCOUNT = { left: BLOCK.right };
