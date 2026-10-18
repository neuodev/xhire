/**
 * An S3 error the client should see: an HTTP status, and S3's code for it, which the AWS SDKs
 * act on (they retry a 500 InternalError, and give up on a 404 NoSuchKey).
 *
 *   throw new S3Error({ status: NOT_FOUND, code: "NoSuchKey", message: "No object recordings/…" });
 */
export class S3Error extends Error {
	readonly status: number;
	readonly code: string;

	constructor({ status, code, message }: { status: number; code: string; message: string }) {
		super(message);
		this.status = status;
		this.code = code;
	}
}

/** HTTP's statuses for the errors r2dev answers with. */
export const BAD_REQUEST = 400;
export const NOT_FOUND = 404;
export const SERVER_ERROR = 500;
export const NOT_IMPLEMENTED = 501;
