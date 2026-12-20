import { type MessageStatus, STATUS_LABEL } from "../rules";

const TONE: Record<MessageStatus, string> = {
	scheduled: "bg-hc-sun/25",
	sending: "bg-hc-teal/20",
	sent: "bg-hc-teal/20",
	canceled: "bg-muted text-muted-foreground",
};

export function StatusPill({ status }: { status: MessageStatus }) {
	return (
		<span
			className={`rounded-full px-2.5 py-0.5 font-semibold text-xs ${TONE[status]}`}
		>
			{STATUS_LABEL[status]}
		</span>
	);
}
