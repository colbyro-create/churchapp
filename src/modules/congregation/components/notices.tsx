// The two little banners after a form: a friendly "done" and a problem.
export function Notices({ done, msg }: { done?: string; msg?: string }) {
	return (
		<>
			{done ? (
				<p
					role="status"
					className="rounded-xl bg-emerald-500/15 p-3 text-emerald-800 text-sm dark:text-emerald-300"
				>
					{done}
				</p>
			) : null}
			{msg ? (
				<p
					role="alert"
					className="rounded-xl bg-destructive/10 p-3 text-destructive text-sm"
				>
					{msg}
				</p>
			) : null}
		</>
	);
}
