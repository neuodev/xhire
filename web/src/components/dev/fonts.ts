/**
 * The app's own fonts, carried inside a sample post's pictures (components/dev/figures.ts). An
 * SVG shown as an image cannot reach the page's fonts, or any file but itself, so it is set in
 * whatever the reader's system has: Helvetica, and a system Arabic. Before a picture is uploaded,
 * this puts the page's Geist, Geist Mono and IBM Plex Sans Arabic into it, each font file read
 * from the @font-face rule next/font wrote for the page, as a data URL in the SVG's own <style>.
 *
 *   await withFonts('<svg …><rect …/>…</svg>')
 *   → '<svg …><style>@font-face{font-family:Geist;src:url(data:font/woff2;base64,…)…}…</style><rect …/>…</svg>'
 *
 * In the browser only, where the page's stylesheets are; development only, as the palette that
 * fills posts is.
 */
import { safe } from "@xhire/common";

/**
 * The families the pictures set (figures.ts SANS and MONO), as next/font names them in the page's
 * @font-face rules. Plex Arabic is only carried by a picture with Arabic in it.
 */
const LATIN_FAMILIES = ["Geist", "Geist Mono"];
const ARABIC_FAMILY = "IBM Plex Sans Arabic";

/**
 * Any letter of the Arabic script, by its Unicode property: whether a picture needs the Arabic
 * family.
 *   an Arabic title → yes;  "Hiring" → no
 */
const ARABIC = /\p{Script=Arabic}/u;

/** A font file's address in an @font-face rule: url("/_next/static/media/3f9a.woff2") → it. */
const FONT_URL = /url\("?([^")]+)"?\)/;

/**
 * The picture with the fonts it sets inside it: the Latin families always, Plex Arabic when it
 * holds Arabic, in a <style> first in the SVG.
 *   an English chart → Geist and Geist Mono;  an Arabic chart → those and IBM Plex Sans Arabic
 */
export async function withFonts(svg: string): Promise<string> {
	/** The families this picture needs. */
	const families = ARABIC.test(svg) ? [...LATIN_FAMILIES, ARABIC_FAMILY] : LATIN_FAMILIES;

	/** Every face of them, its file inlined, as one block of CSS. */
	const faces = await Promise.all(fontFaces(families).map(inlined));

	return svg.replace(/^(<svg[^>]*>)/, `$1<style>${faces.join("")}</style>`);
}

/**
 * The page's @font-face rules for the families given, from every stylesheet the page may read
 * (another site's, which it may not, is skipped).
 *   ["Geist"] → [@font-face { font-family: Geist; src: url("/_next/static/media/….woff2") … }]
 */
function fontFaces(families: string[]): CSSFontFaceRule[] {
	return Array.from(document.styleSheets).flatMap((sheet) => {
		const rules = safe(() => Array.from(sheet.cssRules));
		if (rules.errored()) return [];
		return rules
			.unwrap()
			.filter((rule) => rule instanceof CSSFontFaceRule)
			.filter((rule) => families.includes(familyOf(rule)));
	});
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
	const found = FONT_URL.exec(rule.cssText);
	if (found === null) return rule.cssText;
	const [whole, url] = found;
	if (url === undefined) return rule.cssText;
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
