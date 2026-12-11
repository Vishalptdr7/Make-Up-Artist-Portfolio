"use client";

import { useState } from "react";
import { mediaUrl } from "@/lib/catalog/media";
import { requestJSON } from "./forms";

type Upload = { id: string; kind: "image" | "video"; created: string };
const endpoint = "/api/admin/media-library";

export function UnusedUploads() {
  const [items, setItems] = useState<Upload[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function refresh(remove?: Upload) {
    if (remove && !window.confirm("Permanently delete this Cloudinary file? Check that no unsaved edits or other websites need it. This cannot be undone.")) return;
    setBusy(true);
    setMessage("");
    try {
      if (remove) {
        await requestJSON(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: remove.id, confirm: true }),
        });
        setMessage("File removed. Cached copies may take time to expire.");
      }
      const result = await requestJSON(endpoint);
      setItems(result.items);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Refresh and try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="studio-section" style={{ marginBottom: "1rem" }}>
      <summary style={{ cursor: "pointer", paddingBlock: ".75rem" }}>Unused Cloudinary uploads</summary>
      <p>Replacing a photo or removing it from a page keeps the original file. Save your edits before checking here. This list includes up to 24 unlinked uploads at least two hours old, including abandoned upload attempts. Older files uploaded before tracking began stay in Cloudinary.</p>
      <button className="studio-outline" type="button" disabled={busy} onClick={() => void refresh()}>
        {busy ? "Checking…" : "Check unused uploads"}
      </button>
      {message && <p role="status">{message}</p>}
      {items?.length === 0 && <p>No eligible files found.</p>}
      <div className="studio-media-grid">
        {items?.map(item => (
          <div key={item.id} className="studio-media-field" style={{ minWidth: 0, overflowWrap: "anywhere" }}>
            {item.kind === "image"
              ? <img loading="lazy" alt="Upload preview" src={mediaUrl(item.id, 320)} style={{ width: "100%", height: 150, objectFit: "contain" }} />
              : <video controls muted aria-label="Unused reel preview" preload="metadata" src={mediaUrl(item.id, 320, true)} style={{ width: "100%", maxHeight: 150 }} />}
            <small>{item.id} · {new Date(item.created).toLocaleDateString()}</small>
            <button type="button" className="studio-text studio-delete" disabled={busy} onClick={() => void refresh(item)}>
              Permanently delete file
            </button>
          </div>
        ))}
      </div>
    </details>
  );
}
