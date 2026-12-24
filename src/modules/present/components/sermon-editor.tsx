"use client";
// Step-by-step sermon notes (docs/07 § 127): what everyone sees + the
// preacher's own notes. Saved as one JSON list on the plan item.

import { ArrowDown, ArrowUp, Plus, Tablet, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { saveSermonAction } from "../live-actions";
import { MAX_NOTES, MAX_SCREEN, MAX_STEPS, type SermonStep } from "../sermon";
import { EsvFill } from "./esv-fill";
import { textareaClass } from "./song-form";

type Row = SermonStep & { key: number };
let nextKey = 1;
const row = (s: Partial<SermonStep> = {}): Row => ({
	screen: "",
	notes: "",
	ref: "",
	...s,
	key: nextKey++,
});

export function SermonEditor({
	planId,
	itemId,
	initial,
	defaultRef,
}: {
	planId: string;
	itemId: string;
	initial: SermonStep[];
	defaultRef: string;
}) {
	const [steps, setSteps] = useState<Row[]>(() =>
		initial.length ? initial.map((s) => row(s)) : [row({ ref: defaultRef })],
	);
	const [dirty, setDirty] = useState(false);
	const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
	const [pending, start] = useTransition();
	const change = (i: number, over: Partial<SermonStep>) => {
		setSteps((s) => s.map((x, j) => (j === i ? { ...x, ...over } : x)));
		setDirty(true);
	};
	const move = (i: number, by: -1 | 1) => {
		setSteps((s) => {
			const j = i + by;
			if (j < 0 || j >= s.length) return s;
			const c = [...s];
			[c[i], c[j]] = [c[j], c[i]];
			return c;
		});
		setDirty(true);
	};
	const save = () =>
		start(async () => {
			setMsg(null);
			const r = await saveSermonAction({
				planItemId: itemId,
				sermon: { steps: steps.map(({ key: _k, ...s }) => s) },
			});
			if (r.ok) {
				setDirty(false);
				setMsg({
					ok: true,
					text: `Saved · ${r.data.steps} ${r.data.steps === 1 ? "step" : "steps"}. In Present, tap Update slides.`,
				});
			} else setMsg({ ok: false, text: r.error.message });
		});

	return (
		<div className="flex flex-col gap-4">
			<ol className="flex flex-col gap-4">
				{steps.map((st, i) => (
					<li
						key={st.key}
						className="grid gap-3 rounded-2xl border bg-card p-4 lg:grid-cols-2"
					>
						<div className="flex items-center gap-2 lg:col-span-2">
							<span className="inline-flex size-9 items-center justify-center rounded-full bg-[#0197B2]/15 font-bold text-hc-accent">
								{i + 1}
							</span>
							<span className="flex-1 font-semibold">Step {i + 1}</span>
							<Button
								type="button"
								variant="outline"
								size="icon"
								aria-label="Move up"
								disabled={i === 0}
								onClick={() => move(i, -1)}
							>
								<ArrowUp className="size-4" aria-hidden="true" />
							</Button>
							<Button
								type="button"
								variant="outline"
								size="icon"
								aria-label="Move down"
								disabled={i === steps.length - 1}
								onClick={() => move(i, 1)}
							>
								<ArrowDown className="size-4" aria-hidden="true" />
							</Button>
							<Button
								type="button"
								variant="outline"
								size="icon"
								aria-label="Remove step"
								onClick={() => {
									setSteps((s) => s.filter((_, j) => j !== i));
									setDirty(true);
								}}
							>
								<Trash2 className="size-4" aria-hidden="true" />
							</Button>
						</div>
						<div className="flex flex-col gap-2">
							<label htmlFor={`screen-${i}`} className="font-medium text-sm">
								On screen (everyone sees this)
							</label>
							<textarea
								id={`screen-${i}`}
								rows={4}
								maxLength={MAX_SCREEN}
								value={st.screen}
								onChange={(e) => change(i, { screen: e.target.value })}
								className={textareaClass}
								placeholder="Leave empty to keep the screen clear"
							/>
							<label htmlFor={`ref-${i}`} className="font-medium text-sm">
								Bible reference (optional)
							</label>
							<input
								id={`ref-${i}`}
								value={st.ref}
								maxLength={80}
								onChange={(e) => change(i, { ref: e.target.value })}
								className="h-11 rounded-md border bg-transparent px-3"
								placeholder="e.g. Romans 8:28"
							/>
							{st.ref.trim() ? (
								<EsvFill
									reference={st.ref}
									onText={(text) =>
										change(i, { screen: text.slice(0, MAX_SCREEN) })
									}
								/>
							) : null}
						</div>
						<div className="flex flex-col gap-2">
							<label htmlFor={`notes-${i}`} className="font-medium text-sm">
								My notes (only you see these)
							</label>
							<textarea
								id={`notes-${i}`}
								rows={9}
								maxLength={MAX_NOTES}
								value={st.notes}
								onChange={(e) => change(i, { notes: e.target.value })}
								className={textareaClass}
								placeholder="Stories, illustrations, what to say…"
							/>
						</div>
					</li>
				))}
			</ol>
			<div className="sticky bottom-3 flex flex-wrap items-center gap-3 rounded-2xl border bg-card/95 p-3 shadow-lg backdrop-blur">
				<Button
					type="button"
					variant="outline"
					disabled={steps.length >= MAX_STEPS}
					onClick={() => {
						setSteps((s) => [...s, row()]);
						setDirty(true);
					}}
				>
					<Plus className="size-4" aria-hidden="true" />
					Add a step
				</Button>
				<Button type="button" onClick={save} disabled={pending}>
					{pending ? "Saving…" : dirty ? "Save notes" : "Saved"}
				</Button>
				<Button asChild variant="outline">
					<a href={`/present/${planId}/preach`} target="_blank" rel="noopener">
						<Tablet className="size-4" aria-hidden="true" />
						Preach from iPad
					</a>
				</Button>
				{msg ? (
					<span
						className={`text-sm ${msg.ok ? "text-muted-foreground" : "text-destructive"}`}
					>
						{msg.text}
					</span>
				) : null}
			</div>
		</div>
	);
}
