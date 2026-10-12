"use client";

import { Globe, MessageCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import type { CSSProperties } from "react";

import { LinkedIn } from "@/components/landing/brands";

/** Where a job's link gets shared, each centred on its x on the stage. */
export const CHANNELS = [
	{ id: "linkedin", x: 105 },
	{ id: "whatsapp", x: 280 },
	{ id: "site", x: 455 },
] as const;

type Channel = (typeof CHANNELS)[number]["id"];

export function Channel({ id, style }: { id: Channel; style: CSSProperties }) {
	return (
		<span
			className="absolute flex h-11 w-[150px] items-center justify-center gap-2 rounded-pill border border-hairline bg-canvas-elevated text-label-sm text-ink shadow-float"
			style={style}
		>
			<Glyph id={id} />
			<Name id={id} />
		</span>
	);
}

function Glyph({ id }: { id: Channel }) {
	if (id === "linkedin") return <LinkedIn className="size-4" />;
	if (id === "whatsapp") return <MessageCircle className="size-4" aria-hidden />;
	return <Globe className="size-4" aria-hidden />;
}

function Name({ id }: { id: Channel }) {
	const t = useTranslations("journey.job");
	if (id === "linkedin") return "LinkedIn";
	if (id === "whatsapp") return "WhatsApp";
	return t("site");
}
