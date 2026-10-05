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

// Our Cloudflare AI Gateway (src/gateway.ts), which speech goes through.
const GatewaySchema = z.strictObject({
	accountId: z.string().min(1),
	id: z.string().min(1),
	token: z.string().min(1),
});

export type Gateway = z.infer<typeof GatewaySchema>;

const SpeechSchema = z.strictObject({
	gateway: GatewaySchema,
	// Deepgram Nova-3 Arabic: speech-to-text.
	deepgramApiKey: z.string().min(1),
	// ElevenLabs Flash: text-to-speech, in this voice.
	elevenApiKey: z.string().min(1),
	elevenVoiceId: z.string().min(1),
});

export type Speech = z.infer<typeof SpeechSchema>;

// Voice is all or nothing: with none of its settings the agent is text only, so local
// development needs no paid keys; a partial set is a mistake, and fails here.
function readSpeech(): Speech | null {
	const values = {
		CLOUDFLARE_ACCOUNT_ID: process.env.CLOUDFLARE_ACCOUNT_ID,
		AI_GATEWAY_ID: process.env.AI_GATEWAY_ID,
		AI_GATEWAY_TOKEN: process.env.AI_GATEWAY_TOKEN,
		DEEPGRAM_API_KEY: process.env.DEEPGRAM_API_KEY,
		ELEVEN_API_KEY: process.env.ELEVEN_API_KEY,
		ELEVEN_VOICE_ID: process.env.ELEVEN_VOICE_ID,
	};
	if (Object.values(values).every((value) => value === undefined || value === "")) return null;
	return SpeechSchema.parse({
		gateway: {
			accountId: values.CLOUDFLARE_ACCOUNT_ID,
			id: values.AI_GATEWAY_ID,
			token: values.AI_GATEWAY_TOKEN,
		},
		deepgramApiKey: values.DEEPGRAM_API_KEY,
		elevenApiKey: values.ELEVEN_API_KEY,
		elevenVoiceId: values.ELEVEN_VOICE_ID,
	});
}

export const speech = readSpeech();
