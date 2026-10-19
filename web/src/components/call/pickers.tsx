"use client";

import { useMediaDeviceSelect } from "@livekit/components-react";
import type { LocalAudioTrack, LocalVideoTrack, Room } from "livekit-client";
import { type LucideIcon, Mic, Video, Volume2 } from "lucide-react";
import { useTranslations } from "next-intl";

import type { Tracks } from "@/components/call/devices";
import { Select } from "@/components/common/select";

/** The camera and mic pickers switch the preview's tracks; the speaker's sets the room's output. */
export function Pickers({ tracks, room }: { tracks: Tracks; room: Room }) {
	const t = useTranslations("call.lobby");
	return (
		<div className="grid gap-2 sm:grid-cols-3">
			<Picker
				kind="videoinput"
				track={tracks.camera}
				icon={Video}
				label={t("camera")}
				id="pick-camera"
			/>
			<Picker
				kind="audioinput"
				track={tracks.microphone}
				icon={Mic}
				label={t("microphone")}
				id="pick-microphone"
			/>
			<Picker
				kind="audiooutput"
				room={room}
				icon={Volume2}
				label={t("speaker")}
				id="pick-speaker"
			/>
		</div>
	);
}

/** The devices of one kind; hidden when the browser lists none. */
function Picker({
	kind,
	track,
	room,
	icon,
	label,
	id,
}: {
	kind: MediaDeviceKind;
	track?: LocalAudioTrack | LocalVideoTrack;
	room?: Room;
	icon: LucideIcon;
	label: string;
	id: string;
}) {
	const { devices, activeDeviceId, setActiveMediaDevice } = useMediaDeviceSelect({
		kind,
		track,
		room,
	});
	if (devices.length === 0) return null;
	const options = devices.map((device) => ({ value: device.deviceId, label: device.label, icon }));
	return (
		<Select
			value={inUse(activeDeviceId, track, devices)}
			options={options}
			aria-label={label}
			track={id}
			fit
			onChange={(picked) => {
				if (picked !== null) void setActiveMediaDevice(picked);
			}}
		/>
	);
}

/**
 * The listed device in use. LiveKit says "default" until a pick, which names no camera and, in
 * Firefox, no speaker; the first listed is then the system's default.
 */
function inUse(
	active: string,
	track: LocalAudioTrack | LocalVideoTrack | undefined,
	devices: MediaDeviceInfo[],
): string | null {
	const device = track?.mediaStreamTrack.getSettings().deviceId ?? active;
	if (devices.some(({ deviceId }) => deviceId === device)) return device;
	return devices.at(0)?.deviceId ?? null;
}
