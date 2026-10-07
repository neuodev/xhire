import { route } from "@xhire/common";
import { getTranslations } from "next-intl/server";

import { ButtonLink } from "@/components/common/button";
import { DISCOUNT_LABEL } from "@/components/landing/prices";

// DESIGN.md's cta-band: the promise once more, with the waitlist and its discount.
export async function Closing() {
	const t = await getTranslations();

	return (
		<section className="flex flex-col items-center gap-3 border-t border-hairline px-6 py-24 text-center">
			<h2 className="text-heading-lg text-ink sm:text-[44px] sm:leading-[1.25]">
				{t("home.slogan")}
			</h2>
			<p className="text-body-lg text-body">
				{t("closing.description", { discount: DISCOUNT_LABEL })}
			</p>
			<ButtonLink href={route("signUp")} size="lg" className="mt-5">
				{t("home.cta")}
			</ButtonLink>
		</section>
	);
}
