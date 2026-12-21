// Sermons on one topic (docs/07 § 116).

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { getChurchPlace } from "@/modules/calendar/queries";
import { SermonRow } from "@/modules/media/components/sermon-ui";
import { getTopicSermons } from "@/modules/media/queries";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ topic: string }> };

const decode = (t: string) => {
	try {
		return decodeURIComponent(t).slice(0, 40);
	} catch {
		return "";
	}
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
	return { title: decode((await params).topic) || "Topic" };
}

export default async function MyTopicPage({ params }: Props) {
	const topic = decode((await params).topic);
	const user = await getCurrentUser();
	const found = topic ? await getTopicSermons(user, topic) : null;
	if (!found) notFound();
	const { timezone } = await getChurchPlace();
	return (
		<main className="flex flex-col gap-5">
			<BackLink href="/my/media">Sermons</BackLink>
			<h1 className="font-extrabold font-heading text-3xl tracking-tight">
				{found.name}
			</h1>
			<ol className="hc-card flex flex-col p-1.5">
				{found.sermons.map((s) => (
					<li key={s.id}>
						<SermonRow sermon={s} tz={timezone} />
					</li>
				))}
			</ol>
		</main>
	);
}
