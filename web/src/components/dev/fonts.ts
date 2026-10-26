/**
 * The app's own fonts, carried inside a sample post's pictures (components/dev/figures.ts). An
 * SVG shown as an image cannot reach the page's fonts, or any file but itself, so it is set in
 * whatever the reader's system has: Helvetica, and a system Arabic. Before a picture is uploaded,
 * this puts the page's Rubik and Geist Mono into it, each font file read from the @font-face rule
 * next/font wrote for the page, as a data URL in the SVG's own <style>.
 *
 *   await withFonts('<svg …><rect …/>…</svg>')
 *   → '<svg …><style>@font-face{font-family:Rubik;src:url(data:font/woff2;base64,…)…}…</style><rect …/>…</svg>'
 *
 * In the browser only, where the page's stylesheets are; development only, as the palette that
 * fills posts is.
 */
import { safe } from "@xhire/common";

/**
 * The families the pictures set (figures.ts SANS and MONO), as next/font names them in the page's
 * @font-face rules.
 */
const FAMILIES = ["Rubik", "Geist Mono"];

/**
 * Any letter of the Arabic script, by its Unicode property: whether a picture needs Rubik's
 * Arabic face.
 *   an Arabic title → yes;  "Hiring" → no
 */
const ARABIC = /\p{Script=Arabic}/u;

/**
 * A face for the Arabic letters: next/font splits Rubik into a face per script, and the Arabic
 * one's unicode-range opens with the Arabic block, which browsers write without leading zeros.
 * Only a picture with Arabic in it carries it.
 *   "U+600-6FF, U+750-77F, …" → Arabic;  "U+0-FF, U+131, …" → not
 */
const ARABIC_FACE = /U\+0?600\b/i;

/** A font file's address in an @font-face rule: url("/_next/static/media/3f9a.woff2") → it. */
const FONT_URL = /url\("?([^")]+)"?\)/;

/**
 * The picture with the fonts it sets inside it: Rubik's Latin face and Geist Mono always, Rubik's
 * Arabic face when it holds Arabic, in a <style> first in the SVG.
 *   an English chart → Rubik (Latin) and Geist Mono;  an Arabic chart → those and Rubik (Arabic)
 */
export async function withFonts(svg: string): Promise<string> {
	/** The faces this picture needs: all of them, less Rubik's Arabic one if it has no Arabic. */
	const arabic = ARABIC.test(svg);
	const needed = fontFaces(FAMILIES).filter((rule) => arabic || !isArabicFace(rule));

	/** Every one, its file inlined, as one block of CSS. */
	const faces = await Promise.all(needed.map(inlined));

	return svg.replace(/^(<svg[^>]*>)/, `$1<style>${faces.join("")}</style>`);
}

/**
 * The page's @font-face rules for the families given, from every stylesheet the page may read
 * (another site's, which it may not, is skipped).
 *   ["Rubik"] → [@font-face { font-family: Rubik; src: url("/_next/static/media/….woff2") … }, …]
 */
function fontFaces(families: string[]): CSSFontFaceRule[] {
	return Array.from(document.styleSheets).flatMap((sheet) => {
		/** The sheet's rules; reading another site's throws, and it gives none. */
		const rules = safe(() => Array.from(sheet.cssRules));
		if (rules.errored()) return [];
		return rules
			.unwrap()
			.filter((rule) => rule instanceof CSSFontFaceRule)
			.filter((rule) => families.includes(familyOf(rule)));
	});
}

/**
 * Whether a rule is a face for the Arabic letters, by its unicode-range (see ARABIC_FACE).
 *   Rubik's Arabic face → true;  Rubik's Latin face, Geist Mono → false
 */
function isArabicFace(rule: CSSFontFaceRule): boolean {
	return ARABIC_FACE.test(rule.style.getPropertyValue("unicode-range"));
}

/**
 * A rule's family, without the quotes the page may write it in.
 *   "'Geist Mono'" → "Geist Mono"
 */
function familyOf(rule: CSSFontFaceRule): string {
	return rule.style.getPropertyValue("font-family").replaceAll(/["']/g, "").trim();
}

/**
 * The rule as CSS, its font file fetched and put in it as a data URL, so the picture needs
 * nothing outside itself. A rule with no file is left as it is.
 *   src: url("/_next/static/media/3f9a.woff2") → src: url(data:font/woff2;base64,d09GMgAB…)
 */
async function inlined(rule: CSSFontFaceRule): Promise<string> {
	/** The file's address; a local() face, with none, stays as it is. */
	const found = FONT_URL.exec(rule.cssText);
	if (found === null) return rule.cssText;
	const [whole, url] = found;
	if (url === undefined) return rule.cssText;

	/** The file, fetched from the page's own origin and swapped in as a data URL. */
	const file = await fetch(new URL(url, document.baseURI));
	const data = await dataUrlOf(await file.blob());
	return rule.cssText.replace(whole, `url(${data})`);
}

/**
 * A file as a data URL, as FileReader reads one.
 *   a woff2 → "data:font/woff2;base64,d09GMgAB…"
 */
function dataUrlOf(blob: Blob): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => {
			if (typeof reader.result === "string") resolve(reader.result);
			else reject(new Error("A file read as a data URL gave no text"));
		};
		reader.onerror = () => reject(reader.error);
		reader.readAsDataURL(blob);
	});
}
