/**
 * Where our services are, in each environment, and the Cloudflare resources every workspace shares.
 * None of it is a setting: an address only changes with the environment, so it is written here
 * once, and the environment variables keep only what is secret (keys, passwords, tokens).
 *
 * The environment is NODE_ENV's, which every runtime of ours sets by itself: `next dev`, `wrangler
 * dev`, tsx and vitest leave development; `next build`, `wrangler deploy` and our Dockerfiles say
 * production. A script run from this machine against production says so itself:
 *   NODE_ENV=production pnpm scripts call
 */

/**
 * The one global this package reads, as it assumes no runtime's types: Node has it, and Next and
 * wrangler write NODE_ENV's value in place of `process.env.NODE_ENV` as they bundle, in the browser
 * and in a Worker alike, so nothing there reads `process` as it runs.
 */
declare const process: { env: { NODE_ENV?: string } };

/** The environments we run in: this machine's local stack, and production on *.xhire.net. */
export const ENVIRONMENTS = ["development", "production"] as const;

/** An environment we run in. */
export type Environment = (typeof ENVIRONMENTS)[number];

/**
 * The environment this runs in: production only when NODE_ENV says so, as anything else (unset,
 * `test`) runs on this machine:
 *   NODE_ENV=production  → production
 *   NODE_ENV=development → development
 *   NODE_ENV=test        → development
 *   NODE_ENV unset       → development
 */
export function env(): Environment {
	if (process.env.NODE_ENV === "production") return "production";
	return "development";
}

/** Whether this runs in production (env): NODE_ENV=production → true; unset or `test` → false. */
export function isProd(): boolean {
	return env() === "production";
}

/** Whether this runs on this machine's local stack (env): NODE_ENV unset or `test` → true. */
export function isDev(): boolean {
	return env() === "development";
}

/** Where an environment's services are. */
export type Hosts = {
	/** LiveKit's server: where calls are held, and its API. */
	livekit: string;
	/** Temporal's server. */
	temporal: {
		/** Its gRPC API, host:port, which the engine's workers poll. */
		grpc: string;
		/** Its HTTP API, which web, the agent and the engine signal workflows through. */
		http: string;
		/** Whether gRPC is behind TLS: nginx's on the VPS; the local server is plaintext. */
		tls: boolean;
	};
	/** Redis, which Egress takes its recordings from and the engine caches payloads in. */
	redis: {
		/** host:port. */
		address: string;
		/** Whether it is behind TLS: nginx's on the VPS; the local one is plaintext. */
		tls: boolean;
	};
	/** R2's S3 API, over the bucket (CLOUDFLARE.bucket): R2's own, or r2dev's locally. */
	r2: string;
	/** Web's public origin, which links and emails point at. */
	app: string;
	/** Web's live stream of the agent's sessions: web's Worker, or locally its explorer. */
	stream: string;
	/** The containers Worker, which starts our containers on demand. */
	containers: string;
};

/** The Cloudflare account that holds xhire.net, and its resources every workspace uses. */
export const CLOUDFLARE = {
	/** The account's id. */
	account: "71ff617ac9880739917258ea4cde751b",
	/** Production's D1 database, `xhire`; development's is web's local file instead (D1_FILE). */
	database: "2d45adc9-2496-4b3f-b501-8a7b380b3a5d",
	/** The R2 bucket web keeps its files in, `xhire` in both environments. */
	bucket: "xhire",
} as const;

/**
 * Each environment's services:
 *   development  the local stack (docker-compose.yml, `pnpm dev`), on this machine
 *   production   the VPS behind nginx (infra/), and Cloudflare's own
 */
export const HOSTS_BY_ENVIRONMENT: Record<Environment, Hosts> = {
	development: {
		livekit: "ws://localhost:7880",
		temporal: { grpc: "localhost:7233", http: "http://localhost:7243", tls: false },
		redis: { address: "localhost:6379", tls: false },
		r2: "http://localhost:9100",
		app: "http://localhost:3000",
		stream: "http://localhost:8787",
		containers: "http://localhost:8788",
	},
	production: {
		livekit: "wss://livekit.xhire.net",
		temporal: { grpc: "temporal.xhire.net:443", http: "https://temporal.xhire.net", tls: true },
		redis: { address: "redis.xhire.net:6380", tls: true },
		r2: `https://${CLOUDFLARE.account}.r2.cloudflarestorage.com`,
		app: "https://xhire.net",
		stream: "https://xhire.net",
		containers: "https://containers.xhire.net",
	},
};

/**
 * The services of the environment this runs in (env):
 *   NODE_ENV=production → hosts().livekit is wss://livekit.xhire.net
 *   NODE_ENV unset      → hosts().livekit is ws://localhost:7880
 */
export function hosts(): Hosts {
	return HOSTS_BY_ENVIRONMENT[env()];
}

/**
 * An address as a container in this machine's Docker reaches it, where `localhost` is the
 * container itself: Docker names this machine host.docker.internal. Production's addresses are
 * public, so they are as they were:
 *   ws://localhost:7880     → ws://host.docker.internal:7880
 *   localhost:6379          → host.docker.internal:6379
 *   wss://livekit.xhire.net → wss://livekit.xhire.net
 */
export function reachFromDocker(address: string): string {
	return address.replace("localhost", "host.docker.internal");
}

/**
 * Redis's URL, from its host and its password, which only the VPS's has: rediss:// behind TLS,
 * and no credentials for an empty password, which Redis would refuse:
 *   { address: "redis.xhire.net:6380", tls: true }, "s3cret" → rediss://:s3cret@redis.xhire.net:6380
 *   { address: "localhost:6379", tls: false }, ""            → redis://localhost:6379
 */
export function buildRedisUrl(redis: Hosts["redis"], password: string): string {
	const scheme = redis.tls ? "rediss" : "redis";
	if (password === "") return `${scheme}://${redis.address}`;
	return `${scheme}://:${encodeURIComponent(password)}@${redis.address}`;
}
