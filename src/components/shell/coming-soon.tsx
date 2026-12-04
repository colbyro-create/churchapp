import type { LucideIcon } from "lucide-react";

export function ComingSoon({
	icon: Icon,
	title,
	children,
}: {
	icon: LucideIcon;
	title: string;
	children: React.ReactNode;
}) {
	return (
		<div className="mx-auto flex max-w-md flex-col items-center gap-3 rounded-3xl border border-dashed px-6 py-14 text-center">
			<span className="flex size-12 items-center justify-center rounded-2xl bg-hc-teal/15 text-hc-teal">
				<Icon className="size-6" aria-hidden="true" />
			</span>
			<h2 className="font-bold text-lg">{title}</h2>
			<p className="text-muted-foreground text-sm">{children}</p>
			<span className="rounded-full bg-muted px-3 py-1 font-medium text-muted-foreground text-xs">
				Coming soon
			</span>
		</div>
	);
}
