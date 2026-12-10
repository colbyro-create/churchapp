import { PageLoading } from "@/components/shell/page-loading";

// Inside the group's tab layout, so the header and tabs stay put.
export default function Loading() {
	return <PageLoading cards={2} />;
}
