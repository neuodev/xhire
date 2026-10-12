import { Clock, Globe, Video } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import type { Event } from "@/components/landing/booking/cal";
import type { Place } from "@/components/landing/booking/place";

type Props = { event: Event; length: number; onLength(length: number): void; place: Place | null };

/** Who the call is with, its length, where it happens and the time zone its times are in. */
export function Host({ event, length, onLength, place }: Props) {
	const t = useTranslations("booking");

	return (
		<div className="flex flex-col gap-4 border-b border-hairline p-6 lg:border-e lg:border-b-0">
			<div className="flex items-center gap-3">
				<Avatar src={event.host.avatar} />
				<span className="text-label-sm text-ink">{event.host.name}</span>
			</div>
			<Detail icon={<Clock className="size-4" aria-hidden />}>
				<Lengths lengths={event.lengths} length={length} onLength={onLength} />
				{t("minutes")}
			</Detail>
			<Detail icon={<Video className="size-4" aria-hidden />}>Google Meet</Detail>
			<Zone place={place} />
		</div>
	);
}

function Avatar({ src }: { src: string | null }) {
	if (!src) return null;
	// biome-ignore lint/performance/noImgElement: a 32px avatar gains nothing from next/image.
	return <img src={src} alt="" className="size-8 rounded-full" />;
}

function Detail({ icon, children }: { icon: ReactNode; children: ReactNode }) {
	return (
		<div className="flex items-center gap-2.5 text-body-md text-body">
			<span className="text-mute">{icon}</span>
			{children}
		</div>
	);
}

function Zone({ place }: { place: Place | null }) {
	if (!place) return null;
	return (
		<Detail icon={<Globe className="size-4" aria-hidden />}>
			<span dir="ltr">{place.timeZone}</span>
		</Detail>
	);
}

/** The call's length in minutes, as a segmented switch: 15 | 30 | 60. */
function Lengths({
	lengths,
	length,
	onLength,
}: Omit<Props, "event" | "place"> & { lengths: number[] }) {
	const t = useTranslations("booking");

	return (
		<fieldset className="flex rounded-md border border-hairline p-0.5">
			<legend className="sr-only">{t("lengths")}</legend>
			{lengths.map((minutes) => (
				<button
					key={minutes}
					type="button"
					aria-pressed={minutes === length}
					data-track={`length-${minutes}`}
					onClick={() => onLength(minutes)}
					className="rounded-sm px-2.5 py-1 font-mono text-body-sm text-body hover:text-ink aria-pressed:bg-hairline-soft aria-pressed:text-ink"
				>
					{minutes}
				</button>
			))}
		</fieldset>
	);
}
