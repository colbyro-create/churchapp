// A kids lesson's files and links, as parents see them (docs/07 § 139).
// YouTube links and video files play right on the page; pictures show;
// everything else opens with one big button.
import {
	Download,
	ExternalLink,
	FileText,
	Headphones,
	ImageIcon,
	Link2,
	PlayCircle,
} from "lucide-react";
import { pillLink } from "@/components/big-tabs";
import { formatBytes } from "@/modules/groups/resources-rules";
import type { KidsItem } from "../queries";
import { fileKind, youTubeId } from "../rules";

const fileHref = (id: string, view = false) =>
	`/api/kids-files/${id}${view ? "?view=1" : ""}`;

function ItemHead({
	icon,
	item,
	extra,
}: {
	icon: React.ReactNode;
	item: KidsItem;
	extra?: string | null;
}) {
	return (
		<div className="flex items-start gap-3">
			<span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-hc-teal/15 text-hc-accent">
				{icon}
			</span>
			<div className="min-w-0 flex-1">
				<p className="break-words font-bold font-heading text-lg leading-tight">
					{item.title}
				</p>
				{item.description ? (
					<p className="text-muted-foreground text-sm">{item.description}</p>
				) : null}
				{extra ? (
					<p className="text-muted-foreground text-xs">{extra}</p>
				) : null}
			</div>
		</div>
	);
}

export function KidsWeekItems({ items }: { items: KidsItem[] }) {
	if (!items.length) return null;
	return (
		<ul className="flex flex-col gap-3">
			{items.map((item) => (
				<li key={item.id} className="hc-card flex flex-col gap-3 p-4">
					<KidsItemView item={item} />
				</li>
			))}
		</ul>
	);
}

function KidsItemView({ item }: { item: KidsItem }) {
	if (item.kind === "link" && item.url) {
		const yt = youTubeId(item.url);
		if (yt) {
			return (
				<>
					<ItemHead icon={<PlayCircle className="size-6" />} item={item} />
					<div className="aspect-video w-full overflow-hidden rounded-2xl bg-black">
						<iframe
							src={`https://www.youtube-nocookie.com/embed/${yt}?rel=0&playsinline=1`}
							title={item.title}
							allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
							allowFullScreen
							className="size-full"
						/>
					</div>
				</>
			);
		}
		return (
			<>
				<ItemHead
					icon={<Link2 className="size-6" />}
					item={item}
					extra={new URL(item.url).hostname.replace(/^www\./, "")}
				/>
				<div>
					<a
						href={item.url}
						target="_blank"
						rel="noopener noreferrer"
						className={pillLink}
					>
						<ExternalLink aria-hidden="true" />
						Open
					</a>
				</div>
			</>
		);
	}
	const kind = fileKind(item.fileType);
	const size = item.fileSize ? formatBytes(item.fileSize) : null;
	if (kind === "video") {
		return (
			<>
				<ItemHead icon={<PlayCircle className="size-6" />} item={item} />
				{/* biome-ignore lint/a11y/useMediaCaption: church-made lesson videos have no caption files */}
				<video
					controls
					playsInline
					preload="metadata"
					src={fileHref(item.id, true)}
					className="aspect-video w-full rounded-2xl bg-black"
				/>
			</>
		);
	}
	if (kind === "image") {
		return (
			<>
				<ItemHead icon={<ImageIcon className="size-6" />} item={item} />
				<a href={fileHref(item.id, true)} target="_blank" rel="noopener">
					{/* biome-ignore lint/performance/noImgElement: signed storage link */}
					<img
						src={fileHref(item.id, true)}
						alt={item.title}
						className="max-h-[28rem] w-full rounded-2xl object-contain"
					/>
				</a>
			</>
		);
	}
	if (kind === "audio") {
		return (
			<>
				<ItemHead
					icon={<Headphones className="size-6" />}
					item={item}
					extra={size}
				/>
				{/* biome-ignore lint/a11y/useMediaCaption: lesson songs and audio have no caption files */}
				<audio
					controls
					preload="none"
					src={fileHref(item.id, true)}
					className="w-full"
				/>
			</>
		);
	}
	return (
		<>
			<ItemHead
				icon={<FileText className="size-6" />}
				item={item}
				extra={[item.fileName, size].filter(Boolean).join(" · ")}
			/>
			<div className="flex flex-wrap gap-2">
				{kind === "pdf" ? (
					<a
						href={fileHref(item.id, true)}
						target="_blank"
						rel="noopener"
						className={pillLink}
					>
						<ExternalLink aria-hidden="true" />
						Open
					</a>
				) : null}
				<a href={fileHref(item.id)} className={pillLink}>
					<Download aria-hidden="true" />
					Download
				</a>
			</div>
		</>
	);
}
