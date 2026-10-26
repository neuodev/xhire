/** remotion.config.ts imports any SVG with `?raw` as its text. */
declare module "*.svg?raw" {
	const text: string;
	export default text;
}
