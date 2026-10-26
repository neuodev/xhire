/** The frame every email shares: the logo and content on a card, in the reader's language. */
import type { Locale, Localized } from "@xhire/common";
import type { ReactNode } from "react";
import {
	Body,
	Container,
	Head,
	Html,
	Img,
	Link,
	Preview,
	Section,
	Tailwind,
	Text,
} from "react-email";
import { MESSAGES } from "@/messages";
import { TAILWIND } from "@/tailwind";

/** Our site, linked under the card. */
const SITE_URL = "https://xhire.net";

/** The public xhire-assets R2 bucket. */
const ASSETS_URL = "https://assets.xhire.net";

/** White logos for the card's dark band, built from `brand/white`. */
const LOGO_DIR = `${ASSETS_URL}/logo/white`;

/**
 * Shown size of each logo, `<locale>.png`: half the PNG, with 29px tall letters in both. Each
 * brand file draws its letters 100 units tall, so a unit shows at 0.29px:
 *   horizontal.svg, 345.017 x 103.538 → 100 x 30;  arabic.svg, 674.078 x 137.331 → 195 x 40
 */
const LOGO_SIZE_PX: Localized<{ width: number; height: number }> = {
	ar: { width: 195, height: 40 },
	en: { width: 100, height: 30 },
};

/** The card's width in Outlook for Windows, which ignores CSS `max-width`. */
const CARD_WIDTH_PX = 600;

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
						className="w-full rounded-md border border-solid border-hairline bg-canvas-elevated"
					>
						<Band locale={locale} />
						<Section className="p-8">{children}</Section>
					</Container>
					<Footer />
				</Body>
			</Tailwind>
		</Html>
	);
}

/** The card's dark top strip, with the logo aligned to the content's start. */
function Band({ locale }: { locale: Locale }) {
	return (
		<Section className="rounded-t-md bg-primary px-8 py-6">
			<Img
				src={`${LOGO_DIR}/${locale}.png`}
				{...LOGO_SIZE_PX[locale]}
				alt={MESSAGES[locale].layout.name}
				className="h-auto max-w-full"
			/>
		</Section>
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
