import { route } from "@xhire/common";
import { getTranslations } from "next-intl/server";

import { ButtonLink } from "@/components/common/button";
import { Heading } from "@/components/landing/heading";
import { Batches } from "@/components/landing/invite/batches";
import { Envelope } from "@/components/landing/invite/envelope";
import { Panel } from "@/components/landing/invite/panel";
import { Queue } from "@/components/landing/invite/queue";

/**
 * DESIGN.md's cta-band, a full screen of its own: the invite-only trial, told in three isometric
 * illustrations (join the waitlist, we open in batches, the invite arrives), and the waitlist
 * itself.
 */
export async function Closing() {
	const [t, home] = await Promise.all([getTranslations("closing"), getTranslations("home")]);

	return (
		<section
			id="closing"
			className="flex min-h-svh flex-col items-center justify-center gap-12 border-t border-hairline py-24"
		>
			<Heading title={t("title")} description={t("description")} />
			<div className="grid w-full max-w-6xl border-y border-hairline sm:grid-cols-3">
				<Panel label={t("steps.queue")}>
					<Queue />
				</Panel>
				<Panel label={t("steps.batches")}>
					<Batches />
				</Panel>
				<Panel label={t("steps.invite")}>
					<Envelope />
				</Panel>
			</div>
			<ButtonLink href={route("waitlist")} size="lg" track="join-waitlist">
				{home("cta")}
			</ButtonLink>
		</section>
	);
}
