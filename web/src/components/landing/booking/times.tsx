import { useTranslations } from "next-intl";

import { ButtonLink } from "@/components/common/button";
import { Skeleton } from "@/components/common/skeleton";
import { bookingLink, CAL } from "@/components/landing/booking/cal";
import { type Loaded, type Place, useTag, utc } from "@/components/landing/booking/place";

/** The skeleton's rows, as many as fit before the list scrolls. */
const ROWS = ["one", "two", "three", "four", "five", "six"];

type Props = { loaded: Loaded; day: string | null; length: number; place: Place | null };

/** The chosen day's free times, each opening Cal.com to confirm it. */
export function Times(props: Props) {
	return (
		<div className="flex flex-col border-t border-hairline p-6 lg:border-s lg:border-t-0">
			<List {...props} />
		</div>
	);
}

function List({ loaded, day, length, place }: Props) {
	const t = useTranslations("booking");
	if (loaded.state === "failed") return <Elsewhere message={t("failed")} />;
	if (loaded.state === "loading" || !place) return <Placeholder />;
	if (!day) return <Elsewhere message={t("none")} />;

	return (
		<>
			<Title day={day} />
			<ul className="mt-4 flex max-h-96 flex-col gap-2 overflow-y-auto">
				{loaded.slots[day]?.map((slot) => (
					<Time key={slot} slot={slot} length={length} timeZone={place.timeZone} />
				))}
			</ul>
		</>
	);
}

function Placeholder() {
	return (
		<>
			<Skeleton className="h-6 w-24" />
			<div className="mt-4 flex flex-col gap-2">
				{ROWS.map((row) => (
					<Skeleton key={row} className="h-10 w-full rounded-md" />
				))}
			</div>
		</>
	);
}

/** Nothing to pick here, so book on Cal.com itself. */
function Elsewhere({ message }: { message: string }) {
	const t = useTranslations("booking");

	return (
		<div className="flex flex-col items-start gap-3">
			<p className="text-body-md text-body">{message}</p>
			<ButtonLink
				href={CAL.page}
				target="_blank"
				rel="noopener"
				variant="secondary"
				track="open-cal"
			>
				{t("open")}
			</ButtonLink>
		</div>
	);
}

/** The day as "السبت 10" or "Sat 10". */
function Title({ day }: { day: string }) {
	const tag = useTag();
	const date = utc(day);
	const weekday = new Intl.DateTimeFormat(tag, { weekday: "short", timeZone: "UTC" }).format(date);

	return (
		<h3 className="text-body-lg font-semibold text-ink">
			{weekday} <span className="font-normal text-mute">{date.getUTCDate()}</span>
		</h3>
	);
}

function Time({ slot, length, timeZone }: { slot: string; length: number; timeZone: string }) {
	const tag = useTag();
	const time = new Intl.DateTimeFormat(tag, { hour: "numeric", minute: "2-digit", timeZone });

	return (
		<li>
			<a
				href={bookingLink({ slot, length })}
				target="_blank"
				rel="noopener"
				data-track="pick-time"
				className="flex h-10 items-center justify-center rounded-md border border-hairline text-label-sm text-ink transition-colors hover:border-ink"
			>
				{time.format(new Date(slot))}
			</a>
		</li>
	);
}
