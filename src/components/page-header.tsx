import { BackLink } from "@/components/back-link";

/** The page title style every leader page uses (docs/07 § 123). */
export const PAGE_TITLE =
	"break-words font-extrabold font-heading text-3xl tracking-tight";

/**
 * One page header for the whole leader app (docs/07 § 123): an optional
 * back button on top, then the title (and a line or two about the page)
 * on the left and the page's main buttons on the right. On a phone the
 * buttons wrap under the title.
 */
export function PageHeader({
	title,
	description,
	back,
	actions,
	meta,
	icon,
	className = "",
}: {
	title: React.ReactNode;
	description?: React.ReactNode;
	back?: { href: string; label: React.ReactNode };
	actions?: React.ReactNode;
	/** Small badges or facts shown under the description. */
	meta?: React.ReactNode;
	/** A picture or icon left of the title. */
	icon?: React.ReactNode;
	className?: string;
}) {
	return (
		<header className={`flex flex-col gap-3 ${className}`}>
			{back ? <BackLink href={back.href}>{back.label}</BackLink> : null}
			<div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
				<div className="flex min-w-0 flex-1 basis-64 items-center gap-4">
					{icon ? <div className="shrink-0">{icon}</div> : null}
					<div className="min-w-0">
						<h1 className={PAGE_TITLE}>{title}</h1>
						{description ? (
							<div className="mt-1 text-base text-muted-foreground">
								{description}
							</div>
						) : null}
						{meta ? (
							<div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
								{meta}
							</div>
						) : null}
					</div>
				</div>
				{actions ? (
					<div className="flex flex-wrap items-center gap-2 print:hidden">
						{actions}
					</div>
				) : null}
			</div>
		</header>
	);
}
