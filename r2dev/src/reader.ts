/**
 * Reads a stream of bytes by lines and by counts, however the network happened to split it
 * into chunks: a line or a run of bytes may arrive in several chunks, or several in one.
 *
 *   const reader = new ByteReader(chunks("5\r\nhel", "lo\r\n"));
 *   await reader.line()                      // "5"
 *   for await (const piece of reader.bytes(5)) …   // "hel", then "lo"
 *   await reader.line()                      // "" (the line break after the bytes)
 */

/** Lines end with a carriage return and a line feed, as in HTTP. */
const CRLF = Buffer.from("\r\n");

export class ByteReader {
	/** Where the next chunks come from. */
	private readonly source: AsyncIterator<Uint8Array>;

	/** Bytes received but not read yet. */
	private pending: Buffer = Buffer.alloc(0);

	constructor(source: AsyncIterable<Uint8Array>) {
		this.source = source[Symbol.asyncIterator]();
	}

	/** Takes the next chunk from the stream into `pending`; false once the stream has ended. */
	private async receive(): Promise<boolean> {
		const next = await this.source.next();
		if (next.done === true) return false;
		this.pending = Buffer.concat([this.pending, next.value]);
		return true;
	}

	/** Removes the first `count` pending bytes and returns them. */
	private take(count: number): Buffer {
		const taken = this.pending.subarray(0, count);
		this.pending = this.pending.subarray(taken.length);
		return taken;
	}

	/**
	 * The next line, without its line break: "5;chunk-signature=ab12" out of
	 * "5;chunk-signature=ab12\r\n…". Fails if the stream ends before the line does.
	 */
	async line(): Promise<string> {
		while (!this.pending.includes(CRLF)) {
			const received = await this.receive();
			if (!received) throw new Error("The stream ended in the middle of a line");
		}
		const line = this.take(this.pending.indexOf(CRLF));
		this.take(CRLF.length);
		return line.toString("latin1");
	}

	/**
	 * The next `count` bytes, passed on piece by piece as they arrive, so a large body never
	 * sits in memory whole. Fails if the stream ends first: bytes(5) over "hel" then the end
	 * yields "hel", then fails 2 bytes short.
	 */
	async *bytes(count: number): AsyncGenerator<Uint8Array> {
		let left = count;
		while (left > 0) {
			if (this.pending.length === 0) {
				const received = await this.receive();
				if (!received) throw new Error(`The stream ended ${left} bytes short`);
			}
			const piece = this.take(left);
			left -= piece.length;
			yield piece;
		}
	}

	/** Reads to the end of the stream, dropping what is left. */
	async skipRest(): Promise<void> {
		this.pending = Buffer.alloc(0);
		while (await this.receive()) this.pending = Buffer.alloc(0);
	}
}
