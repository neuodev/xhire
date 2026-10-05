import { existsSync } from "node:fs";
import { z } from "zod";

// Locally the settings come from agents/.env (see .env.example); on the VPS they are real
// environment variables. loadEnvFile never overwrites a variable that is already set, so a
// real environment variable wins over the file.
const ENV_FILE = new URL("../.env", import.meta.url);
if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);

export const config = z
	.strictObject({
		livekitUrl: z.url({ protocol: /^wss?$/ }),
		livekitApiKey: z.string().min(1),
		livekitApiSecret: z.string().min(1),
		anthropicApiKey: z.string().min(1),
	})
	.parse({
		livekitUrl: process.env.LIVEKIT_URL,
		livekitApiKey: process.env.LIVEKIT_API_KEY,
		livekitApiSecret: process.env.LIVEKIT_API_SECRET,
		anthropicApiKey: process.env.ANTHROPIC_API_KEY,
	});

const SpeechSchema = z.strictObject({
	// Deepgram Nova-3 Arabic: speech-to-text.
	deepgramApiKey: z.string().min(1),
	// ElevenLabs Flash: text-to-speech, in this voice.
	elevenApiKey: z.string().min(1),
	elevenVoiceId: z.string().min(1),
});

export type Speech = z.infer<typeof SpeechSchema>;

// Voice is all or nothing: with none of its keys set the agent is text only, so local
// development needs no paid keys; a partial set is a mistake, and fails here.
function readSpeech(): Speech | null {
	const values = {
		deepgramApiKey: process.env.DEEPGRAM_API_KEY,
		elevenApiKey: process.env.ELEVEN_API_KEY,
		elevenVoiceId: process.env.ELEVEN_VOICE_ID,
	};
	if (Object.values(values).every((value) => value === undefined || value === "")) return null;
	return SpeechSchema.parse(values);
}

export const speech = readSpeech();
