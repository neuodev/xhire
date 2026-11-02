"use client";

import { useTrackToggle } from "@livekit/components-react";
import { Track } from "livekit-client";
import {
	Captions as CaptionsIcon,
	CaptionsOff,
	type LucideIcon,
	Mic,
	MicOff,
	PhoneOff,
	Video,
	VideoOff,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import type { ClockReading } from "@/components/call/clock";
import { RecordingBadge } from "@/components/call/recording";
import { Timer } from "@/components/call/timer";
import { Button } from "@/components/common/button";
import { ConfirmDialog } from "@/components/common/confirm";

/**
 * The time left, that the call is being recorded and its title, as a meeting shows them at its
 * corner, and a floating dock of its controls: mic, camera, captions, leave. Leaving asks first
 * (ConfirmDialog), then `leave`s for the application's page. A mic that fails to turn on goes to
 * `onMicError`.
 */
export function Controls({
	title,
	clock,
	leave,
	captions,
	toggleCaptions,
	onMicError,
}: {
	title: string;
	clock: ClockReading | null;
	leave: () => void;
	captions: boolean;
	toggleCaptions: () => void;
	onMicError: (error: Error) => void;
}) {
	const t = useTranslations("call");
	const [confirming, setConfirming] = useState(false);
	return (
		<footer className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
			<div className="flex min-w-0 items-center gap-2">
				<Timer clock={clock} />
				<RecordingBadge />
				<p className="hidden truncate text-label-sm text-body sm:block">{title}</p>
			</div>
			<div className="col-start-2 flex items-center gap-3 rounded-pill border border-hairline bg-canvas-elevated p-2 shadow-float">
				<DeviceToggle
					source={Track.Source.Microphone}
					icons={{ on: Mic, off: MicOff }}
					labels={{ on: t("micOff"), off: t("micOn") }}
					track="toggle-microphone"
					onError={onMicError}
				/>
				<DeviceToggle
					source={Track.Source.Camera}
					icons={{ on: Video, off: VideoOff }}
					labels={{ on: t("cameraOff"), off: t("cameraOn") }}
					track="toggle-camera"
				/>
				<Toggle
					on={captions}
					onToggle={toggleCaptions}
					icons={{ on: CaptionsIcon, off: CaptionsOff }}
					labels={{ on: t("captionsOff"), off: t("captionsOn") }}
					track="toggle-captions"
				/>
				<Button
					variant="danger"
					size="icon-lg"
					track="leave-call"
					aria-label={t("leave")}
					title={t("leave")}
					onClick={() => setConfirming(true)}
				>
					<PhoneOff className="size-5" aria-hidden />
				</Button>
			</div>
			<LeaveConfirm open={confirming} leave={leave} onClose={() => setConfirming(false)} />
		</footer>
	);
}

/**
 * Asks before leaving the call: confirmed, it stays busy while the page goes to the application,
 * which ends the call as it unmounts (call.tsx).
 */
function LeaveConfirm({
	open,
	leave,
	onClose,
}: {
	open: boolean;
	leave: () => void;
	onClose: () => void;
}) {
	const t = useTranslations("call.leaveConfirm");
	const call = useTranslations("call");
	return (
		<ConfirmDialog
			open={open}
			title={t("title")}
			description={t("description")}
			action={call("leave")}
			danger
			track="leave-call"
			onConfirm={async () => {
				leave();
				return true;
			}}
			onClose={onClose}
		/>
	);
}

/** A control's on and off look. Labels name the action: an "on" label turns it off. */
type ToggleProps = {
	icons: { on: LucideIcon; off: LucideIcon };
	labels: { on: string; off: string };
	track: string;
};

/** Turns the microphone or camera on and off; red while off. */
function DeviceToggle({
	source,
	onError,
	...props
}: ToggleProps & {
	source: Track.Source.Microphone | Track.Source.Camera;
	onError?: (error: Error) => void;
}) {
	const { enabled, pending, toggle } = useTrackToggle({ source, onDeviceError: onError });
	return <Toggle {...props} on={enabled} pending={pending} alarm onToggle={() => toggle()} />;
}

/** A round on/off button. `alarm` turns it red while off, for a device the call needs. */
function Toggle({
	on,
	onToggle,
	pending = false,
	alarm = false,
	icons,
	labels,
	track,
}: ToggleProps & { on: boolean; onToggle: () => void; pending?: boolean; alarm?: boolean }) {
	const Icon = on ? icons.on : icons.off;
	const label = on ? labels.on : labels.off;
	const variant = !on && alarm ? "danger" : "secondary";
	return (
		<Button
			variant={variant}
			size="icon-lg"
			track={track}
			aria-label={label}
			title={label}
			disabled={pending}
			onClick={onToggle}
		>
			<Icon className="size-5" aria-hidden />
		</Button>
	);
}
