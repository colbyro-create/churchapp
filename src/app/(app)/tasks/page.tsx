import { ListChecks } from "lucide-react";
import type { Metadata } from "next";
import { ComingSoon } from "@/components/shell/coming-soon";

export const metadata: Metadata = { title: "Tasks" };

export default function TasksPage() {
	return (
		<ComingSoon icon={ListChecks} title="Your tasks will live here">
			Follow-ups from workflows — like new guests and prayer requests — will
			show up here as a simple to-do list.
		</ComingSoon>
	);
}
