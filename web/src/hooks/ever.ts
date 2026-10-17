"use client";

import { useEffect, useState } from "react";

/** Whether `value` has been true at any point since mount. */
export function useEver(value: boolean): boolean {
	const [ever, setEver] = useState(value);
	useEffect(() => {
		if (value) setEver(true);
	}, [value]);
	return ever;
}
