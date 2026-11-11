import { GoogleGenAI } from "@google/genai";

/**
 * Gemini on Vertex AI, which Gemini 3.5 Transcribe (transcribe.ts) and Gemini's text-to-speech
 * (speech.ts) run on: the same models as on the Gemini API, without AI Studio's tiers, whose Tier 1
 * allows text-to-speech 10 requests a minute and 100 a day. Billed to our project's Cloud billing
 * account. Tried on 2026-11-10: both answer on Vertex with our key, and 12 text-to-speech requests in
 * 26 s all went through.
 */

/** Our Google Cloud project, which the key belongs to. */
const PROJECT = "xhire-511113";

/**
 * Where its requests go: Vertex's global endpoint, under our project. Without the project in the
 * path, as Vertex's express mode sends them, the text-to-speech models are not found (404).
 */
const LOCATION = "global";

/** A client of Gemini on Vertex AI, on our project's key. */
export function buildVertexClient(key: string): GoogleGenAI {
	return new GoogleGenAI({ vertexai: true, apiKey: key, project: PROJECT, location: LOCATION });
}
