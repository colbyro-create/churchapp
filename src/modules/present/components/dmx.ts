"use client";

// Browser side of Production → Lighting (docs/07 § 162): Web Serial to a USB
// DMX box in Chrome / Edge on the Sunday computer. The box, and which kind it
// is, are remembered on this computer; after the first "Connect" it comes
// back by itself on the next visit. Safari / iPad have no Web Serial — the
// console still works there as a preview for setting up looks.

import { useCallback, useEffect, useRef, useState } from "react";
import {
	DRIVER_SERIAL,
	type Driver,
	openPacket,
	proPacket,
	UNIVERSE,
} from "../lighting";

// Minimal Web Serial types (not in TypeScript's DOM library yet).
type SerialPortLike = {
	open(o: {
		baudRate: number;
		stopBits?: 1 | 2;
		dataBits?: 7 | 8;
		parity?: "none";
	}): Promise<void>;
	close(): Promise<void>;
	setSignals(s: { break?: boolean }): Promise<void>;
	writable: WritableStream<Uint8Array> | null;
	getInfo(): { usbVendorId?: number; usbProductId?: number };
};
type SerialLike = {
	requestPort(o?: object): Promise<SerialPortLike>;
	getPorts(): Promise<SerialPortLike[]>;
	addEventListener(t: "disconnect", fn: (e: Event) => void): void;
	removeEventListener(t: "disconnect", fn: (e: Event) => void): void;
};
function serial(): SerialLike | null {
	if (typeof navigator === "undefined") return null;
	return (navigator as unknown as { serial?: SerialLike }).serial ?? null;
}

export type DmxState = "unsupported" | "off" | "connecting" | "on" | "error";

const DRIVER_KEY = "hc-lighting-driver";
const ON_KEY = "hc-lighting-on";

function read(key: string): string | null {
	try {
		return localStorage.getItem(key);
	} catch {
		return null;
	}
}
function write(key: string, v: string | null) {
	try {
		if (v === null) localStorage.removeItem(key);
		else localStorage.setItem(key, v);
	} catch {
		// private mode: fine, just not remembered
	}
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Keep a DMX box fed with `frame()`. The Pro box holds the last frame, so it
 * gets a packet whenever something changes (and once a second anyway);
 * an Open DMX cable needs the whole universe ~30 times a second.
 */
export function useDmx(frame: () => Uint8Array) {
	const [state, setState] = useState<DmxState>("off");
	const [driver, setDriverState] = useState<Driver>("pro");
	const [error, setError] = useState<string | null>(null);
	const port = useRef<SerialPortLike | null>(null);
	const writer = useRef<WritableStreamDefaultWriter<Uint8Array> | null>(null);
	const running = useRef(false);
	const frameRef = useRef(frame);
	frameRef.current = frame;
	const driverRef = useRef(driver);
	driverRef.current = driver;

	useEffect(() => {
		if (!serial()) setState("unsupported");
		const d = read(DRIVER_KEY);
		if (d === "pro" || d === "open") setDriverState(d);
	}, []);

	const stop = useCallback(async () => {
		running.current = false;
		try {
			writer.current?.releaseLock();
		} catch {}
		writer.current = null;
		try {
			await port.current?.close();
		} catch {}
		port.current = null;
	}, []);

	const loop = useCallback(async () => {
		let last = "";
		let lastAt = 0;
		while (running.current && writer.current && port.current) {
			const f = frameRef.current();
			try {
				if (driverRef.current === "pro") {
					const key = f.join(",");
					if (key !== last || Date.now() - lastAt > 1000) {
						await writer.current.write(proPacket(f));
						last = key;
						lastAt = Date.now();
					}
					await sleep(25);
				} else {
					await port.current.setSignals({ break: true });
					await sleep(1);
					await port.current.setSignals({ break: false });
					await writer.current.write(openPacket(f));
					await sleep(23);
				}
			} catch {
				setError("The DMX box stopped answering. Check the cable.");
				setState("error");
				await stop();
				return;
			}
		}
	}, [stop]);

	const start = useCallback(
		async (p: SerialPortLike) => {
			await stop();
			setState("connecting");
			setError(null);
			try {
				await p.open({
					...DRIVER_SERIAL[driverRef.current],
					dataBits: 8,
					parity: "none",
				});
				if (!p.writable) throw new Error("not writable");
				port.current = p;
				writer.current = p.writable.getWriter();
				running.current = true;
				setState("on");
				write(ON_KEY, "1");
				void loop();
			} catch {
				setError(
					"Couldn't open the DMX box. Is another program (or tab) using it?",
				);
				setState("error");
			}
		},
		[loop, stop],
	);

	/** Ask Chrome / Edge for the box (needs a tap the first time). */
	const connect = useCallback(async () => {
		const s = serial();
		if (!s) {
			setState("unsupported");
			return;
		}
		try {
			const p = await s.requestPort();
			await start(p);
		} catch {
			// They closed the picker.
			setState((x) => (x === "connecting" ? "off" : x));
		}
	}, [start]);

	const disconnect = useCallback(async () => {
		write(ON_KEY, null);
		await stop();
		setState("off");
	}, [stop]);

	const setDriver = useCallback(
		(d: Driver) => {
			setDriverState(d);
			driverRef.current = d;
			write(DRIVER_KEY, d);
			// Re-open with the new speed if a box is plugged in.
			const p = port.current;
			if (p) void stop().then(() => start(p));
		},
		[start, stop],
	);

	// Come back by itself: a box allowed before is still listed.
	useEffect(() => {
		const s = serial();
		if (!s || read(ON_KEY) !== "1") return;
		let cancelled = false;
		void s.getPorts().then((ports) => {
			if (!cancelled && ports[0]) void start(ports[0]);
		});
		const onGone = () => {
			setError("The DMX box was unplugged.");
			setState("error");
			void stop();
		};
		s.addEventListener("disconnect", onGone);
		return () => {
			cancelled = true;
			s.removeEventListener("disconnect", onGone);
			void stop();
		};
	}, [start, stop]);

	return { state, driver, setDriver, connect, disconnect, error };
}

/** An all-zero frame (used when nothing is set up yet). */
export const EMPTY_FRAME = new Uint8Array(UNIVERSE);
