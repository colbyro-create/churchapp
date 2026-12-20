// Connections building blocks (docs/07 § 79): one big card per kind of
// thing (Calendar event, Registration, Service plan, Check-in), showing
// what's connected with an Open button, or a list to pick from and a
// Connect button. Server components; the forms post to server actions.

import type { LucideIcon } from "lucide-react";
import { ChevronDown, ChevronRight, Link2Off, Plus } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import type { Choice, Linked } from "../queries";

const selectClass =
	"h-12 w-full min-w-0 rounded-xl border border-input bg-card px-3.5 text-base focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";

type Action = (formData: FormData) => void | Promise<void>;

export function ConnCard(p: {
	icon: LucideIcon;
	title: string;
	hint?: string;
	/** Something is connected: the icon turns solid teal. */
	linked?: boolean;
	children: React.ReactNode;
}) {
	const Icon = p.icon;
	return (
		<section className="flex min-w-0 flex-col gap-4 rounded-3xl border border-border bg-card p-4 sm:p-5">
			<div className="flex items-start gap-3">
				<span
					className={
						p.linked
							? "flex size-12 shrink-0 items-center justify-center rounded-2xl bg-hc-teal text-white"
							: "flex size-12 shrink-0 items-center justify-center rounded-2xl bg-hc-teal/15 text-hc-accent"
					}
				>
					<Icon className="size-6" aria-hidden="true" />
				</span>
				<div className="min-w-0">
					<h2 className="font-bold font-heading text-xl">{p.title}</h2>
					{p.hint ? (
						<p className="text-muted-foreground text-sm">{p.hint}</p>
					) : null}
				</div>
			</div>
			{p.children}
		</section>
	);
}

/** A connected thing: tap to open it. */
export function LinkedItem({ item }: { item: Linked }) {
	return (
		<Link
			href={item.href}
			className="flex min-h-16 items-center gap-3 rounded-2xl border border-hc-teal/40 bg-hc-teal/10 px-4 py-3 transition hover:bg-hc-teal/20"
		>
			<span className="flex min-w-0 flex-1 flex-col">
				<span className="truncate font-bold text-base">{item.name}</span>
				{item.note ? (
					<span className="truncate text-muted-foreground text-sm">
						{item.note}
					</span>
				) : null}
			</span>
			<span className="shrink-0 font-semibold text-hc-accent text-sm">
				Open
			</span>
			<ChevronRight className="size-5 shrink-0 text-hc-accent" aria-hidden />
		</Link>
	);
}

/** Hidden fields + one button. */
export function ActionButton(p: {
	action: Action;
	fields: Record<string, string>;
	label: string;
	variant?: "default" | "outline";
	danger?: boolean;
	icon?: LucideIcon;
}) {
	const Icon = p.icon;
	return (
		<form action={p.action}>
			{Object.entries(p.fields).map(([k, v]) => (
				<input key={k} type="hidden" name={k} value={v} />
			))}
			<Button
				type="submit"
				variant={p.variant ?? "outline"}
				className={p.danger ? "text-destructive" : undefined}
			>
				{Icon ? <Icon aria-hidden /> : null}
				{p.label}
			</Button>
		</form>
	);
}

export function Disconnect(p: {
	action: Action;
	fields: Record<string, string>;
}) {
	return (
		<ActionButton
			action={p.action}
			fields={p.fields}
			label="Disconnect"
			danger
			icon={Link2Off}
		/>
	);
}

/** Pick one from a list, then Connect. */
export function PickForm(p: {
	action: Action;
	fields: Record<string, string>;
	name: string;
	label: string;
	choices: Choice[];
	empty: string;
	button?: string;
	/** Picking is optional: the first option is this ("No service type"). */
	noneLabel?: string;
}) {
	if (!p.choices.length && !p.noneLabel) {
		return <p className="text-muted-foreground text-sm">{p.empty}</p>;
	}
	const id = `pick-${p.name}`;
	return (
		<form action={p.action} className="flex flex-col gap-2">
			{Object.entries(p.fields).map(([k, v]) => (
				<input key={k} type="hidden" name={k} value={v} />
			))}
			<label htmlFor={id} className="font-semibold text-sm">
				{p.label}
			</label>
			<div className="flex flex-col gap-2 sm:flex-row">
				<select
					id={id}
					name={p.name}
					required={!p.noneLabel}
					className={selectClass}
				>
					<option value="">{p.noneLabel ?? "Choose…"}</option>
					{p.choices.map((c) => (
						<option key={c.id} value={c.id}>
							{c.label}
						</option>
					))}
				</select>
				<Button type="submit" className="shrink-0">
					{p.button ?? "Connect"}
				</Button>
			</div>
		</form>
	);
}

export function Or() {
	return (
		<p className="flex items-center gap-3 text-muted-foreground text-xs uppercase tracking-widest">
			<span className="h-px flex-1 bg-border" />
			or
			<span className="h-px flex-1 bg-border" />
		</p>
	);
}

export function Nothing({ text }: { text: string }) {
	return (
		<p className="rounded-2xl bg-muted/60 p-3 text-muted-foreground text-sm">
			{text}
		</p>
	);
}

/**
 * One "Connect …" button that opens the ways to connect (make a new one,
 * or pick one already made). Keeps each card short until it's needed.
 */
export function ConnectMenu({
	label,
	children,
}: {
	label: string;
	children: React.ReactNode;
}) {
	return (
		<details className="group">
			<summary className="inline-flex h-11 w-fit cursor-pointer list-none items-center gap-2 rounded-full bg-primary px-5 font-semibold text-base text-primary-foreground hover:bg-primary/90 [&::-webkit-details-marker]:hidden">
				<Plus className="size-5" aria-hidden />
				{label}
				<ChevronDown
					className="size-4 transition group-open:rotate-180"
					aria-hidden
				/>
			</summary>
			<div className="mt-3 flex flex-col gap-3 rounded-2xl bg-muted/50 p-3 sm:p-4">
				{children}
			</div>
		</details>
	);
}
