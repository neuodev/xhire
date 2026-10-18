import { describe, expect, it } from "vitest";

import { completed, error, escaped, initiated, listed, partNumbers } from "@/xml";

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

describe("listed", () => {
	const page = {
		objects: [{ key: "temporal/a", size: 5, etag: "5d41", uploaded: Date.UTC(2026, 9, 18, 9, 30) }],
		prefixes: ["temporal/history/"],
		truncated: true,
		last: "temporal/history/",
	};

	it("lists the page's objects and common prefixes, with every optional field it has", () => {
		const xml = listed({
			bucket: "xhire",
			prefix: "temporal/",
			delimiter: "/",
			maxKeys: 2,
			token: "dGVtcG9yYWwv",
			next: "dGVtcG9yYWwvaGlzdG9yeS8",
			page,
		});

		expect(xml).toBe(
			[
				'<?xml version="1.0" encoding="UTF-8"?>',
				'<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/">',
				"<Name>xhire</Name><Prefix>temporal/</Prefix><Delimiter>/</Delimiter>",
				"<ContinuationToken>dGVtcG9yYWwv</ContinuationToken>",
				"<NextContinuationToken>dGVtcG9yYWwvaGlzdG9yeS8</NextContinuationToken>",
				"<MaxKeys>2</MaxKeys><KeyCount>2</KeyCount><IsTruncated>true</IsTruncated>",
				"<Contents><Key>temporal/a</Key><LastModified>2026-10-18T09:30:00.000Z</LastModified>",
				"<ETag>&quot;5d41&quot;</ETag><Size>5</Size><StorageClass>STANDARD</StorageClass></Contents>",
				"<CommonPrefixes><Prefix>temporal/history/</Prefix></CommonPrefixes>",
				"</ListBucketResult>",
			].join(""),
		);
	});

	it("leaves out the delimiter and tokens it does not have", () => {
		const xml = listed({
			bucket: "xhire",
			prefix: "",
			delimiter: null,
			maxKeys: 1000,
			token: null,
			next: null,
			page: { objects: [], prefixes: [], truncated: false, last: null },
		});

		expect(xml).not.toMatch(/Delimiter|ContinuationToken/u);
		expect(xml).toContain("<KeyCount>0</KeyCount><IsTruncated>false</IsTruncated>");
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
