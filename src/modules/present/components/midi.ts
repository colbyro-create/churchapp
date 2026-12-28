"use client";

// Browser side of the tracks link (docs/07 § 133): Web MIDI in Chrome / Edge
// on the Sunday Mac. Which MIDI input to listen to is kept on this computer
// (names differ per computer); the cue map itself is saved for the church.

import { useCallback, useEffect, useRef, useState } from "react";
import { type MidiMsg, parseMidi } from "../midi";

export type MidiInputInfo = { id: string; name: string };
export type MidiState = "unsupported" | "off" | "asking" | "on" | "denied";

const ON_KEY = "hc-present-midi-on";
const INPUT_KEY = "hc-present-midi-input";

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

/**
 * Listen to MIDI. `onMessage` gets every message from the chosen input
 * ("any" = every input). Turned on once per computer; after that it comes
 * back by itself on the next visit.
 */
export function useMidi(onMessage: (m: MidiMsg, from: string) => void) {
	const [state, setState] = useState<MidiState>("off");
	const [inputs, setInputs] = useState<MidiInputInfo[]>([]);
	const [inputId, setInputIdState] = useState<string>("any");
	const [last, setLast] = useState<{ msg: MidiMsg; at: number } | null>(null);
	const access = useRef<MIDIAccess | null>(null);
	const handler = useRef(onMessage);
	handler.current = onMessage;
	const chosen = useRef(inputId);
	chosen.current = inputId;

	const wire = useCallback(() => {
		const a = access.current;
		if (!a) return;
		const list: MidiInputInfo[] = [];
		for (const input of a.inputs.values()) {
			const name = input.name || "MIDI input";
			list.push({ id: input.id, name });
			input.onmidimessage = (e) => {
				if (chosen.current !== "any" && chosen.current !== input.id) return;
				const msg = parseMidi(e.data);
				if (!msg) return;
				setLast({ msg, at: Date.now() });
				handler.current(msg, name);
			};
		}
		setInputs(list);
	}, []);

	const enable = useCallback(async () => {
		if (!("requestMIDIAccess" in navigator)) {
			setState("unsupported");
			return;
		}
		setState("asking");
		try {
			const a = await navigator.requestMIDIAccess();
			access.current = a;
			a.onstatechange = wire;
			wire();
			setState("on");
			write(ON_KEY, "1");
		} catch {
			setState("denied");
			write(ON_KEY, null);
		}
	}, [wire]);

	const disable = useCallback(() => {
		const a = access.current;
		if (a) {
			for (const input of a.inputs.values()) input.onmidimessage = null;
			a.onstatechange = null;
		}
		access.current = null;
		setInputs([]);
		setState("off");
		write(ON_KEY, null);
	}, []);

	const setInputId = useCallback((id: string) => {
		setInputIdState(id);
		write(INPUT_KEY, id);
	}, []);

	useEffect(() => {
		if (!("requestMIDIAccess" in navigator)) {
			setState("unsupported");
			return;
		}
		const saved = read(INPUT_KEY);
		if (saved) setInputIdState(saved);
		if (read(ON_KEY) === "1") void enable();
		return () => {
			const a = access.current;
			if (!a) return;
			for (const input of a.inputs.values()) input.onmidimessage = null;
			a.onstatechange = null;
		};
	}, [enable]);

	return { state, inputs, inputId, setInputId, enable, disable, last };
}
