"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Copy, Eye, MessageCircle } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../ui/dialog";
import type { ClientConfirmation } from "@/lib/booking/client-confirmation";
import "./booking-confirmation.css";

export function BookingConfirmation({ id, onDraftReady }: { id: string; onDraftReady?: (href: string | null) => void }) {
  const [data, setData] = useState<ClientConfirmation>();
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [preview, setPreview] = useState(false);
  const [manualCopy, setManualCopy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const text = useRef<HTMLTextAreaElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    setData(undefined);
    setError("");
    fetch("/api/admin/bookings/" + encodeURIComponent(id) + "/whatsapp", { cache: "no-store", signal: controller.signal })
      .then(async response => {
        const draft = await response.json();
        if (!response.ok) throw new Error(draft.error || "Could not load this confirmation.");
        if (!controller.signal.aborted) {
          setData(draft);
          onDraftReady?.(draft.href);
        }
      })
      .catch(err => {
        if (!controller.signal.aborted) {
          setError(err.message || "Could not load this confirmation.");
          onDraftReady?.(null);
        }
      });
    return () => controller.abort();
  }, [id, retry, onDraftReady]);

  useEffect(() => {
    if (manualCopy && preview) {
      text.current?.focus();
      text.current?.select();
    }
  }, [manualCopy, preview]);
  async function copy() {
    if (!data) return;
    try {
      await navigator.clipboard.writeText(data.message);
      setFeedback("Confirmation copied.");
    } catch {
      setManualCopy(true);
      setPreview(true);
      text.current?.select();
      setFeedback("Use your device’s Copy command on the selected message.");
    }
  }
  const send = data?.href && (
    <a className="studio-outline confirmation-send" href={data.href} target="_blank" rel="noopener noreferrer">
      <MessageCircle size={17} aria-hidden /> Send WhatsApp Confirmation
    </a>
  );
  const copyButton = <button type="button" className="studio-outline" onClick={copy}>
    <Copy size={16} aria-hidden /> Copy Message
  </button>;
  return <section className="studio-section confirmation-panel" aria-label="Client WhatsApp confirmation">
    <h2>WhatsApp confirmation</h2>
    {!data && (error ? <div role="alert"><p>{error}</p>
      <button className="studio-outline" type="button" onClick={() => setRetry(n => n + 1)}>Try again</button></div>
      : <p role="status">Preparing confirmation…</p>)}
    {data && <>
      <p className="confirmation-status"><CheckCircle2 size={17} aria-hidden /> Confirmed · {data.reference}</p>
      <dl className="studio-dl">
        <div><dt>Client</dt><dd>{data.name}</dd></div>
        <div><dt>Registered mobile</dt><dd>{data.phone ?? "Missing or invalid mobile number"}</dd></div>
        <div><dt>Total booking amount</dt><dd>{data.amount}</dd></div>
      </dl>
      <p>Open WhatsApp with the client's personalized booking confirmation. Review the message and press Send to deliver it.</p>
      <p className="confirmation-hint">Use WhatsApp when the client has agreed to be contacted there.</p>
      {!data.href && <p role="status">Check the registered mobile number with the client. You can still preview or copy the message.</p>}
      <div className="confirmation-actions">
        {send}
        <button type="button" className="studio-outline" ref={trigger} onClick={() => { setFeedback(""); setPreview(true); }}>
          <Eye size={16} aria-hidden /> Preview Message
        </button>
        {copyButton}
      </div>
      {!preview && <p role="status">{feedback}</p>}
      <Dialog open={preview} onOpenChange={open => { setPreview(open); if (!open) setManualCopy(false); }}>
        <DialogContent className="confirmation-dialog" closeLabel="Close confirmation preview"
          onCloseAutoFocus={e => { e.preventDefault(); trigger.current?.focus(); }}>
          <DialogTitle>Booking confirmation preview</DialogTitle>
          <DialogDescription>For {data.name}{data.phone && " · " + data.phone}</DialogDescription>
          <div className="confirmation-bubble">
            {data.message.split(/(\*[^*\n]+\*)/g).map((part, i) =>
              part.startsWith("*") && part.endsWith("*") ? <strong key={i}>{part.slice(1, -1)}</strong> : part)}
          </div>
          {manualCopy && <label>Message to copy<textarea ref={text} readOnly value={data.message} rows={4} /></label>}
          <div className="confirmation-actions">{copyButton}{send}</div>
          <p role="status">{feedback}</p>
        </DialogContent>
      </Dialog>
    </>}
  </section>;
}
