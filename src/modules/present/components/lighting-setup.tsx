"use client";

// Production → Lighting → Set up lights (docs/07 § 162): the list of lights,
// each with its DMX address (the number set on the light) and what kind it
// is. Saved all at once; clashing channels are flagged before saving.

import { Plus, Save, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { pillLink } from "@/components/big-tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	channelCount,
	FIXTURE_KINDS,
	type Fixture,
	type FixtureKind,
	KIND_LABEL,
	MAX_FIXTURES,
	newId,
	nextAddress,
	patchProblems,
} from "../lighting";
import { saveLightFixturesAction } from "../lighting-actions";

export function LightingSetup({ initial }: { initial: Fixture[] }) {
	const [rows, setRows] = useState<Fixture[]>(initial);
	const [kind, setKind] = useState<FixtureKind>("drgb");
	const [count, setCount] = useState(1);
	const [name, setName] = useState("");
	const [group, setGroup] = useState("");
	const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
	const [saving, setSaving] = useState(false);
	const [dirty, setDirty] = useState(false);
	const problems = useMemo(() => patchProblems(rows), [rows]);

	function update(id: string, patch: Partial<Fixture>) {
		setRows((r) => r.map((f) => (f.id === id ? { ...f, ...patch } : f)));
		setDirty(true);
	}

	function add() {
		const base = name.trim() || (kind === "dimmer" ? "Dimmer" : "Light");
		let list = rows;
		const n = Math.max(1, Math.min(24, count));
		for (let k = 0; k < n && list.length < MAX_FIXTURES; k++) {
			list = [
				...list,
				{
					id: newId("fx"),
					name: n > 1 ? `${base} ${k + 1}` : base,
					address: nextAddress(list, kind),
					kind,
					group: group.trim(),
				},
			];
		}
		setRows(list);
		setName("");
		setDirty(true);
	}

	async function save() {
		setSaving(true);
		const r = await saveLightFixturesAction(rows);
		setSaving(false);
		if (r.ok) {
			setRows(r.data.fixtures);
			setDirty(false);
			setMsg({ ok: true, text: "Saved. Your looks keep their settings." });
		} else setMsg({ ok: false, text: r.error.message });
	}

	const groups = [...new Set(rows.map((f) => f.group).filter(Boolean))];

	return (
		<div className="flex flex-col gap-5">
			<section className="flex flex-col gap-3 rounded-3xl border bg-card p-5">
				<h2 className="font-bold font-heading text-xl">Add lights</h2>
				<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
					<label className="flex flex-col gap-1 text-sm">
						<span className="font-semibold">What kind</span>
						<select
							value={kind}
							onChange={(e) => setKind(e.target.value as FixtureKind)}
							className="h-11 rounded-xl border bg-background px-3"
						>
							{FIXTURE_KINDS.map((k) => (
								<option key={k} value={k}>
									{KIND_LABEL[k]}
								</option>
							))}
						</select>
					</label>
					<label
						htmlFor="add-light-name"
						className="flex flex-col gap-1 text-sm"
					>
						<span className="font-semibold">Name</span>
						<Input
							id="add-light-name"
							value={name}
							onChange={(e) => setName(e.target.value)}
							placeholder="e.g. Stage wash"
							maxLength={36}
						/>
					</label>
					<label
						htmlFor="add-light-group"
						className="flex flex-col gap-1 text-sm"
					>
						<span className="font-semibold">Group (optional)</span>
						<Input
							id="add-light-group"
							value={group}
							onChange={(e) => setGroup(e.target.value)}
							placeholder="e.g. Stage, House"
							maxLength={30}
							list="light-groups"
						/>
						<datalist id="light-groups">
							{groups.map((g) => (
								<option key={g} value={g} />
							))}
						</datalist>
					</label>
					<label
						htmlFor="add-light-count"
						className="flex flex-col gap-1 text-sm"
					>
						<span className="font-semibold">How many</span>
						<Input
							id="add-light-count"
							type="number"
							min={1}
							max={24}
							value={count}
							onChange={(e) => setCount(Number(e.target.value) || 1)}
						/>
					</label>
				</div>
				<p className="text-muted-foreground text-sm">
					Several of the same light get the next free addresses one after
					another ({channelCount(kind)} channel
					{channelCount(kind) === 1 ? "" : "s"} each). Set each light's own
					address to match, or change the numbers below. Check the light's
					manual for its mode: pick the one with the same number of channels.
				</p>
				<Button
					onClick={add}
					className="self-start"
					disabled={rows.length >= MAX_FIXTURES}
				>
					<Plus className="size-4" aria-hidden="true" />
					Add
				</Button>
			</section>

			{problems.length ? (
				<div
					role="alert"
					className="rounded-2xl bg-hc-coral/10 px-4 py-3 text-hc-coral"
				>
					<p className="font-semibold">Fix these before saving:</p>
					<ul className="list-disc pl-5">
						{problems.map((p) => (
							<li key={p}>{p}</li>
						))}
					</ul>
				</div>
			) : null}

			<section className="flex flex-col gap-3">
				<div className="flex flex-wrap items-center justify-between gap-2">
					<h2 className="font-bold font-heading text-xl">
						Your lights ({rows.length})
					</h2>
					<Button
						onClick={() => void save()}
						disabled={saving || problems.length > 0 || !dirty}
					>
						<Save className="size-4" aria-hidden="true" />
						{saving ? "Saving…" : dirty ? "Save lights" : "Saved"}
					</Button>
				</div>
				{msg ? (
					<p
						role="status"
						className={`rounded-2xl px-4 py-3 ${msg.ok ? "bg-hc-teal/10" : "bg-hc-coral/10 text-hc-coral"}`}
					>
						{msg.text}
					</p>
				) : null}
				{rows.length === 0 ? (
					<p className="rounded-3xl border border-dashed p-8 text-center text-muted-foreground">
						No lights yet. Add them above.
					</p>
				) : (
					<div className="overflow-x-auto rounded-3xl border bg-card">
						<table className="w-full text-left">
							<thead className="border-b text-muted-foreground text-sm">
								<tr>
									<th className="p-3 font-semibold">Name</th>
									<th className="p-3 font-semibold">Kind</th>
									<th className="p-3 font-semibold">Address</th>
									<th className="p-3 font-semibold">Channels</th>
									<th className="p-3 font-semibold">Group</th>
									<th className="p-3">
										<span className="sr-only">Remove</span>
									</th>
								</tr>
							</thead>
							<tbody>
								{[...rows]
									.sort((a, b) => a.address - b.address)
									.map((f) => (
										<tr key={f.id} className="border-b last:border-0">
											<td className="p-2">
												<Input
													value={f.name}
													onChange={(e) =>
														update(f.id, { name: e.target.value })
													}
													maxLength={40}
													aria-label="Name"
													className="min-w-40"
												/>
											</td>
											<td className="p-2">
												<select
													value={f.kind}
													onChange={(e) =>
														update(f.id, {
															kind: e.target.value as FixtureKind,
														})
													}
													aria-label="Kind"
													className="h-11 rounded-xl border bg-background px-3"
												>
													{FIXTURE_KINDS.map((k) => (
														<option key={k} value={k}>
															{KIND_LABEL[k]}
														</option>
													))}
												</select>
											</td>
											<td className="p-2">
												<Input
													type="number"
													min={1}
													max={512}
													value={f.address}
													onChange={(e) =>
														update(f.id, {
															address: Number(e.target.value) || 1,
														})
													}
													aria-label="DMX address"
													className="w-24"
												/>
											</td>
											<td className="whitespace-nowrap p-3 text-muted-foreground tabular-nums">
												{f.address}–{f.address + channelCount(f.kind) - 1}
											</td>
											<td className="p-2">
												<Input
													value={f.group}
													onChange={(e) =>
														update(f.id, { group: e.target.value })
													}
													maxLength={30}
													aria-label="Group"
													list="light-groups"
													className="min-w-28"
												/>
											</td>
											<td className="p-2">
												<button
													type="button"
													className={pillLink}
													onClick={() => {
														setRows((r) => r.filter((x) => x.id !== f.id));
														setDirty(true);
													}}
												>
													<Trash2 className="size-4" aria-hidden="true" />
													Remove
												</button>
											</td>
										</tr>
									))}
							</tbody>
						</table>
					</div>
				)}
			</section>
		</div>
	);
}
