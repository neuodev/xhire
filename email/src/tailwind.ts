/**
 * DESIGN.md's tokens as this workspace's Tailwind theme, named as in web. React Email's
 * `Tailwind` inlines the classes, since email clients drop stylesheets.
 */
import { pixelBasedPreset, type TailwindConfig } from "react-email";

/** The theme, over a preset that sizes Tailwind's scale in px. */
export const TAILWIND: TailwindConfig = {
	presets: [pixelBasedPreset],
	theme: {
		extend: {
			colors: {
				primary: "#171717",
				"on-primary": "#ffffff",
				ink: "#171717",
				body: "#4d4d4d",
				mute: "#8f8f8f",
				hairline: "#ebebeb",
				canvas: "#fafafa",
				"canvas-elevated": "#ffffff",
			},
			/**
			 * The reader's system font, since most clients load no web fonts. Each text sets
			 * `font-sans`, since Outlook drops fonts in nested tables.
			 */
			fontFamily: {
				sans: [
					"-apple-system",
					"BlinkMacSystemFont",
					'"Segoe UI"',
					"Roboto",
					"Helvetica",
					"Arial",
					"sans-serif",
				],
				mono: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "monospace"],
			},
			fontSize: {
				"heading-lg": ["32px", { lineHeight: "40px", fontWeight: "600" }],
				"heading-md": ["20px", { lineHeight: "28px", fontWeight: "600" }],
				"body-lg": ["16px", { lineHeight: "24px", fontWeight: "400" }],
				"body-sm": ["12px", { lineHeight: "16px", fontWeight: "400" }],
				button: ["13px", { lineHeight: "16px", fontWeight: "500" }],
			},
			letterSpacing: { "heading-md": "-0.4px" },
			borderRadius: { md: "12px", pill: "100px" },
		},
	},
};
