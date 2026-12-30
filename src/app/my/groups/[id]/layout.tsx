// Heart City Prayer isn't a group: its old group addresses open the prayer
// board instead (docs/07 § 160).
import { redirect } from "next/navigation";
import { isChurchWideGroup } from "@/modules/groups/chat-queries";

export default async function MyGroupLayout({
	params,
	children,
}: {
	params: Promise<{ id: string }>;
	children: React.ReactNode;
}) {
	const { id } = await params;
	if (await isChurchWideGroup(id)) redirect("/my/prayer/board");
	return children;
}
