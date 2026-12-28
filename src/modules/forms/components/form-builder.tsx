"use client";

// Full-page form builder (docs/07 § 135). Left: the form as people will see
// it — tap a question to edit it right there, drag the grip to reorder.
// Right: "Add a field" — profile fields (saved on the person's profile),
// workflow questions (an answer adds the person to a workflow) and basic
// fields. Every change saves straight away; the page refreshes from the
// server so what you see is what's stored.

import {
	ArrowDown,
	ArrowUp,
	ChevronDown,
	GitBranch,
	GripVertical,
	Lock,
	Plus,
	Trash2,
	UserRound,
	Workflow,
	X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { moveInOrder } from "@/modules/service-planning/plan-rules";
import {
	addPaletteFieldAction,
	removeFieldAction,
	reorderFieldsAction,
	saveFieldAction,
	saveFormBasicsAction,
} from "../actions";
import {
	conditionChoices,
	type FieldType,
	fieldTypeLabel,
	hasChoices,
	isLocked,
	PALETTE,
	PALETTE_GROUPS,
	type PaletteKey,
	PERSON_FIELDS,
	type PersonField,
	readShowIf,
	readWorkflowMap,
} from "../rules";

export type BuilderField = {
	id: string;
	label: string;
	help: string | null;
	type: FieldType;
	options: string[];
	required: boolean;
	mapsTo: PersonField | null;
	workflowMap: unknown;
	showIf: unknown;
};

type Choice = { id: string; name: string };

const area =
	"min-h-20 w-full rounded-xl border border-input bg-transparent px-3 py-2 text-base shadow-xs focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";
const select =
	"h-11 w-full rounded-xl border border-input bg-background px-3 text-base";

const answerName = (v: string) => (v === "yes" ? "Yes" : v === "no" ? "No" : v);

export function FormBuilder({
	form,
	fields,
	workflows,
}: {
	form: { id: string; title: string; description: string | null };
	fields: BuilderField[];
	workflows: Choice[];
}) {
	const router = useRouter();
	const [selected, setSelected] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [pending, start] = useTransition();
	// Drag to reorder.
	const [order, setOrder] = useState(() => fields.map((f) => f.id));
	const [dragId, setDragId] = useState<string | null>(null);
	const listRef = useRef<HTMLOListElement>(null);
	const startOrder = useRef<string[]>([]);
	const fieldKey = fields.map((f) => f.id).join();
	useEffect(() => {
		setOrder(fieldKey ? fieldKey.split(",") : []);
	}, [fieldKey]);
	const byId = new Map(fields.map((f) => [f.id, f]));
	const shown = order.map((x) => byId.get(x)).filter((f) => f !== undefined);

	function act<T>(
		fn: () => Promise<
			{ ok: true; data: T } | { ok: false; error: { message: string } }
		>,
		after?: (data: T) => void,
	) {
		setError(null);
		start(async () => {
			const r = await fn();
			if (!r.ok) {
				setError(r.error.message);
				return;
			}
			after?.(r.data);
			router.refresh();
		});
	}

	function add(key: PaletteKey) {
		act(
			() => addPaletteFieldAction({ formId: form.id, key }),
			(d) => setSelected(d.id),
		);
	}

	function saveOrder(ids: string[], before: string[]) {
		setError(null);
		start(async () => {
			const r = await reorderFieldsAction({ formId: form.id, ids });
			if (!r.ok) {
				setOrder(before);
				setError(r.error.message);
				return;
			}
			router.refresh();
		});
	}

	function onDown(e: React.PointerEvent<HTMLButtonElement>, id: string) {
		if (pending) return;
		e.preventDefault();
		e.currentTarget.setPointerCapture(e.pointerId);
		startOrder.current = order;
		setDragId(id);
	}
	function onMove(e: React.PointerEvent<HTMLButtonElement>) {
		if (!dragId || !listRef.current) return;
		const y = e.clientY;
		if (y < 80) window.scrollBy(0, -12);
		else if (y > window.innerHeight - 80) window.scrollBy(0, 12);
		const others = [
			...listRef.current.querySelectorAll<HTMLLIElement>("li[data-id]"),
		].filter((li) => li.dataset.id !== dragId);
		let to = others.length;
		for (const [i, li] of others.entries()) {
			const r = li.getBoundingClientRect();
			if (y < r.top + r.height / 2) {
				to = i;
				break;
			}
		}
		const next = moveInOrder(order, dragId, to);
		if (next.join() !== order.join()) setOrder(next);
	}
	function onUp() {
		if (!dragId) return;
		setDragId(null);
		const before = startOrder.current;
		if (order.join() !== before.join()) saveOrder(order, before);
	}
	function nudge(id: string, dir: -1 | 1) {
		const i = order.indexOf(id);
		const next = moveInOrder(order, id, i + dir);
		if (next.join() === order.join()) return;
		const before = order;
		setOrder(next);
		saveOrder(next, before);
	}

	return (
		<div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
			<div className="flex min-w-0 flex-col gap-3">
				{error ? (
					<p
						role="alert"
						className="rounded-2xl border border-destructive/40 bg-destructive/10 p-3 text-sm"
					>
						{error}
					</p>
				) : null}
				<Basics form={form} onSaved={() => router.refresh()} />
				<ol ref={listRef} className="flex flex-col gap-3">
					{shown.map((f, i) => {
						const open = selected === f.id;
						return (
							<li
								key={f.id}
								data-id={f.id}
								className={`rounded-2xl border bg-card transition-shadow ${
									open
										? "border-hc-teal shadow-md ring-2 ring-hc-teal/30"
										: "border-border"
								} ${dragId === f.id ? "opacity-70 shadow-lg" : ""}`}
							>
								<div className="flex items-start gap-1 p-2">
									<button
										type="button"
										aria-label={`Drag to move “${f.label}”`}
										onPointerDown={(e) => onDown(e, f.id)}
										onPointerMove={onMove}
										onPointerUp={onUp}
										onPointerCancel={onUp}
										className="mt-1 flex size-11 shrink-0 cursor-grab touch-none items-center justify-center rounded-xl text-muted-foreground hover:bg-muted active:cursor-grabbing"
									>
										<GripVertical className="size-5" aria-hidden />
									</button>
									<button
										type="button"
										onClick={() => setSelected(open ? null : f.id)}
										aria-expanded={open}
										className="min-w-0 flex-1 rounded-xl p-2 text-left hover:bg-muted/50"
									>
										<Preview f={f} fields={fields} workflows={workflows} />
									</button>
								</div>
								{open ? (
									<Editor
										key={JSON.stringify(f)}
										f={f}
										earlier={shown.slice(0, i)}
										workflows={workflows}
										pending={pending}
										first={i === 0}
										last={i === shown.length - 1}
										onNudge={(d) => nudge(f.id, d)}
										onSave={(input) =>
											act(() => saveFieldAction({ id: f.id, ...input }))
										}
										onRemove={() =>
											act(
												() => removeFieldAction({ id: f.id }),
												() => setSelected(null),
											)
										}
										onClose={() => setSelected(null)}
									/>
								) : null}
							</li>
						);
					})}
				</ol>
				<p className="px-2 text-muted-foreground text-sm">
					Tap a question to change it. Add more from{" "}
					<span className="hidden lg:inline">the right</span>
					<span className="lg:hidden">the list below</span>.
				</p>
			</div>

			<aside className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 lg:sticky lg:top-4">
				<h2 className="font-bold font-heading text-lg">Add a field</h2>
				{PALETTE_GROUPS.map((g) => (
					<section key={g.group} className="flex flex-col gap-2">
						<div>
							<h3 className="flex items-center gap-1.5 font-semibold">
								{g.group === "profile" ? (
									<UserRound className="size-4 text-hc-accent" aria-hidden />
								) : g.group === "workflow" ? (
									<Workflow className="size-4 text-hc-coral" aria-hidden />
								) : null}
								{g.label}
							</h3>
							<p className="text-muted-foreground text-xs">{g.hint}</p>
						</div>
						<div className="grid grid-cols-2 gap-2">
							{PALETTE.filter((p) => p.group === g.group).map((p) => {
								const taken =
									p.make.mapsTo !== null &&
									fields.some((f) => f.mapsTo === p.make.mapsTo);
								return (
									<button
										key={p.key}
										type="button"
										disabled={pending || taken}
										onClick={() => add(p.key)}
										className="flex min-h-11 items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-left font-medium text-sm hover:border-hc-teal hover:bg-hc-teal/10 disabled:opacity-40"
										title={taken ? "Already on this form" : undefined}
									>
										<Plus className="size-4 shrink-0" aria-hidden />
										{p.label}
									</button>
								);
							})}
						</div>
					</section>
				))}
				<details className="rounded-xl border border-border p-3 text-sm">
					<summary className="cursor-pointer font-semibold">
						Tips for a great form
					</summary>
					<ul className="mt-2 flex list-disc flex-col gap-1.5 pl-5 text-muted-foreground">
						<li>
							Keep it short — 5 to 7 questions. Long forms are the top reason
							people quit.
						</li>
						<li>
							Ask for phone too, so someone can text a welcome the same day.
						</li>
						<li>
							Use one “I&rsquo;d like to…” workflow question for next steps
							(baptism, a group, serving, prayer) — each answer starts its own
							follow-up.
						</li>
						<li>
							Use “Only show this when…” for follow-ups, like “How did you hear
							about us?” only for first-time guests.
						</li>
						<li>
							In the thank-you message (Settings), say what happens next and
							when.
						</li>
					</ul>
				</details>
				<p className="flex items-start gap-1.5 rounded-xl bg-muted p-3 text-muted-foreground text-xs">
					<Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden />
					First name, last name and email are always asked, so every answer can
					be matched to a person.
				</p>
			</aside>
		</div>
	);
}

/** The form's title and description, typed right on the page. */
function Basics({
	form,
	onSaved,
}: {
	form: { id: string; title: string; description: string | null };
	onSaved: () => void;
}) {
	const [title, setTitle] = useState(form.title);
	const [description, setDescription] = useState(form.description ?? "");
	const [msg, setMsg] = useState<string | null>(null);
	const [, start] = useTransition();
	function save() {
		if (
			title.trim() === form.title &&
			description.trim() === (form.description ?? "")
		)
			return;
		start(async () => {
			const r = await saveFormBasicsAction({
				id: form.id,
				title,
				description,
			});
			setMsg(r.ok ? "Saved" : r.error.message);
			if (r.ok) onSaved();
		});
	}
	return (
		<section className="flex flex-col gap-2 rounded-2xl border-hc-teal border-t-8 bg-card p-4 shadow-xs">
			<label className="sr-only" htmlFor="form-title">
				Form title
			</label>
			<input
				id="form-title"
				value={title}
				maxLength={120}
				onChange={(e) => setTitle(e.target.value)}
				onBlur={save}
				className="w-full rounded-lg bg-transparent px-1 font-bold font-heading text-2xl outline-none focus:bg-muted/50"
			/>
			<label className="sr-only" htmlFor="form-description">
				Description
			</label>
			<textarea
				id="form-description"
				value={description}
				rows={2}
				maxLength={2000}
				placeholder="Add a short welcome or description (optional)"
				onChange={(e) => setDescription(e.target.value)}
				onBlur={save}
				className="w-full resize-y rounded-lg bg-transparent px-1 text-base text-muted-foreground outline-none focus:bg-muted/50"
			/>
			{msg ? (
				<p className="text-muted-foreground text-xs" aria-live="polite">
					{msg}
				</p>
			) : null}
		</section>
	);
}

/** How the question looks on the form, plus small tags. */
function Preview({
	f,
	fields,
	workflows,
}: {
	f: BuilderField;
	fields: BuilderField[];
	workflows: Choice[];
}) {
	const map = readWorkflowMap(f.workflowMap);
	const cond = readShowIf(f.showIf);
	const condOn = cond ? fields.find((x) => x.id === cond.fieldId) : undefined;
	const wfName = (id: string) =>
		workflows.find((w) => w.id === id)?.name ?? "a workflow";
	const profile = f.mapsTo
		? PERSON_FIELDS.find((p) => p.value === f.mapsTo)?.label
		: null;
	if (f.type === "heading")
		return (
			<div>
				<p className="font-bold font-heading text-lg">{f.label}</p>
				{f.help ? (
					<p className="text-muted-foreground text-sm">{f.help}</p>
				) : null}
				<Tags>
					<Tag>Section heading</Tag>
					{condOn ? <CondTag on={condOn.label} /> : null}
				</Tags>
			</div>
		);
	return (
		<div className="flex flex-col gap-2">
			<p className="font-semibold">
				{f.label}
				{f.required ? <span className="text-rose-600"> *</span> : null}
			</p>
			{f.help ? (
				<p className="-mt-1 text-muted-foreground text-sm">{f.help}</p>
			) : null}
			<Sample f={f} />
			<Tags>
				{isLocked(f) ? (
					<Tag>
						<Lock className="size-3" aria-hidden /> Always asked
					</Tag>
				) : null}
				{profile && !isLocked(f) ? (
					<Tag tone="teal">
						<UserRound className="size-3" aria-hidden /> Profile: {profile}
					</Tag>
				) : null}
				{map
					? Object.keys(map).length === 0
						? [
								<Tag key="none" tone="coral">
									<Workflow className="size-3" aria-hidden /> Workflow question
									— pick a workflow
								</Tag>,
							]
						: Object.entries(map).map(([ans, wf]) => (
								<Tag key={ans} tone="coral">
									<Workflow className="size-3" aria-hidden />
									{f.type === "single_checkbox" ? "Ticked" : answerName(ans)} →{" "}
									{wfName(wf)}
								</Tag>
							))
					: null}
				{condOn ? <CondTag on={condOn.label} /> : null}
				{!profile && !map && !isLocked(f) ? (
					<Tag>{fieldTypeLabel(f.type)}</Tag>
				) : null}
			</Tags>
		</div>
	);
}

function Sample({ f }: { f: BuilderField }) {
	const box =
		"rounded-xl border border-input bg-background px-3 py-2 text-muted-foreground text-sm";
	if (f.type === "single_checkbox")
		return (
			<span className="flex items-center gap-2 text-sm">
				<span className="size-5 rounded border border-input" /> Yes
			</span>
		);
	if (f.type === "yes_no")
		return (
			<span className="flex gap-2 text-sm">
				<span className={box}>Yes</span>
				<span className={box}>No</span>
			</span>
		);
	if (f.type === "choice" || f.type === "checkboxes")
		return (
			<span className="flex flex-col gap-1 text-sm">
				{f.options.slice(0, 6).map((o) => (
					<span key={o} className="flex items-center gap-2">
						<span
							className={`size-4 border border-input ${f.type === "choice" ? "rounded-full" : "rounded"}`}
						/>
						{o}
					</span>
				))}
				{f.options.length > 6 ? (
					<span className="text-muted-foreground">
						+{f.options.length - 6} more
					</span>
				) : null}
			</span>
		);
	if (f.type === "dropdown")
		return (
			<span className={`${box} flex items-center justify-between`}>
				{f.options[0] ?? "Pick one"} <ChevronDown className="size-4" />
			</span>
		);
	if (f.type === "address")
		return (
			<span className="grid gap-1 sm:grid-cols-4">
				<span className={`${box} sm:col-span-4`}>Street</span>
				<span className={`${box} sm:col-span-2`}>City</span>
				<span className={box}>State</span>
				<span className={box}>ZIP</span>
			</span>
		);
	if (f.type === "long_text") return <span className={`${box} h-16`} />;
	return (
		<span className={`${box} block min-h-10 max-w-sm`}>
			{f.type === "date"
				? "mm/dd/yyyy"
				: f.type === "email"
					? "name@example.com"
					: f.type === "phone"
						? "(555) 555-0123"
						: " "}
		</span>
	);
}

function Tags({ children }: { children: React.ReactNode }) {
	return <span className="flex flex-wrap gap-1.5">{children}</span>;
}
function Tag({
	children,
	tone,
}: {
	children: React.ReactNode;
	tone?: "teal" | "coral" | "sun";
}) {
	const c =
		tone === "teal"
			? "bg-hc-teal/15 text-hc-accent"
			: tone === "coral"
				? "bg-hc-coral/15 text-foreground"
				: tone === "sun"
					? "bg-hc-sun/25 text-foreground"
					: "bg-muted text-muted-foreground";
	return (
		<span
			className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium text-xs ${c}`}
		>
			{children}
		</span>
	);
}
function CondTag({ on }: { on: string }) {
	return (
		<Tag tone="sun">
			<GitBranch className="size-3" aria-hidden /> Shown if “
			{on.length > 30 ? `${on.slice(0, 29)}…` : on}”
		</Tag>
	);
}

type SaveInput = {
	label: string;
	help: string;
	required: boolean;
	options: string[];
	workflowMap: Record<string, string> | null;
	showIf: { fieldId: string; values: string[] } | null;
};

function Editor({
	f,
	earlier,
	workflows,
	pending,
	first,
	last,
	onNudge,
	onSave,
	onRemove,
	onClose,
}: {
	f: BuilderField;
	earlier: BuilderField[];
	workflows: Choice[];
	pending: boolean;
	first: boolean;
	last: boolean;
	onNudge: (dir: -1 | 1) => void;
	onSave: (input: SaveInput) => void;
	onRemove: () => void;
	onClose: () => void;
}) {
	const locked = isLocked(f);
	const fixed = f.mapsTo === "gender" || f.mapsTo === "marital_status";
	const isWorkflow = readWorkflowMap(f.workflowMap) !== null;
	const [label, setLabel] = useState(f.label);
	const [help, setHelp] = useState(f.help ?? "");
	const [required, setRequired] = useState(f.required);
	const [options, setOptions] = useState<string[]>(
		f.options.length ? f.options : [""],
	);
	const [map, setMap] = useState<Record<string, string>>(
		readWorkflowMap(f.workflowMap) ?? {},
	);
	const cond0 = readShowIf(f.showIf);
	const [condOn, setCondOn] = useState(cond0 !== null);
	const [condField, setCondField] = useState(cond0?.fieldId ?? "");
	const [condValues, setCondValues] = useState<string[]>(cond0?.values ?? []);
	const condSources = earlier.filter((x) => conditionChoices(x).length > 0);
	const condSrc = condSources.find((x) => x.id === condField);
	const answers =
		f.type === "single_checkbox"
			? ["yes"]
			: options.map((o) => o.trim()).filter(Boolean);

	function save() {
		onSave({
			label,
			help,
			required,
			options: hasChoices(f.type) && !fixed ? options : [],
			workflowMap: isWorkflow
				? Object.fromEntries(
						Object.entries(map).filter(([k, v]) => v && answers.includes(k)),
					)
				: null,
			showIf:
				condOn && condField && condValues.length
					? { fieldId: condField, values: condValues }
					: null,
		});
	}

	return (
		<div className="flex flex-col gap-4 border-border border-t p-4">
			<label htmlFor={`q-${f.id}`} className="grid gap-1 text-sm">
				<span className="font-medium">
					{f.type === "heading" ? "Heading" : "Question"}
				</span>
				<Input
					id={`q-${f.id}`}
					value={label}
					maxLength={200}
					onChange={(e) => setLabel(e.target.value)}
				/>
			</label>
			<label className="grid gap-1 text-sm">
				<span className="font-medium">
					{f.type === "heading" ? "Text under it" : "Help text"}{" "}
					<span className="font-normal text-muted-foreground">(optional)</span>
				</span>
				<textarea
					value={help}
					rows={2}
					maxLength={500}
					onChange={(e) => setHelp(e.target.value)}
					className={area}
				/>
			</label>

			{hasChoices(f.type) ? (
				<fieldset className="flex flex-col gap-2">
					<legend className="mb-1 font-medium text-sm">
						{isWorkflow ? "Choices and where they go" : "Choices"}
					</legend>
					{fixed ? (
						<p className="text-muted-foreground text-sm">
							{f.options.join(", ")} — these match the profile, so they
							can&rsquo;t be changed.
						</p>
					) : (
						<>
							{options.map((o, i) => (
								<div
									// biome-ignore lint/suspicious/noArrayIndexKey: rows are edited in place by position.
									key={i}
									className="flex flex-col gap-2 rounded-xl border border-border p-2 sm:flex-row sm:items-center"
								>
									<Input
										value={o}
										maxLength={100}
										aria-label={`Choice ${i + 1}`}
										onChange={(e) => {
											const next = [...options];
											const old = next[i];
											next[i] = e.target.value;
											setOptions(next);
											// Keep this choice's workflow when its words change.
											if (map[old]) {
												const m = { ...map };
												m[e.target.value] = m[old];
												delete m[old];
												setMap(m);
											}
										}}
										className="sm:flex-1"
									/>
									{isWorkflow ? (
										<WorkflowPick
											value={map[o.trim()] ?? ""}
											workflows={workflows}
											onChange={(v) => setMap({ ...map, [o.trim()]: v })}
											label={`Workflow for “${o || `choice ${i + 1}`}”`}
										/>
									) : null}
									<Button
										type="button"
										size="icon"
										variant="ghost"
										aria-label={`Remove choice ${i + 1}`}
										disabled={options.length <= 1}
										onClick={() =>
											setOptions(options.filter((_, j) => j !== i))
										}
									>
										<X className="size-4" />
									</Button>
								</div>
							))}
							<div>
								<Button
									type="button"
									variant="outline"
									size="sm"
									onClick={() => setOptions([...options, ""])}
								>
									<Plus className="size-4" /> Add a choice
								</Button>
							</div>
						</>
					)}
				</fieldset>
			) : null}

			{isWorkflow && f.type === "single_checkbox" ? (
				<div className="grid gap-1 text-sm">
					<span className="font-medium">
						When someone ticks this, add them to
					</span>
					<WorkflowPick
						value={map.yes ?? ""}
						workflows={workflows}
						onChange={(v) => setMap({ yes: v })}
						label="Workflow when ticked"
					/>
				</div>
			) : null}
			{isWorkflow ? (
				<p className="text-muted-foreground text-xs">
					They&rsquo;re added to the first step once the form is sent (once per
					workflow, even if several answers pick it). Children are added as
					staff-only cards and never emailed.
					{workflows.length === 0
						? " No workflows with steps yet — make one under People → Workflows."
						: ""}
				</p>
			) : null}

			{f.type !== "heading" ? (
				<label className="flex min-h-11 items-center gap-3 text-sm">
					<input
						type="checkbox"
						checked={locked ? true : required}
						disabled={locked}
						onChange={(e) => setRequired(e.target.checked)}
						className="size-5 accent-hc-teal"
					/>
					<span className="font-medium">Required</span>
					{locked ? (
						<span className="text-muted-foreground">
							(always — name and email find the person)
						</span>
					) : null}
				</label>
			) : null}

			{!locked ? (
				<div className="flex flex-col gap-2 rounded-xl bg-muted/60 p-3">
					<label className="flex min-h-11 items-center gap-3 text-sm">
						<input
							type="checkbox"
							checked={condOn}
							disabled={condSources.length === 0}
							onChange={(e) => setCondOn(e.target.checked)}
							className="size-5 accent-hc-teal"
						/>
						<span className="font-medium">Only show this when…</span>
						{condSources.length === 0 ? (
							<span className="text-muted-foreground text-xs">
								(needs an earlier yes/no or choice question)
							</span>
						) : null}
					</label>
					{condOn && condSources.length > 0 ? (
						<>
							<select
								value={condField}
								onChange={(e) => {
									setCondField(e.target.value);
									setCondValues([]);
								}}
								className={select}
								aria-label="Earlier question"
							>
								<option value="">Pick an earlier question</option>
								{condSources.map((x) => (
									<option key={x.id} value={x.id}>
										{x.label}
									</option>
								))}
							</select>
							{condSrc ? (
								<div className="flex flex-wrap gap-2">
									<span className="w-full text-muted-foreground text-xs">
										…the answer is any of:
									</span>
									{conditionChoices(condSrc).map((v) => (
										<label
											key={v}
											className="flex min-h-11 items-center gap-2 rounded-full border border-border bg-background px-3 text-sm"
										>
											<input
												type="checkbox"
												checked={condValues.includes(v)}
												onChange={(e) =>
													setCondValues(
														e.target.checked
															? [...condValues, v]
															: condValues.filter((x) => x !== v),
													)
												}
												className="size-4 accent-hc-teal"
											/>
											{condSrc.type === "single_checkbox"
												? "Ticked"
												: answerName(v)}
										</label>
									))}
								</div>
							) : null}
						</>
					) : null}
				</div>
			) : null}

			<div className="flex flex-wrap items-center gap-2">
				<Button type="button" onClick={save} disabled={pending}>
					{pending ? "Saving…" : "Save"}
				</Button>
				<Button type="button" variant="outline" onClick={onClose}>
					Close
				</Button>
				<Button
					type="button"
					size="icon"
					variant="ghost"
					disabled={first || pending}
					onClick={() => onNudge(-1)}
					aria-label="Move up"
				>
					<ArrowUp className="size-4" />
				</Button>
				<Button
					type="button"
					size="icon"
					variant="ghost"
					disabled={last || pending}
					onClick={() => onNudge(1)}
					aria-label="Move down"
				>
					<ArrowDown className="size-4" />
				</Button>
				{!locked ? (
					<Button
						type="button"
						variant="ghost"
						className="ml-auto text-rose-600"
						disabled={pending}
						onClick={() => {
							if (
								window.confirm(
									"Remove this question? Answers already sent keep it.",
								)
							)
								onRemove();
						}}
					>
						<Trash2 className="size-4" /> Remove
					</Button>
				) : null}
			</div>
		</div>
	);
}

function WorkflowPick({
	value,
	workflows,
	onChange,
	label,
}: {
	value: string;
	workflows: Choice[];
	onChange: (v: string) => void;
	label: string;
}) {
	return (
		<select
			value={value}
			onChange={(e) => onChange(e.target.value)}
			aria-label={label}
			className={`${select} sm:max-w-64`}
		>
			<option value="">No workflow</option>
			{workflows.map((w) => (
				<option key={w.id} value={w.id}>
					→ {w.name}
				</option>
			))}
		</select>
	);
}
