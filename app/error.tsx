"use client";
import { StudioUnavailable } from "@/components/connection-notice";

export default function StudioError({ retry }: { retry: () => void }) {
  // Next's reset() alone would render the same failed server response.
  return <StudioUnavailable retry={retry} />;
}
