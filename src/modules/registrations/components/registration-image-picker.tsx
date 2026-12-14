"use client";

// Registration picture picker (docs/07 § 97). Leader app only.

import { WideImagePicker } from "@/components/media/wide-image-picker";
import {
	removeRegistrationImageAction,
	uploadRegistrationImageAction,
} from "../image-actions";

export function RegistrationImagePicker({
	registrationId,
	hasImage,
}: {
	registrationId: string;
	hasImage: boolean;
}) {
	return (
		<WideImagePicker
			id={registrationId}
			idField="registrationId"
			hasImage={hasImage}
			upload={uploadRegistrationImageAction}
			remove={removeRegistrationImageAction}
		/>
	);
}
