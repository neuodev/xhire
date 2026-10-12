import { getTranslations } from "next-intl/server";

import { ButtonLink } from "@/components/common/button";
import { Booker } from "@/components/landing/booking/booker";
import { CAL, getEvent } from "@/components/landing/booking/cal";
import { Heading } from "@/components/landing/heading";

/** The page's last section: book a demo on the team's Cal.com calendar, in our own booker. */
export async function Booking() {
	const t = await getTranslations("booking");

	return (
		<section
			id="demo"
			className="flex scroll-mt-16 flex-col gap-10 border-t border-hairline px-6 py-24"
		>
			<Heading eyebrow={t("eyebrow")} title={t("title")} />
			<Calendar />
		</section>
	);
}

/** The booker, or when Cal.com can't be reached, a way to book there directly. */
async function Calendar() {
	const t = await getTranslations("booking");
	const event = await getEvent();
	if (event) return <Booker event={event} />;

	return (
		<ButtonLink
			href={CAL.page}
			target="_blank"
			rel="noopener"
			size="lg"
			track="open-cal"
			className="self-center"
		>
			{t("open")}
		</ButtonLink>
	);
}
