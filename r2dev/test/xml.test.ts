import { describe, expect, it } from "vitest";

import { completed, error, escaped, initiated, partNumbers } from "@/xml";

describe("escaped", () => {
	it("escapes XML's special characters", () => {
		expect(escaped(`a&b<c>"d"'e'`)).toBe("a&amp;b&lt;c&gt;&quot;d&quot;&apos;e&apos;");
	});
});

describe("initiated", () => {
	it("gives the upload's id, the key escaped", () => {
		expect(initiated({ bucket: "xhire", key: "a&b.ogg", uploadId: "u1" })).toBe(
			'<?xml version="1.0" encoding="UTF-8"?><InitiateMultipartUploadResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><Bucket>xhire</Bucket><Key>a&amp;b.ogg</Key><UploadId>u1</UploadId></InitiateMultipartUploadResult>',
		);
	});
});

describe("completed", () => {
	it("gives the object's location and its ETag, quoted", () => {
		const xml = completed({ bucket: "xhire", key: "recordings/a.ogg", etag: "5d41" });
		expect(xml).toContain("<Location>/xhire/recordings/a.ogg</Location>");
		expect(xml).toContain("<ETag>&quot;5d41&quot;</ETag>");
	});
});

describe("error", () => {
	it("words the error as S3 does", () => {
		expect(error({ code: "NoSuchKey", message: "No object <a>" })).toBe(
			'<?xml version="1.0" encoding="UTF-8"?><Error><Code>NoSuchKey</Code><Message>No object &lt;a&gt;</Message></Error>',
		);
	});
});

describe("partNumbers", () => {
	it("lists the parts in the body's order, whatever else each part holds", () => {
		const body = `<CompleteMultipartUpload>
			<Part><ETag>"aa"</ETag><PartNumber>2</PartNumber></Part>
			<Part><PartNumber> 1 </PartNumber><ETag>"bb"</ETag></Part>
		</CompleteMultipartUpload>`;
		expect(partNumbers(body)).toEqual([2, 1]);
	});

	it("lists none in a body without parts", () => {
		expect(partNumbers("<CompleteMultipartUpload/>")).toEqual([]);
	});
});
