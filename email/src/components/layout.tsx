/** The frame every email shares: the logo and content on a card, in the reader's language. */
import type { Locale, Localized } from "@xhire/common";
import type { CSSProperties, ReactNode } from "react";
import { Body, Container, Head, Html, Img, Link, Preview, Text } from "react-email";
import { CAPTION, CARD_RADIUS, COLORS, SPACING } from "@/theme";

/** Our site, linked under the card. */
const SITE_URL = "https://xhire.net";

/** The public xhire-assets R2 bucket. */
const ASSETS_URL = "https://assets.xhire.net";

/** Shown size of each logo, `logo/<locale>.png`: half the PNG, with a 29px mark in both. */
const LOGO_SIZE_PX: Localized<{ width: number; height: number }> = {
	ar: { width: 193, height: 40 },
	en: { width: 131, height: 30 },
};

/** The card's width in Outlook for Windows, which ignores CSS `max-width`. */
const CARD_WIDTH_PX = 600;

/** Our name as each language writes it, for the logo's alt text. */
const NAME: Localized<string> = { ar: "إكس هاير", en: "Xhire" };

/** Each language's writing direction. */
const DIRECTION: Localized<"rtl" | "ltr"> = { ar: "rtl", en: "ltr" };

/** The frame's inline styles. */
const STYLES = {
	page: { margin: 0, padding: `${SPACING.xl} ${SPACING.md}`, backgroundColor: COLORS.canvas },
	/** DESIGN.md's `feature-card`. */
	card: {
		width: "100%",
		padding: SPACING.xl,
		backgroundColor: COLORS.elevated,
		border: `1px solid ${COLORS.hairline}`,
		borderRadius: CARD_RADIUS,
	},
	/** Shrinks on screens narrower than the logo, and keeps the brand's clear space under it. */
	logo: { maxWidth: "100%", height: "auto", marginBottom: SPACING.lg },
	footer: { ...CAPTION, marginTop: SPACING.md, textAlign: "center" },
	/** Underlined so it reads as a link; React Email's `Link` removes the underline. */
	link: { color: COLORS.mute, textDecorationLine: "underline" },
} satisfies Record<string, CSSProperties>;

/** Props of {@link Layout}. */
type LayoutProps = {
	locale: Locale;
	/** The inbox's preview line, shown after the subject. */
	preview: string;
	children: ReactNode;
};

/** Wraps a template's content. The card repeats `dir`, since Gmail drops `<html>`'s. */
export function Layout({ locale, preview, children }: LayoutProps) {
	const dir = DIRECTION[locale];
	return (
		<Html lang={locale} dir={dir}>
			<Head />
			<Preview>{preview}</Preview>
			<Body style={STYLES.page}>
				<Container dir={dir} width={CARD_WIDTH_PX} style={STYLES.card}>
					<Img
						src={`${ASSETS_URL}/logo/${locale}.png`}
						{...LOGO_SIZE_PX[locale]}
						alt={NAME[locale]}
						style={STYLES.logo}
					/>
					{children}
				</Container>
				<Footer />
			</Body>
		</Html>
	);
}

/** Our domain, under the card. */
function Footer() {
	return (
		<Text style={STYLES.footer}>
			<Link href={SITE_URL} style={STYLES.link}>
				xhire.net
			</Link>
		</Text>
	);
}
