"use client";
// iPad / phone side of the live link (docs/07 § 127): follow what the
// Present computer shows and send it Next / Back / go-to.

import { useCallback, useEffect, useRef, useState } from "react";
import type { Frame } from "../frame";
import { sendCommandAction, syncRemoteAction } from "../live-actions";
import { isRecent, OPERATOR_GONE_MS, type RemoteCommand } from "../live-rules";

export type LiveView = {
	frame: Frame;
	live: { cueId: string; slide: number } | null;
	title: string;
};

function isLiveView(v: unknown): v is LiveView {
	return (
		!!v &&
		typeof v === "object" &&
		"frame" in v &&
		typeof (v as LiveView).frame === "object"
	);
}

export function useRemote(planId: string) {
	const [view, setView] = useState<LiveView | null>(null);
	const [operatorAt, setOperatorAt] = useState<string | null>(null);
	const [ok, setOk] = useState(true);
	const [now, setNow] = useState(() => Date.now());
	const version = useRef(0);

	useEffect(() => {
		let stop = false;
		let t: ReturnType<typeof setTimeout>;
		const tick = async () => {
			try {
				const r = await syncRemoteAction({ planId, version: version.current });
				if (stop) return;
				if (r.ok) {
					version.current = r.data.version;
					if (isLiveView(r.data.state)) setView(r.data.state);
					setOperatorAt(r.data.operatorAt);
					setOk(true);
				} else setOk(false);
			} catch {
				if (!stop) setOk(false);
			}
			setNow(Date.now());
			if (!stop) t = setTimeout(tick, 700);
		};
		tick();
		return () => {
			stop = true;
			clearTimeout(t);
		};
	}, [planId]);

	const send = useCallback(
		async (command: RemoteCommand) => {
			const r = await sendCommandAction({ planId, command }).catch(() => null);
			if (!r?.ok) setOk(false);
			return !!r?.ok;
		},
		[planId],
	);

	// The Present computer posts at least every 8 s while it's open.
	const connected = ok && isRecent(operatorAt, now, OPERATOR_GONE_MS);
	return { view, connected, ok, send };
}
