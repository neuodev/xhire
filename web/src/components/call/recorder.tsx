"use client";

/**
 * A development command to record the user's mic as the call sends it: the very track LiveKit
 * publishes, after the browser's echo cancellation and gain control, so a muffled voice in a
 * recording can be traced to the browser or to what comes after it. Chosen again, it stops and
 * downloads the file (`mic-2026-10-31T12-02-29.711Z.webm`). While it records, a pill at the top
 * of the screen says so and stops it. The palette lists it only in development, while a mic is
 * live.
 */

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Button } from "@/components/common/button";
import { useCommand } from "@/components/dev/commands";

/** Opus's top bitrate, in bits per second, so the file adds no loss of its own. */
const BITRATE = 510_000;

/** The file's container and codec, which Chrome records natively. */
const MIME = "audio/webm;codecs=opus";

/** The palette's mic recording, for `microphone` while there is one. */
export function Recorder({ microphone }: { microphone: MediaStreamTrack | undefined }) {
	if (microphone === undefined) return null;
	return <Toggle microphone={microphone} />;
}

/**
 * One command that starts a recording, then stops it. The recording also stops, and downloads,
 * when its track ends (a switch to another mic) or the screen goes (joining the call from the
 * lobby), so nothing recorded is lost.
 */
function Toggle({ microphone }: { microphone: MediaStreamTrack }) {
	const t = useTranslations("commands");
	const [recorder, setRecorder] = useState<MediaRecorder | null>(null);
	useEffect(() => () => stop(recorder), [recorder]);

	/** Records `microphone` until stopped, then downloads it and clears the recorder. */
	function start() {
		console.info(`recording the mic "${microphone.label}"`, microphone.getSettings());
		const next = new MediaRecorder(new MediaStream([microphone]), {
			mimeType: MIME,
			audioBitsPerSecond: BITRATE,
		});
		const chunks: Blob[] = [];
		next.addEventListener("dataavailable", (event) => chunks.push(event.data));
		next.addEventListener("stop", () => {
			download(new Blob(chunks, { type: MIME }));
			setRecorder(null);
		});
		next.start();
		setRecorder(next);
	}

	useCommand({
		id: "record-microphone",
		section: "interview",
		label: recorder === null ? t("recordMicrophone") : t("stopRecordingMicrophone"),
		run: () => (recorder === null ? start() : stop(recorder)),
	});
	return <Indicator recorder={recorder} />;
}

/**
 * A pill at the top of the screen for as long as the mic records, so no one records without
 * knowing: a pulsing red dot, what it records, and Stop, which stops and downloads it as the
 * command does.
 */
function Indicator({ recorder }: { recorder: MediaRecorder | null }) {
	const t = useTranslations("commands");
	if (recorder === null) return null;
	return (
		<Button
			variant="secondary"
			track="stop-recording-microphone"
			onClick={() => stop(recorder)}
			className="fixed inset-x-0 top-4 z-50 mx-auto w-fit"
		>
			<span
				aria-hidden
				className="size-2 animate-pulse rounded-full bg-error motion-reduce:animate-none"
			/>
			<span role="status">{t("recordingMicrophone")}</span>
			<span className="text-mute">{t("stop")}</span>
		</Button>
	);
}

/** Stops `recorder` if it still records; one already stopped, or none, is left alone. */
function stop(recorder: MediaRecorder | null): void {
	if (recorder?.state === "recording") recorder.stop();
}

/** Saves `blob` as a file named for when it was saved, then frees its URL once the save starts. */
function download(blob: Blob): void {
	const url = URL.createObjectURL(blob);
	const link = document.createElement("a");
	link.href = url;
	link.download = `mic-${new Date().toISOString().replaceAll(":", "-")}.webm`;
	link.click();
	setTimeout(() => URL.revokeObjectURL(url));
}
