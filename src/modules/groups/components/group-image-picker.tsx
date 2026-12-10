"use client";

// Group picture picker (docs/07 § 37). Leader app only.

import { WideImagePicker } from "@/components/media/wide-image-picker";
import {
	removeGroupImageAction,
	uploadGroupImageAction,
} from "../image-actions";

export function GroupImagePicker({
	groupId,
	hasImage,
}: {
	groupId: string;
	hasImage: boolean;
}) {
	return (
		<WideImagePicker
			id={groupId}
			idField="groupId"
			hasImage={hasImage}
			upload={uploadGroupImageAction}
			remove={removeGroupImageAction}
		/>
	);
}
