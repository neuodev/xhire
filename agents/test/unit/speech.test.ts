import type { Tokens } from "@xhire/common";
import { describe, expect, it, vi } from "vitest";

import { buildGeminiSpeech } from "@/speech";

/** One chunk of Google's answer: 2,400 bytes of silence, 50 ms at 24 kHz, and the tokens so far. */
function formatChunk(output: number): string {
	const audio = Buffer.alloc(2_400).toString("base64");
	const candidates = [
		{ content: { parts: [{ inlineData: { mimeType: "audio/l16;rate=24000", data: audio } }] } },
	];
	const usageMetadata = { promptTokenCount: 28, candidatesTokenCount: output };
	return `data: ${JSON.stringify({ candidates, usageMetadata })}\n\n`;
}

/** Answers every request of Google's client with these chunks, and keeps what it was sent. */
function stubGoogleAnswers(chunks: readonly string[]) {
	const fake = vi.fn(async (_url: string, _init: RequestInit) => new Response(chunks.join("")));
	vi.stubGlobal("fetch", fake);
	return fake;
}

/** What Google's client sent on its first request. */
function readSentBody(fake: ReturnType<typeof stubGoogleAnswers>): string {
	const call = fake.mock.calls.at(0);
	if (call === undefined) throw new Error("Google's client sent nothing");
	const [, init] = call;
	return String(init.body);
}

/** A sentence spoken to its end, by a model reporting to `report`. */
async function speak(locale: "ar" | "en", report: (tokens: Tokens) => void) {
	const speech = buildGeminiSpeech({
		model: "gemini-3.8-flash-tts",
		key: "key-1",
		locale,
		report,
	});
	const frames = [];
	for await (const frame of speech.synthesize("أهلا بيك")) frames.push(frame);
	return frames;
}

describe("buildGeminiSpeech", () => {
	it("speaks through the plugin, and reports the last total of what the request used", async () => {
		stubGoogleAnswers([formatChunk(1), formatChunk(147)]);
		const report = vi.fn<(tokens: Tokens) => void>();

		const frames = await speak("ar", report);

		expect(frames.length).toBeGreaterThan(0);
		expect(report).toHaveBeenCalledOnce();
		expect(report).toHaveBeenCalledWith({
			inputTokens: 28,
			outputTokens: 147,
			cacheWriteTokens: 0,
			cacheReadTokens: 0,
		});
	});

	it("asks for an Egyptian accent in an Arabic call, apart from the words", async () => {
		const fake = stubGoogleAnswers([formatChunk(1)]);

		await speak("ar", vi.fn());

		expect(readSentBody(fake)).toContain("Egyptian Arabic accent");
		expect(readSentBody(fake)).toContain("Puck");
	});

	it("sends each request to Vertex AI, under our project, on its key", async () => {
		const fake = stubGoogleAnswers([formatChunk(1)]);

		await speak("ar", vi.fn());

		const call = fake.mock.calls.at(0);
		if (call === undefined) throw new Error("Google's client sent nothing");
		const [url, init] = call;
		expect(String(url)).toContain(
			"aiplatform.googleapis.com/v1beta1/projects/xhire-511113/locations/global/publishers/google/models/gemini-3.8-flash-tts:streamGenerateContent",
		);
		expect(new Headers(init.headers).get("x-goog-api-key")).toBe("key-1");
	});

	it("asks for no accent in an English call", async () => {
		const fake = stubGoogleAnswers([formatChunk(1)]);

		await speak("en", vi.fn());

		expect(readSentBody(fake)).not.toContain("accent");
	});
});
