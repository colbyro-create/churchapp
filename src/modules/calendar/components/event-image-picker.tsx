"use client";

// Event graphic picker (docs/07 § 36).

import { WideImagePicker } from "@/components/media/wide-image-picker";
import {
	removeEventImageAction,
	uploadEventImageAction,
} from "../image-actions";

export function EventImagePicker({
	eventId,
	hasImage,
	repeating,
}: {
	eventId: string;
	hasImage: boolean;
	repeating: boolean;
}) {
	return (
		<WideImagePicker
			id={eventId}
			idField="eventId"
			hasImage={hasImage}
			note={
				repeating ? "Used for every date of this repeating event." : undefined
			}
			upload={uploadEventImageAction}
			remove={removeEventImageAction}
		/>
	);
}
