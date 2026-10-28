import { route } from "@xhire/common";
import { Play } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { ButtonLink } from "@/components/common/button";
import { Lines } from "@/components/landing/lines";
import { Mesh } from "@/components/landing/mesh";

/**
 * The promise and the two ways in: join the waitlist, or watch the video first. The mesh
 * behind it is the video's end card, so the page opens where the video ends. The slogan is
 * bold (700), a step above the type scale's 600, so the page's first line carries it.
 */
export async function Hero() {
	const t = await getTranslations("home");

	return (
		<section
			id="hero"
			className="relative isolate flex flex-col items-center overflow-hidden px-6 pt-24 pb-20 text-center sm:pt-28"
		>
			<Mesh className="inset-x-0 top-10 mx-auto h-[520px] max-w-[1100px]" />
			<h1 className="max-w-4xl text-display-xl leading-[1.2] font-bold text-ink sm:text-[60px] sm:leading-[1.15]">
				<Lines message="slogan" />
			</h1>
			<p className="mt-6 max-w-2xl text-body-lg text-body sm:text-lg">
				<Lines message="tagline" />
			</p>
			<div className="mt-9 flex flex-wrap justify-center gap-3">
				<ButtonLink href={route("waitlist")} size="lg" track="join-waitlist">
					{t("cta")}
				</ButtonLink>
				<ButtonLink
					href="#video"
					variant="secondary"
					size="lg"
					className="ps-1.5"
					track="watch-video"
				>
					<span className="grid size-8 place-items-center rounded-full bg-primary text-on-primary">
						<Play className="size-3.5 fill-current" aria-hidden />
					</span>
					{t("watch")}
				</ButtonLink>
			</div>
		</section>
	);
}
