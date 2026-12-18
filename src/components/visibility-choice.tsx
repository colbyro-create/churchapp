"use client";

// Private / Link only / Public (docs/07 § 108): the same three choices for
// events, registrations, forms and groups. A plain radio group, so it works
// inside any <form>; pass `value` + `onChange` to control it.

import { Globe, Link2, Lock } from "lucide-react";

export type VisibilityValue = "private" | "link" | "public";

const LOOK = {
	private: { label: "Private", Icon: Lock },
	link: { label: "Link only", Icon: Link2 },
	public: { label: "Public", Icon: Globe },
} as const;

export const VISIBILITY_HELP: Record<VisibilityValue, string> = {
	private: "Only leaders can see it. Use it as a draft to look over and test.",
	link: "Not listed anywhere. Anyone you send the link to can open it.",
	public: "Listed in the members app for everyone.",
};

export function VisibilityChoice({
	name,
	value,
	defaultValue,
	onChange,
	help = VISIBILITY_HELP,
	disabled = [],
	choices = ["private", "link", "public"],
	legend = "Who can see it",
}: {
	name: string;
	value?: VisibilityValue;
	defaultValue?: VisibilityValue;
	onChange?: (v: VisibilityValue) => void;
	/** Words under each choice (e.g. events also go on the website). */
	help?: Partial<Record<VisibilityValue, string>>;
	/** Choices this person can't pick, with why. */
	disabled?: { value: VisibilityValue; why: string }[];
	choices?: VisibilityValue[];
	legend?: string;
}) {
	return (
		<fieldset className="flex flex-col gap-2">
			<legend className="mb-1 font-medium text-sm">{legend}</legend>
			<div className="grid gap-2 sm:grid-cols-3">
				{choices.map((c) => {
					const { label, Icon } = LOOK[c];
					const off = disabled.find((d) => d.value === c);
					return (
						<label
							key={c}
							className="flex min-h-11 cursor-pointer items-start gap-3 rounded-2xl border border-border p-3 has-[:checked]:border-hc-teal has-[:checked]:bg-hc-teal/10 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60"
						>
							<input
								type="radio"
								name={name}
								value={c}
								disabled={!!off}
								{...(value !== undefined
									? { checked: value === c }
									: { defaultChecked: defaultValue === c })}
								onChange={() => onChange?.(c)}
								className="mt-1 accent-[var(--color-hc-teal)]"
							/>
							<span className="min-w-0">
								<span className="flex items-center gap-1.5 font-semibold text-sm">
									<Icon className="size-4" aria-hidden="true" />
									{label}
								</span>
								<span className="block text-muted-foreground text-xs">
									{off ? off.why : (help[c] ?? VISIBILITY_HELP[c])}
								</span>
							</span>
						</label>
					);
				})}
			</div>
		</fieldset>
	);
}

/** A small pill for lists and headers. */
export function VisibilityPill({ value }: { value: VisibilityValue }) {
	const { label, Icon } = LOOK[value];
	const tone =
		value === "public"
			? "bg-hc-teal/15 text-hc-accent"
			: value === "link"
				? "bg-hc-sun/25 text-foreground"
				: "bg-muted text-muted-foreground";
	return (
		<span
			className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold text-xs ${tone}`}
		>
			<Icon className="size-3.5" aria-hidden="true" />
			{label}
		</span>
	);
}

/** Banner shown on members-app pages a leader opens while not public. */
export function PreviewBanner({
	value,
	what = "this",
}: {
	value: VisibilityValue;
	what?: string;
}) {
	if (value === "public") return null;
	return (
		<p
			role="status"
			className="flex items-center gap-2 rounded-2xl bg-hc-sun/30 px-4 py-3 font-semibold text-sm"
		>
			{value === "private" ? (
				<Lock className="size-4 shrink-0" aria-hidden="true" />
			) : (
				<Link2 className="size-4 shrink-0" aria-hidden="true" />
			)}
			{value === "private"
				? `Private — only leaders can see ${what}. Members won't see it until it's Public or Link only.`
				: `Link only — ${what} isn't listed. Anyone with the link can open it.`}
		</p>
	);
}
