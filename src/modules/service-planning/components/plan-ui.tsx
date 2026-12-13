// Small shared bits for the Plans screens (docs/07 § 59).

export const fieldCls =
	"h-11 w-full min-w-0 rounded-md border border-input bg-background px-3 py-1 text-base shadow-xs focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";

export const areaCls =
	"min-h-20 w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-xs focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";

/** A friendly error passed back as ?msg=. */
export function Msg({ msg }: { msg?: string }) {
	if (!msg) return null;
	return (
		<p
			role="alert"
			className="rounded-xl bg-rose-50 p-3 text-rose-800 text-sm dark:bg-rose-950 dark:text-rose-200"
		>
			{msg}
		</p>
	);
}

/** A green "done" note, e.g. after Fill open spots. */
export function Done({ msg }: { msg?: string }) {
	if (!msg) return null;
	return (
		<p
			role="status"
			className="rounded-xl bg-emerald-50 p-3 text-emerald-900 text-sm dark:bg-emerald-950 dark:text-emerald-100"
		>
			{msg}
		</p>
	);
}

export function Field({
	label,
	htmlFor,
	hint,
	children,
}: {
	label: string;
	htmlFor: string;
	hint?: string;
	children: React.ReactNode;
}) {
	return (
		<div className="flex min-w-0 flex-col gap-1">
			<label htmlFor={htmlFor} className="font-medium text-sm">
				{label}
			</label>
			{children}
			{hint ? <p className="text-muted-foreground text-xs">{hint}</p> : null}
		</div>
	);
}
