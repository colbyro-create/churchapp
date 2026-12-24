// Backdrops now live in the media library's Backdrops folder (docs/07 § 126).
import { redirect } from "next/navigation";

export default function BackdropsPage() {
	redirect("/slides/media?folder=folder-backdrops");
}
