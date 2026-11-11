import * as google from "@livekit/agents-plugin-google";
import { geminiVoiceName, type Locale, type Tokens } from "@xhire/common";

import { meterSpeech } from "@/meter";
import { buildVertexClient } from "@/vertex";

/**
 * Google's Gemini text-to-speech, through LiveKit's Google plugin, metered: Google bills it in tokens,
 * which it reports on the response, and which the plugin drops. LiveKit sends it one sentence at a
 * time, as the plugin does not stream its input, so each sentence is a request and a row of usage.
 */

/** The models, as Vertex AI and the Gemini API both name them. */
type GeminiSpeechModel = "gemini-3.8-flash-tts" | "gemini-3.8-flash-lite-tts";

/** The voice a call speaks in: the Gemini Live models' default (voice.ts), and male. */
const VOICE = geminiVoiceName("puck");

/**
 * How it is told to speak, which it takes apart from the words and does not read aloud: it reads the
 * accent from this, not the words. An English call needs none.
 */
const STYLE_BY_LOCALE: Record<Locale, string | undefined> = {
	ar: "Egyptian Arabic accent",
	en: undefined,
};

/**
 * A model that speaks a call's replies on Vertex AI (vertex.ts), reporting what each request used. The
 * plugin builds each request, and our own Vertex client sends it, in place of the one method of the
 * plugin's client that the plugin calls: the plugin takes no client and no fetch, and on Vertex it
 * drops the API key for Google Cloud's own sign-in, which the agent has none of. So the plugin is
 * made as for the Gemini API, which only wants a key there, and its requests never go out on it.
 */
export function buildGeminiSpeech({
	model,
	key,
	locale,
	report,
}: {
	model: GeminiSpeechModel;
	/** Our Vertex AI key (config.vertex). */
	key: string;
	locale: Locale;
	report: (tokens: Tokens) => void;
}): google.beta.TTS {
	const speech = new google.beta.TTS({
		model,
		apiKey: key,
		voiceName: VOICE,
		instructions: STYLE_BY_LOCALE[locale],
	});
	const vertex = buildVertexClient(key);
	speech.client.models.generateContentStream = async (params) =>
		meterSpeech(await vertex.models.generateContentStream(params), report);
	return speech;
}
