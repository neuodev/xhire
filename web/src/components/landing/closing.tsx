import { route } from "@xhire/common";
import { getTranslations } from "next-intl/server";

import { ButtonLink } from "@/components/common/button";
import { Discount } from "@/components/landing/tags";

/** DESIGN.md's cta-band: the promise once more, and the waitlist with its discount on the button. */
export async function Closing() {
	const t = await getTranslations("home");

	return (
		<section
			id="closing"
			className="flex flex-col items-center gap-8 border-t border-hairline px-6 py-24 text-center"
		>
			<h2 className="text-heading-lg text-ink sm:text-[44px] sm:leading-[1.25]">{t("slogan")}</h2>
			<ButtonLink href={route("signUp")} size="lg" className="pe-2" track="join-waitlist">
				{t("cta")}
				<Discount inverted />
			</ButtonLink>
		</section>
	);
}
