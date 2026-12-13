// Header for the Check-ins sub-pages (Stations, Labels, People).

import { BackLink } from "@/components/back-link";
import { CheckinsTabs } from "./checkins-tabs";

export function CheckinsSubHeader({
	title,
	text,
	action,
}: {
	title: string;
	text: string;
	action?: React.ReactNode;
}) {
	return (
		<>
			<CheckinsTabs active="checkins" />
			<header className="flex flex-wrap items-end justify-between gap-3">
				<div className="min-w-0">
					<BackLink href="/checkins">Check-ins</BackLink>
					<h1 className="font-extrabold font-heading text-2xl tracking-tight sm:text-3xl">
						{title}
					</h1>
					<p className="text-muted-foreground text-sm">{text}</p>
				</div>
				{action}
			</header>
		</>
	);
}
