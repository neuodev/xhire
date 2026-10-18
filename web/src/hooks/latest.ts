"use client";

import { type RefObject, useLayoutEffect, useRef } from "react";

/**
 * A ref always holding the value of the last committed render, for a timer, a cleanup or a
 * listener that must call the latest callback without restarting when it changes. It is written
 * in a layout effect, never during render: a render React throws away (StrictMode, a Suspense
 * retry) must not leave the ref pointing at its value. Layout effects run before the commit's
 * other effects, so they read the new value too.
 */
export function useLatest<T>(value: T): RefObject<T> {
	const ref = useRef(value);
	useLayoutEffect(() => {
		ref.current = value;
	});
	return ref;
}
