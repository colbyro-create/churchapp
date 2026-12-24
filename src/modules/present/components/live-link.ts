"use client";
// The Present computer's side of the live link (docs/07 § 127): about once
// a second, post the screen (only when it changed) and pick up commands
// from the pastor's iPad / phone remote and waiting messages. If the
// internet drops this just pauses — the screens keep going.

import { useEffect, useRef, useState } from "react";
import type { OperatorSync } from "../live";
import { syncOperatorAction } from "../live-actions";
import type { RemoteCommand } from "../live-rules";
import { isRecent, REMOTE_GONE_MS } from "../live-rules";

export type LiveMessage = OperatorSync["messages"][number];

export function useLiveLink({
	planId,
	state,
	online,
	onCommand,
}: {
	planId: string;
	state: unknown;
	online: boolean;
	onCommand: (c: RemoteCommand) => void;
}) {
	const [messages, setMessages] = useState<LiveMessage[]>([]);
	const [remote, setRemote] = useState(false);
	const [ok, setOk] = useState(true);
	const stateRef = useRef(state);
	stateRef.current = state;
	const cmdRef = useRef(onCommand);
	cmdRef.current = onCommand;

	useEffect(() => {
		if (!online) return;
		let stop = false;
		let after = -1;
		let sent = "";
		let sentAt = 0;
		let timer: ReturnType<typeof setTimeout>;
		const tick = async () => {
			const json = JSON.stringify(stateRef.current);
			// Changes go at once; otherwise a heartbeat every 8 s so remotes
			// can tell this computer is still here.
			const changed = json !== sent || Date.now() - sentAt > 8000;
			try {
				const r = await syncOperatorAction({
					planId,
					after,
					...(changed ? { state: stateRef.current } : {}),
				});
				if (stop) return;
				if (r.ok) {
					if (changed) {
						sent = json;
						sentAt = Date.now();
					}
					after = r.data.lastId;
					for (const c of r.data.commands) cmdRef.current(c.command);
					setMessages(r.data.messages);
					setRemote(isRecent(r.data.remoteSeenAt, Date.now(), REMOTE_GONE_MS));
					setOk(true);
				} else setOk(false);
			} catch {
				if (!stop) setOk(false);
			}
			if (!stop) timer = setTimeout(tick, 800);
		};
		tick();
		return () => {
			stop = true;
			clearTimeout(timer);
		};
	}, [planId, online]);

	return { messages, remote, ok };
}
