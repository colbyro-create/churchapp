// Header for the Check-ins sub-pages (Stations, Labels, People).

import { PageHeader } from "@/components/page-header";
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
			<PageHeader
				back={{ href: "/checkins", label: "Check-ins" }}
				title={title}
				description={text}
				actions={action}
			/>
		</>
	);
}
