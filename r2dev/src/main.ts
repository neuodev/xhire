/**
 * r2dev: the local stack's R2, over the S3 API. It stores into, and reads from, the very files
 * `pnpm web dev` keeps its local bucket in, so what LiveKit Egress uploads (interview
 * recordings) is in the same `xhire` bucket web's Worker and the engine use. In production,
 * R2's own S3 API takes its place. It serves the one bucket the local stack uses, main's
 * (@xhire/common, BUCKET_BY_DEPLOYMENT: xhire), and its settings, both required, say where:
 *
 *   R2_DIR     the state's r2/ folder (web/.wrangler/state/v3/r2, mounted into the container)
 *   PORT       the port it answers on: 9100 in docker-compose.yml; 0 for any free one
 */
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { BUCKET_BY_DEPLOYMENT } from "@xhire/common";
import { z } from "zod";

import { Bucket } from "@/bucket";
import { s3 } from "@/server";
import { Uploads } from "@/uploads";

/** The highest TCP port. */
const MAX_PORT = 65_535;

/** Where it serves the bucket from: its state's folder, the bucket's name, and its port. */
const settings = {
	name: BUCKET_BY_DEPLOYMENT.main,
	...z
		.strictObject({
			dir: z.string().min(1),
			port: z.coerce.number().int().min(0).max(MAX_PORT),
		})
		.parse({ dir: process.env.R2_DIR, port: process.env.PORT }),
};

/** The S3 API over the bucket's files, with multipart uploads staged in the system's temp folder. */
const serve = s3({
	bucket: new Bucket(settings),
	name: settings.name,
	uploads: new Uploads(path.join(tmpdir(), "r2dev-uploads")),
});

/** r2dev's HTTP server, listening once started; exported so a test can find its port and close it. */
export const server = createServer((request, response) => {
	// One line per request, so a call r2dev does not answer is plain in `docker logs`.
	response.on("finish", () =>
		console.log(`${request.method} ${request.url} ${response.statusCode}`),
	);
	void serve(request, response);
});

/** Starts serving, saying where from: "r2dev serves /r2 (xhire) at {"port":9100,…}". */
server.listen(settings.port, () =>
	console.log(
		`r2dev serves ${settings.dir} (${settings.name}) at ${JSON.stringify(server.address())}`,
	),
);

/**
 * The line `docker logs` shows as r2dev stops on its own: an uncaught error (after its stack), or
 * process.exit. A crash in native code (SQLite's) and a kill by signal end it before any of its
 * code runs, so neither logs; `docker events --filter container=xhire-r2dev` records their
 * exit code. Restarting silently is how the container hid its crashes before.
 */
export function logExit(code: number): void {
	console.log(`r2dev exits with code ${code}`);
}

process.on("exit", logExit);
