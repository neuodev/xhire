import { route } from "@xhire/common";
import { ArrowRight, Play } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { ButtonLink } from "@/components/common/button";
import { VIDEO } from "@/components/landing/assets";
import { Mesh } from "@/components/landing/mesh";
import { DISCOUNT_LABEL } from "@/components/landing/prices";
import { Discount } from "@/components/landing/tags";

// The promise, the waitlist discount above it, and the two ways in: join, or watch the video
// first. The mesh behind it is the video's end card, so the page opens where the video ends.
export async function Hero() {
	const t = await getTranslations("home");

	return (
		<section className="relative isolate flex flex-col items-center overflow-hidden px-6 pt-24 pb-20 text-center sm:pt-28">
			<Mesh className="inset-x-0 top-10 mx-auto h-[520px] max-w-[1100px]" />
			<a
				href="#pricing"
				className="flex h-9 items-center gap-2.5 rounded-pill border border-hairline bg-canvas-elevated/80 ps-1.5 pe-3.5 text-body-md text-body shadow-whisper backdrop-blur hover:text-ink"
			>
				<Discount />
				{t("announce", { discount: DISCOUNT_LABEL })}
				<ArrowRight className="size-3.5 text-mute rtl:-scale-x-100" aria-hidden />
			</a>
			<h1 className="mt-7 max-w-4xl text-display-xl leading-[1.2] text-ink sm:text-[60px] sm:leading-[1.15]">
				{t("slogan")}
			</h1>
			<p className="mt-6 max-w-2xl text-body-lg text-body sm:text-lg">{t("tagline")}</p>
			<div className="mt-9 flex flex-wrap justify-center gap-3">
				<ButtonLink href={route("signUp")} size="lg">
					{t("cta")}
				</ButtonLink>
				<ButtonLink href="#video" variant="secondary" size="lg" className="ps-1.5">
					<span className="grid size-8 place-items-center rounded-full bg-primary text-on-primary">
						<Play className="size-3.5 fill-current" aria-hidden />
					</span>
					{t("watch")}
					<span className="font-mono text-body-md text-mute">{VIDEO.length}</span>
				</ButtonLink>
			</div>
		</section>
	);
}
