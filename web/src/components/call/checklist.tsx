"use client";

import { Check, type LucideIcon, Mic, Video, Volume2 } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import type { Voice } from "@/components/call/checks";
import { Button } from "@/components/common/button";

/**
 * The lobby's checks: the camera passes once it plays, the mic gates joining, and the speaker is
 * a test the candidate hears. `voice` is null while the devices open, so neither passes yet.
 * `children` are the checks this call adds (CheckItem).
 */
export function Checklist({
	voice,
	play,
	children,
}: {
	voice: Voice | null;
	play: () => void;
	children?: ReactNode;
}) {
	const t = useTranslations("call.lobby");
	const heard = voice?.heard === true;
	return (
		<ul
			aria-live="polite"
			className="w-full divide-y divide-hairline rounded-md border border-hairline bg-canvas-elevated"
		>
			<CheckItem
				icon={Video}
				label={t("camera")}
				hint={voice ? t("cameraOn") : t("cameraStarting")}
				done={voice !== null}
			/>
			<CheckItem
				icon={Mic}
				label={t("microphone")}
				hint={heard ? t("heard") : t("speak")}
				done={heard}
			>
				<Wake voice={voice} />
			</CheckItem>
			<CheckItem icon={Volume2} label={t("speaker")} hint={t("listen")} done={false}>
				<Button variant="secondary" track="test-speaker" onClick={play}>
					{t("play")}
				</Button>
			</CheckItem>
			{children}
		</ul>
	);
}

/** Starts the mic's meter, which the browser holds until the page is clicked. */
function Wake({ voice }: { voice: Voice | null }) {
	const t = useTranslations("call.lobby");
	if (!voice?.wake) return null;
	return (
		<Button variant="secondary" track="test-microphone" onClick={voice.wake}>
			{t("test")}
		</Button>
	);
}

/** One check: its status, its device, what to do or what passed, and any control it needs. */
export function CheckItem({
	icon,
	label,
	hint,
	done,
	children,
}: {
	icon: LucideIcon;
	label: string;
	hint: string;
	done: boolean;
	children?: ReactNode;
}) {
	return (
		<li className="flex items-center gap-3 px-4 py-3">
			<Status icon={icon} done={done} />
			<div className="min-w-0 flex-1">
				<p className="text-label-sm text-ink">{label}</p>
				<p className="text-body-sm text-body">{hint}</p>
			</div>
			{children}
		</li>
	);
}

/** A tick once the check passes; until then the device's icon in a dashed circle. */
function Status({ icon: Icon, done }: { icon: LucideIcon; done: boolean }) {
	if (done)
		return (
			<span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-on-primary">
				<Check className="size-4" aria-hidden />
			</span>
		);
	return (
		<span className="grid size-7 shrink-0 place-items-center rounded-full border border-faint border-dashed text-mute">
			<Icon className="size-4" aria-hidden />
		</span>
	);
}
