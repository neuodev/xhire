"use client";

/**
 * The call's controls: its mic, camera, captions and leave buttons, in a floating dock under the
 * screening's stage (Controls) or small in the technical call's pane header (CallButtons).
 */

import { SCREENING_MINUTES, safe } from "@xhire/common";
import { cva, type VariantProps } from "class-variance-authority";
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
import { ConnectionSignal } from "@/components/call/connection";
import { useLive } from "@/components/call/live";
import { RecordingBadge } from "@/components/call/recording";
import { Timer } from "@/components/call/timer";
import { Button } from "@/components/common/button";
import { ConfirmDialog } from "@/components/common/confirm";
import { Tooltip } from "@/components/common/tooltip";

/**
 * What the call's buttons act on. Leaving asks first (ConfirmDialog), then `leave`s for the
 * application's page. A mic that fails to turn on goes to `onMicError`.
 */
export type CallButtonsProps = {
	leave: () => void;
	captions: boolean;
	toggleCaptions: () => void;
	onMicError: (error: Error) => void;
};

/** A button's icon by the button's size: 20px in the dock, 16px in a pane's header. */
const glyph = cva("", { variants: { size: { "icon-lg": "size-5", icon: "size-4" } } });

/** A button size the call's buttons take. */
type Size = NonNullable<VariantProps<typeof glyph>["size"]>;

/**
 * The buttons' fill while not red, by their size: secondary in the dock, ghost in a pane's header,
 * as DESIGN.md's panel controls.
 */
const VARIANT_BY_SIZE = { "icon-lg": "secondary", icon: "ghost" } as const satisfies Record<
	Size,
	string
>;

/**
 * The time left, the user's connection, that the call is being recorded and its title, as a
 * meeting shows them at its corner, and a floating dock of its buttons.
 */
export function Controls({
	title,
	clock,
	...buttons
}: { title: string; clock: ClockReading | null } & CallButtonsProps) {
	return (
		<footer className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
			<div className="flex min-w-0 items-center gap-2">
				<Timer clock={clock} minutes={SCREENING_MINUTES} digits={false} />
				<ConnectionSignal />
				<RecordingBadge />
				<p className="hidden truncate text-label-sm text-body sm:block">{title}</p>
			</div>
			<div className="col-start-2 flex items-center gap-3 rounded-pill border border-hairline bg-canvas-elevated p-2 shadow-float">
				<CallButtons size="icon-lg" {...buttons} />
			</div>
		</footer>
	);
}

/** The call's buttons, at `size`: mic, camera, captions, leave. */
export function CallButtons({
	size,
	leave,
	captions,
	toggleCaptions,
	onMicError,
}: { size: Size } & CallButtonsProps) {
	const t = useTranslations("call");
	const [confirming, setConfirming] = useState(false);
	return (
		<>
			<DeviceToggle
				device="microphone"
				icons={{ on: Mic, off: MicOff }}
				labels={{ on: t("micOff"), off: t("micOn") }}
				track="toggle-microphone"
				size={size}
				onError={onMicError}
			/>
			<DeviceToggle
				device="camera"
				icons={{ on: Video, off: VideoOff }}
				labels={{ on: t("cameraOff"), off: t("cameraOn") }}
				track="toggle-camera"
				size={size}
			/>
			<Toggle
				on={captions}
				onToggle={toggleCaptions}
				icons={{ on: CaptionsIcon, off: CaptionsOff }}
				labels={{ on: t("captionsOff"), off: t("captionsOn") }}
				track="toggle-captions"
				size={size}
			/>
			<Tooltip content={t("leave")}>
				<Button
					variant="danger"
					size={size}
					track="leave-call"
					aria-label={t("leave")}
					onClick={() => setConfirming(true)}
				>
					<PhoneOff className={glyph({ size })} aria-hidden />
				</Button>
			</Tooltip>
			<LeaveConfirm open={confirming} leave={leave} onClose={() => setConfirming(false)} />
		</>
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
	size: Size;
};

/**
 * Turns the microphone or camera on and off, as the call has it (live.tsx); red while off. A
 * toggle that fails goes to `onError`; with none, it is thrown, as LiveKit's own toggle throws it.
 */
function DeviceToggle({
	device,
	onError,
	...props
}: ToggleProps & {
	device: "microphone" | "camera";
	onError?: (error: Error) => void;
}) {
	const state = useLive("candidate")[device];

	/** Toggles the device, handing a failure to `onError`. */
	async function toggle() {
		const toggled = await safe(state.toggle());
		if (!toggled.errored()) return;
		if (onError === undefined) throw toggled.error();
		onError(toggled.error());
	}

	return (
		<Toggle {...props} on={state.on} pending={state.pending} alarm onToggle={() => void toggle()} />
	);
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
	size,
}: ToggleProps & { on: boolean; onToggle: () => void; pending?: boolean; alarm?: boolean }) {
	const Icon = on ? icons.on : icons.off;
	const label = on ? labels.on : labels.off;
	const variant = !on && alarm ? "danger" : VARIANT_BY_SIZE[size];
	return (
		<Tooltip content={label}>
			<Button
				variant={variant}
				size={size}
				track={track}
				aria-label={label}
				disabled={pending}
				onClick={onToggle}
			>
				<Icon className={glyph({ size })} aria-hidden />
			</Button>
		</Tooltip>
	);
}
