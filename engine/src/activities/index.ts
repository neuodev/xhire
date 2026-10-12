/**
 * Every Temporal activity the engine runs. Activities are ordinary code: they may do I/O
 * (HTTP calls, LLM requests, D1 queries), and Temporal retries them on failure. Anything
 * non-deterministic belongs here, never in a workflow.
 */
import { BUILD_ID } from "@/version";

/**
 * Answers with the build that ran it: a smoke test of the whole path, Temporal → Worker
 * Controller → invoker → container.
 */
export async function ping(name: string): Promise<string> {
	return `pong ${name} from build ${BUILD_ID}`;
}
