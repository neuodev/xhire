// The candidate card: centred while it is introduced, then shrunk into the right column, where
// it stays as an index of what each reveal disproves.
export const card = {
	width: 900,
	height: 460,
	centerX: 960,
	centerY: 500,
	indexX: 1520,
	indexScale: 0.6,
	gap: 48,
};

// The photo panel on the card's end side, and how far its corner folds before it lifts off.
export const panel = { width: 320, height: 360, fold: 300, avatar: 240 };

// The left area where one reveal shows at a time, and how far a reveal slides in or out.
export const area = { left: 220, top: 140, width: 920, height: 720, shift: 64 };

// The repo's contribution grid: one week per column, one day per row.
export const grid = { columns: 20, rows: 7, cell: 30, gap: 8, commit: { column: 19, row: 3 } };
