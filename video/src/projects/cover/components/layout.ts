// LinkedIn's recommended cover size. Render at scale 2 for a sharp 3168x792 upload.
export const FRAME = { width: 1584, height: 396 };

// LinkedIn lays the profile photo over the cover's bottom left (about x 30 to 300, y 240 to
// the bottom on desktop) and trims the sides on phones. So the copy keeps to one block on the
// right, 96 from the edge and 1100 wide: it ends at 1584 - 96 - 1100 = 388, clear of the photo.
export const BLOCK = { right: 96, width: 1100 };

// The block's parts, top to bottom, with the gap above each (theme.ts doubles DESIGN.md's
// spacing, so space("md") is 32): logo 44, gap 32, slogan 80, gap 16, tagline 40, gap 48 and
// button 64 make 324. The block is centred top to bottom, which leaves (396 - 324) / 2 = 36
// above and below.
export const LOGO = 44;
export const BUTTON = 64;
const TOP = (FRAME.height - 324) / 2;

// The discount mark in the top left corner, mirroring the block: the same 96 in from the edge
// and the same 36 down. Its amount (96) and label (40) end at 36 + 136 = 172, well above the
// photo, which starts at y 240.
export const DISCOUNT = { left: BLOCK.right, top: TOP };
