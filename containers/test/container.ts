/**
 * A stand-in for @cloudflare/containers' `Container`, the class our three container classes extend
 * (src/container.ts, src/egress.ts, src/voice/container.ts), which tests swap in for the real one
 * with `vi.mock("@cloudflare/containers", …)`.
 *
 * Why a fake: workerd's test runtime has no container runtime. The real class throws as it is
 * constructed when its Durable Object has no container (`ctx.container` is undefined), and could
 * start nothing anyway. Everything else stays real: our classes run as they are, as Durable Objects
 * on Miniflare's bindings, and `getRandom` is the real one.
 *
 * Like the real class, it is a Durable Object, reports a container's state (`getState`), starts it
 * with its environment, hands a start that fails to `onError` before throwing it, and calls
 * `onActivityExpired` from its alarm. Unlike it, it runs no process: what the container answers is
 * whatever the test says (`runtime.answer`), and what our classes asked of it is recorded by the
 * Durable Object's id (`containerById`), for the tests to read.
 */
import { DurableObject } from "cloudflare:workers";

/**
 * When the fake schedules a started container's idle check, in ms from its start: an hour, so it
 * never fires by itself during a run; tests run it at once with `runDurableObjectAlarm`.
 */
const IDLE_ALARM_MS = 3_600_000;

/** A container's state, as the real class's `getState` reports it (the ones our classes read). */
export type Status = "stopped" | "running" | "healthy";

/** What a container is started with: its environment, e.g. { EGRESS_CONFIG_BODY: "{…}" }. */
export type StartOptions = { envVars?: Record<string, string> };

/** One fake container: its state, and what our classes asked of it. */
export type FakeContainer = {
	/** Its state: stopped until started, healthy once its port answers. */
	status: Status;
	/** The options of each start, in order: one entry a start. */
	starts: StartOptions[];
	/** How many times it was stopped. */
	stops: number;
	/** How many times its idle check was put off (renewActivityTimeout). */
	renewals: number;
	/** The URLs it was sent, in order: "http://egress:8080/". */
	requests: string[];
};

/** What the fake containers do, as each test sets it. */
export type Runtime = {
	/** What a container's process answers a request at `url` with. */
	answer: (url: string) => Promise<Response>;
	/** The error every start fails with, or null for starts that succeed. */
	failure: Error | null;
};

/** Every fake container, by its Durable Object's id (`ctx.id.toString()`). */
export const containerById = new Map<string, FakeContainer>();

/** What a process answers before a test says otherwise: 503, as one not ready. */
async function answerUnavailable(): Promise<Response> {
	return new Response(null, { status: 503 });
}

/** A process whose port does not answer at all, crashed or never up: every request fails. */
export async function answerNothing(): Promise<Response> {
	throw new TypeError("connection refused");
}

/** What the fake containers do: answer 503, and start. `resetContainers` restores it. */
export const runtime: Runtime = { answer: answerUnavailable, failure: null };

/** Forgets every container, and restores `runtime` to its defaults, before each test. */
export function resetContainers(): void {
	containerById.clear();
	runtime.answer = answerUnavailable;
	runtime.failure = null;
}

/** A fake container never started: stopped, asked nothing. */
function buildContainer(): FakeContainer {
	return { status: "stopped", starts: [], stops: 0, renewals: 0, requests: [] };
}

/**
 * The fake container behind the Durable Object `id`, made stopped the first time it is asked for:
 *   readContainerById(env.EGRESS.idFromName("9c1e…").toString()) → { status: "healthy", … }
 */
export function readContainerById(id: string): FakeContainer {
	const known = containerById.get(id);
	if (known !== undefined) return known;
	const made = buildContainer();
	containerById.set(id, made);
	return made;
}

/**
 * The fake container of the Durable Object named `name` in `namespace`, made stopped the first time
 * it is asked for, as readContainerById:
 *   readContainerByName(env.EGRESS, "9c1e…") → the Egress woken for room 9c1e…
 */
export function readContainerByName<T extends Rpc.DurableObjectBranded | undefined>(
	namespace: DurableObjectNamespace<T>,
	name: string,
): FakeContainer {
	return readContainerById(namespace.idFromName(name).toString());
}

/** The fake `Container`: see this file's overview. */
export class Container<Env = unknown> extends DurableObject<Env> {
	/** The port the real class waits on; the fake waits on none. */
	defaultPort?: number;

	/** How long the real class lets a container sit without a request; the fake only keeps it. */
	sleepAfter: string | number = "10m";

	/** This Durable Object's fake container. */
	private get container(): FakeContainer {
		return readContainerById(this.ctx.id.toString());
	}

	/** The container's state: { status: "running", lastChange: 1793972169000 }. */
	async getState(): Promise<{ status: Status; lastChange: number }> {
		return { status: this.container.status, lastChange: Date.now() };
	}

	/**
	 * Starts the container with `options`, and schedules its idle check. A start that fails goes to
	 * `onError` and is thrown, as the real class does.
	 */
	async start(options: StartOptions = {}): Promise<void> {
		this.container.starts.push(options);
		if (runtime.failure !== null) {
			await this.onError(runtime.failure);
			throw runtime.failure;
		}
		this.container.status = "running";
		await this.ctx.storage.setAlarm(Date.now() + IDLE_ALARM_MS);
	}

	/** Starts the container unless it runs already, and has it healthy, its port up. */
	async startAndWaitForPorts(options: { startOptions?: StartOptions } = {}): Promise<void> {
		if (this.container.status === "stopped") await this.start(options.startOptions);
		this.container.status = "healthy";
	}

	/** Sends the container's process a request at `url`: runtime.answer's answer. */
	async containerFetch(url: string): Promise<Response> {
		this.container.requests.push(url);
		return runtime.answer(url);
	}

	/** Stops the container. */
	async stop(): Promise<void> {
		this.container.stops += 1;
		this.container.status = "stopped";
	}

	/** Puts off the container's idle check. */
	renewActivityTimeout(): void {
		this.container.renewals += 1;
	}

	/** What the real class does with an error: nothing, passing it on; our classes log it. */
	onError(error: unknown): unknown {
		return error;
	}

	/** What the real class does once the container sat idle for sleepAfter: stop it. */
	async onActivityExpired(): Promise<void> {
		await this.stop();
	}

	/** The idle check, which the real class makes from its alarm. */
	override async alarm(): Promise<void> {
		await this.onActivityExpired();
	}
}

/** The fake as `vi.mock`'s factory takes it: the real module, its `Container` swapped. */
export async function mockContainers(
	importOriginal: () => Promise<Record<string, unknown>>,
): Promise<Record<string, unknown>> {
	const real = await importOriginal();
	return { ...real, Container };
}
