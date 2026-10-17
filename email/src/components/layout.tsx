/** The frame every email shares: the logo and content on a card, in the reader's language. */
import type { Locale, Localized } from "@xhire/common";
import type { ReactNode } from "react";
import { Body, Container, Head, Html, Img, Link, Preview, Tailwind, Text } from "react-email";
import { TAILWIND } from "@/tailwind";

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

/** Props of {@link Layout}. */
type LayoutProps = {
	locale: Locale;
	/** The inbox's preview line, shown after the subject. */
	preview: string;
	children: ReactNode;
};

/** Wraps a template's content in DESIGN.md's `feature-card`, which repeats `dir` for Gmail. */
export function Layout({ locale, preview, children }: LayoutProps) {
	const dir = DIRECTION[locale];
	return (
		<Html lang={locale} dir={dir}>
			<Tailwind config={TAILWIND}>
				<Head />
				<Preview>{preview}</Preview>
				<Body className="m-0 bg-canvas px-4 py-8">
					<Container
						dir={dir}
						width={CARD_WIDTH_PX}
						className="w-full rounded-md border border-solid border-hairline bg-canvas-elevated p-8"
					>
						<Img
							src={`${ASSETS_URL}/logo/${locale}.png`}
							{...LOGO_SIZE_PX[locale]}
							alt={NAME[locale]}
							className="mb-6 h-auto max-w-full"
						/>
						{children}
					</Container>
					<Footer />
				</Body>
			</Tailwind>
		</Html>
	);
}

/** Our domain under the card, underlined, since React Email's `Link` removes it. */
function Footer() {
	return (
		<Text className="mt-4 mb-0 text-center font-sans text-body-sm text-mute">
			<Link href={SITE_URL} className="text-mute underline">
				{new URL(SITE_URL).host}
			</Link>
		</Text>
	);
}
