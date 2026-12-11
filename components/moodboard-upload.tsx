"use client";

import { useRef, useState } from "react";
import { ImagePlus, X } from "lucide-react";
import { requestJson } from "./booking-api";

export type Moodboard = { fileName: string; storageKey: string };
type UploadGrant = {
  url: string;
  headers: Record<string, string>;
  ticket: string;
};
const formats = ["image/jpeg", "image/png", "image/webp"];

export function MoodboardUpload({
  items,
  onChange,
  onBusy,
}: {
  items: Moodboard[];
  onChange: (items: Moodboard[]) => void;
  onBusy: (busy: boolean) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState("");
  async function upload(files: File[]) {
    if (!files.length) return;
    if (items.length + files.length > 3) {
      setNotice("Choose up to three images in total.");
      return;
    }
    const invalid = files.find(
      (file) =>
        !formats.includes(file.type) ||
        file.size < 1 ||
        file.size > 5 * 1024 * 1024,
    );
    if (invalid) {
      setNotice(`Choose a JPEG, PNG, or WebP up to 5 MB for ${invalid.name}.`);
      return;
    }
    setUploading(true);
    onBusy(true);
    const complete = [...items];
    try {
      for (const file of files) {
        setNotice(`Uploading ${file.name}…`);
        const grant = await requestJson<UploadGrant>("/api/uploads/moodboard", {
          fileName: file.name,
          contentType: file.type,
          size: file.size,
        });
        const uploaded = await fetch(grant.url, {
          method: "PUT",
          headers: grant.headers,
          body: file,
        });
        if (!uploaded.ok)
          throw new Error("The image upload failed. Please try again.");
        complete.push(
          await requestJson<Moodboard>("/api/uploads/moodboard/complete", {
            ticket: grant.ticket,
          }),
        );
        onChange([...complete]);
      }
      setNotice("Images attached.");
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : "Could not upload this image.",
      );
    } finally {
      setUploading(false);
      onBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }
  return (
    <div className="bs-moodboard">
      <div className="bs-field-label">
        Moodboard <span>Optional</span>
      </div>
      <p id="moodboard-hint">
        Up to 3 private images. JPEG, PNG or WebP, 5 MB each.
      </p>
      {items.length > 0 && (
        <ul>
          {items.map((item) => (
            <li key={item.storageKey}>
              <span>{item.fileName}</span>
              <button
                type="button"
                disabled={uploading}
                aria-label={`Remove ${item.fileName}`}
                onClick={() => {
                  onChange(
                    items.filter(
                      (entry) => entry.storageKey !== item.storageKey,
                    ),
                  );
                  setNotice("Image removed.");
                }}
              >
                <X size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <input
        hidden
        type="file"
        ref={inputRef}
        accept={formats.join(",")}
        multiple
        onChange={(event) => void upload(Array.from(event.target.files || []))}
      />
      {items.length < 3 && (
        <button
          type="button"
          className="bs-upload"
          aria-describedby="moodboard-hint"
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
        >
          <ImagePlus size={18} strokeWidth={1.5} />{" "}
          {uploading ? "Uploading…" : "Attach inspiration"}
        </button>
      )}
      <div className="bs-upload-status" role="status">
        {notice}
      </div>
    </div>
  );
}
