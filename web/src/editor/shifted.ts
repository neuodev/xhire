/**
 * Superscripts and subscripts in Markdown, which cannot write either: our questions keep them as
 * Unicode's raised and lowered characters (10⁵, xᵢ), even in code, and every place that shows
 * them sets each run as a real superscript or subscript in the text's own font (10<sup>5</sup>):
 * the Markdown viewer, a code block, and the editor.
 */

/** A run of raised or lowered characters, as its element and the plain characters it holds. */
export type Shift = { tag: "sup" | "sub"; plain: string };

/** A shifted run in a text, where it starts and ends. */
type Run = Shift & { from: number; to: number };

/** Each shifted character and the plain one it stands for, from two strings read side by side. */
function table(plain: string, shifted: string): Map<string, string> {
	return new Map(Array.from(shifted, (form, index) => [form, plain.charAt(index)]));
}

/** Every raised character Unicode has, as our questions' converter writes them. */
const RAISED = table(
	"0123456789+-=()abcdefghijklmnoprstuvwxyz",
	"⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖʳˢᵗᵘᵛʷˣʸᶻ",
);

/** Every lowered character Unicode has. */
const LOWERED = table("0123456789+-=()aehijklmnoprstuvx", "₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎ₐₑₕᵢⱼₖₗₘₙₒₚᵣₛₜᵤᵥₓ");

/** A run of raised characters, or of lowered ones, captured so a split keeps it. */
const RUN = new RegExp(`([${[...RAISED.keys()].join("")}]+|[${[...LOWERED.keys()].join("")}]+)`);

/** The same, for every run in a text. */
const RUNS = new RegExp(RUN.source, "g");

/**
 * A run as its element and plain characters.
 *   "³¹" → { tag: "sup", plain: "31" };  "ᵢ" → { tag: "sub", plain: "i" }
 */
function shiftOf(run: string): Shift {
	const characters = Array.from(run);
	if (characters.every((character) => RAISED.has(character)))
		return { tag: "sup", plain: characters.map((character) => RAISED.get(character)).join("") };
	return { tag: "sub", plain: characters.map((character) => LOWERED.get(character)).join("") };
}

/**
 * A text as it reads, plain parts and shifted runs in turn; empty parts left out. Splitting on a
 * captured run puts the runs at the odd places.
 *   "-2³¹ to 2³¹" → ["-2", { sup "31" }, " to 2", { sup "31" }];  "n" → ["n"]
 */
export function piecesOf(text: string): (string | Shift)[] {
	return text
		.split(RUN)
		.map((part, index) => (index % 2 === 0 ? part : shiftOf(part)))
		.filter((piece) => piece !== "");
}

/**
 * Each shifted run in a text, where it is; a run's characters are one UTF-16 unit each.
 *   "10⁵ + xᵢ" → [{ sup "5", from 2, to 3 }, { sub "i", from 7, to 8 }]
 */
export function runsIn(text: string): Run[] {
	return Array.from(text.matchAll(RUNS), (match) => {
		const [run] = match;
		return { ...shiftOf(run), from: match.index, to: match.index + run.length };
	});
}
