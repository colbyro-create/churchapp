"use client";

// Announcements & pages (docs/07 § 110): the leader-app editor.
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	VisibilityChoice,
	type VisibilityValue,
} from "@/components/visibility-choice";
import { type PageFormState, savePageFormAction } from "../actions";

export type EditorValues = {
	id?: string;
	title: string;
	slug: string;
	summary: string;
	body: string;
	buttonLabel: string;
	buttonUrl: string;
	visibility: VisibilityValue;
	onHome: boolean;
	homeFrom: string;
	homeUntil: string;
	sortOrder: string;
};

const HELP: Record<VisibilityValue, string> = {
	private: "Only staff can see it. Use it as a draft.",
	link: "Not listed. Anyone with the link can open it, even without the app.",
	public: "Listed under News in the members app, and on Home if ticked below.",
};

const textArea =
	"w-full rounded-2xl border border-input bg-transparent px-4 py-3 text-base shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

export function PageEditor({ initial }: { initial: EditorValues }) {
	const [state, action, pending] = useActionState<PageFormState, FormData>(
		savePageFormAction,
		{ attempt: 0 },
	);
	const v = state.values;
	const val = (k: keyof EditorValues) =>
		v ? (v[k] ?? "") : String(initial[k] ?? "");
	const onHome = v ? v.onHome === "on" : initial.onHome;
	const bad = (k: string) => (state.field === k ? true : undefined);

	return (
		<form
			action={action}
			key={state.attempt}
			className="flex max-w-3xl flex-col gap-5"
		>
			{initial.id ? <input type="hidden" name="id" value={initial.id} /> : null}
			{state.error ? (
				<p
					role="alert"
					className="rounded-xl bg-destructive/10 p-3 text-destructive text-sm"
				>
					{state.error}
				</p>
			) : null}

			<div className="flex flex-col gap-1.5">
				<label htmlFor="pg-title" className="font-medium text-sm">
					Title
				</label>
				<Input
					id="pg-title"
					name="title"
					required
					maxLength={120}
					defaultValue={val("title")}
					aria-invalid={bad("title")}
					placeholder="Christmas Eve services"
				/>
			</div>

			<div className="flex flex-col gap-1.5">
				<label htmlFor="pg-summary" className="font-medium text-sm">
					Short line (optional)
				</label>
				<Input
					id="pg-summary"
					name="summary"
					maxLength={200}
					defaultValue={val("summary")}
					aria-invalid={bad("summary")}
					placeholder="Shown on the card under the title"
				/>
			</div>

			<label className="flex flex-col gap-1.5">
				<span className="font-medium text-sm">Words</span>
				<textarea
					name="body"
					rows={10}
					maxLength={20000}
					defaultValue={val("body")}
					aria-invalid={bad("body")}
					className={textArea}
				/>
				<span className="text-muted-foreground text-xs">
					Leave a blank line between paragraphs. Web addresses (https://…) turn
					into links by themselves.
				</span>
			</label>

			<fieldset className="grid gap-4 sm:grid-cols-2">
				<legend className="mb-1 font-medium text-sm">Button (optional)</legend>
				<div className="flex flex-col gap-1.5">
					<label
						htmlFor="pg-buttonLabel"
						className="text-muted-foreground text-xs"
					>
						Button words
					</label>
					<Input
						id="pg-buttonLabel"
						name="buttonLabel"
						maxLength={40}
						defaultValue={val("buttonLabel")}
						aria-invalid={bad("buttonLabel")}
						placeholder="Sign up"
					/>
				</div>
				<div className="flex flex-col gap-1.5">
					<label
						htmlFor="pg-buttonUrl"
						className="text-muted-foreground text-xs"
					>
						Opens
					</label>
					<Input
						id="pg-buttonUrl"
						name="buttonUrl"
						maxLength={500}
						defaultValue={val("buttonUrl")}
						aria-invalid={bad("buttonUrl")}
						placeholder="https://… or /my/events"
					/>
				</div>
			</fieldset>

			<VisibilityChoice
				name="visibility"
				defaultValue={(val("visibility") || "private") as VisibilityValue}
				help={HELP}
			/>

			<fieldset className="flex flex-col gap-3 rounded-3xl border border-border p-4">
				<legend className="px-1 font-medium text-sm">Home</legend>
				<label className="flex min-h-11 items-center gap-3">
					<input
						type="checkbox"
						name="onHome"
						defaultChecked={onHome}
						className="size-5 accent-[var(--color-hc-teal)]"
					/>
					<span className="font-semibold">
						Show on the members app Home while Public
					</span>
				</label>
				<div className="grid gap-4 sm:grid-cols-2">
					<div className="flex flex-col gap-1.5">
						<label
							htmlFor="pg-homeFrom"
							className="text-muted-foreground text-xs"
						>
							First day on Home (optional)
						</label>
						<Input
							id="pg-homeFrom"
							type="date"
							name="homeFrom"
							defaultValue={val("homeFrom")}
							aria-invalid={bad("homeFrom")}
						/>
					</div>
					<div className="flex flex-col gap-1.5">
						<label
							htmlFor="pg-homeUntil"
							className="text-muted-foreground text-xs"
						>
							Last day on Home (optional)
						</label>
						<Input
							id="pg-homeUntil"
							type="date"
							name="homeUntil"
							defaultValue={val("homeUntil")}
							aria-invalid={bad("homeUntil")}
						/>
					</div>
				</div>
			</fieldset>

			<details className="rounded-3xl border border-border p-4">
				<summary className="min-h-11 cursor-pointer content-center font-medium text-sm">
					More settings
				</summary>
				<div className="mt-3 grid gap-4 sm:grid-cols-2">
					<div className="flex flex-col gap-1.5">
						<label htmlFor="pg-slug" className="text-muted-foreground text-xs">
							Web address (leave blank to make one from the title)
						</label>
						<Input
							id="pg-slug"
							name="slug"
							maxLength={60}
							defaultValue={val("slug")}
							aria-invalid={bad("slug")}
							placeholder="christmas-eve"
						/>
					</div>
					<div className="flex flex-col gap-1.5">
						<label
							htmlFor="pg-sortOrder"
							className="text-muted-foreground text-xs"
						>
							Order (smaller numbers show first)
						</label>
						<Input
							id="pg-sortOrder"
							type="number"
							name="sortOrder"
							min={-999}
							max={999}
							defaultValue={val("sortOrder") || "0"}
						/>
					</div>
				</div>
			</details>

			<Button type="submit" disabled={pending} className="w-fit">
				{pending ? "Saving…" : "Save"}
			</Button>
		</form>
	);
}
