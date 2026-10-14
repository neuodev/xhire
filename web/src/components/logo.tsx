import arabicBlack from "@brand/black/arabic.svg";
import horizontalBlack from "@brand/black/horizontal.svg";
import listeningBlack from "@brand/black/listening.svg";
import markBlack from "@brand/black/mark.svg";
import speakingBlack from "@brand/black/speaking.svg";
import traceBlack from "@brand/black/trace.svg";
import arabicWhite from "@brand/white/arabic.svg";
import horizontalWhite from "@brand/white/horizontal.svg";
import listeningWhite from "@brand/white/listening.svg";
import markWhite from "@brand/white/mark.svg";
import speakingWhite from "@brand/white/speaking.svg";
import traceWhite from "@brand/white/trace.svg";
import { cx } from "class-variance-authority";
import Image, { type StaticImageData } from "next/image";
import { useLocale, useTranslations } from "next-intl";
import type { CSSProperties } from "react";

import { type Locale, toLocale } from "@/i18n/config";

type Asset = { light: StaticImageData; dark: StaticImageData };

const MARK: Asset = { light: markBlack, dark: markWhite };
const TRACE: Asset = { light: traceBlack, dark: traceWhite };
const SPEAKING: Asset = { light: speakingBlack, dark: speakingWhite };
const LISTENING: Asset = { light: listeningBlack, dark: listeningWhite };
const LOCKUPS: Record<Locale, Asset> = {
	en: { light: horizontalBlack, dark: horizontalWhite },
	ar: { light: arabicBlack, dark: arabicWhite },
};

type ThemedProps = { asset: Asset; alt: string; className?: string; style?: CSSProperties };

/**
 * A brand file in the page's theme, black on light and white on dark. The theme is <html>'s
 * data-theme: a fixed one from the settings, or "system", which follows the device. Tailwind's
 * plain dark: follows the device alone, so a dark device would draw white on a light page.
 */
function Themed({ asset, alt, className, style }: ThemedProps) {
	return (
		<>
			<Image src={asset.light} alt={alt} className={cx(onLight, className)} style={style} />
			<Image src={asset.dark} alt={alt} className={cx(onDark, className)} style={style} />
		</>
	);
}

const onLight = "in-data-[theme=dark]:hidden dark:in-data-[theme=system]:hidden";
const onDark = "hidden in-data-[theme=dark]:block dark:in-data-[theme=system]:block";

/**
 * The Converge mark alone; size it by its height. `inverted` is for an ink fill (bg-primary):
 * white on a light page, black on a dark one.
 */
export function Mark({ className, inverted = false }: { className?: string; inverted?: boolean }) {
	const asset = inverted ? { light: MARK.dark, dark: MARK.light } : MARK;
	return <Themed asset={asset} alt="" className={cx("w-auto", className)} />;
}

/**
 * The mark drawing itself on a loop (brand/*\/trace.svg), for the coming-soon page; size it by
 * its height.
 */
export function Trace({ className }: { className?: string }) {
	return <Themed asset={TRACE} alt="" className={cx("w-auto", className)} />;
}

/**
 * The agent's voice (brand/*\/speaking.svg and listening.svg): bars rising and falling while it
 * speaks, still while it listens; size it by its height.
 */
export function Voice({ speaking, className }: { speaking: boolean; className?: string }) {
	const asset = speaking ? SPEAKING : LISTENING;
	return <Themed asset={asset} alt="" className={cx("w-auto", className)} />;
}

/**
 * The logo in the page's language, scaled by the font size. The mark is 100 units tall in every
 * lockup, so 0.0072em a unit keeps it at 0.72em.
 */
export function Logo({ className }: { className?: string }) {
	const t = useTranslations("logo");
	const asset = LOCKUPS[toLocale(useLocale())];

	return (
		<Themed
			asset={asset}
			alt={t("name")}
			className={cx("w-auto", className)}
			style={{ height: `${asset.light.height * 0.0072}em` }}
		/>
	);
}
