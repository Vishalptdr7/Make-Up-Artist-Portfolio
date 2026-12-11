"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, CalendarDays, List, MessageCircle, Palette, ReceiptText, X } from "lucide-react";
import { LookFinder, type LookFinderProps } from "./look-finder";
import "./studio-chat.css";

const topics = [
  { key: "look", title: "Find my look", icon: Palette },
  { key: "services", title: "Explore services", icon: List },
  { key: "estimate", title: "Get an estimate", icon: ReceiptText },
  { key: "date", title: "Check my date", icon: CalendarDays },
] as const;
type Topic = (typeof topics)[number]["key"];

type StudioChatProps = Pick<LookFinderProps, "beautyOptions" | "packages"> & {
  onChooseService: (id: string) => void;
  servicePicker: ReactNode;
  servicePrice: string;
  serviceDescription: string;
  estimateFields: ReactNode;
  estimate: string;
  availabilityPicker: ReactNode;
  selectedDate: string;
  availabilityStatus: "unknown" | "booked" | "open";
  whatsapp: string;
  onContinue: () => void;
  onClose: () => void;
};

export default function StudioChat(props: StudioChatProps) {
  const [topic, setTopic] = useState<Topic>();
  const [lookStarted, setLookStarted] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const panel = dialog.current!;
    panel.showModal();
    return () => panel.close();
  }, []);
  useEffect(() => { heading.current?.focus(); }, [topic]);

  return (
    <dialog ref={dialog} className="studio-chat" aria-labelledby="studio-chat-title"
      onCancel={event => { event.preventDefault(); props.onClose(); }}>
      <div className="studio-chat-head">
        <h3 id="studio-chat-title" tabIndex={-1} ref={heading}>
          {topics.find(item => item.key === topic)?.title ?? "Ask the studio"}
        </h3>
        <button type="button" aria-label="Close studio chat" onClick={props.onClose}><X size={20} /></button>
      </div>
      {topic && <button type="button" className="studio-chat-back" onClick={() => setTopic(undefined)}>
        <ArrowLeft size={16} /> All topics
      </button>}
      {!topic && <>
        <p>What would you like help with?</p>
        <div className="studio-chat-topics">
          {topics.map(({ key, title, icon: Icon }) => (
            <button key={key} type="button" onClick={() => {
              if (key === "look") setLookStarted(true);
              setTopic(key);
            }}>
              <Icon size={19} aria-hidden /><span>{title}</span><ArrowRight size={16} aria-hidden />
            </button>
          ))}
        </div>
      </>}
      {lookStarted && <div hidden={topic !== "look"}><LookFinder beautyOptions={props.beautyOptions} packages={props.packages}
        onEstimate={id => {
          props.onChooseService(id);
          setTopic("estimate");
        }} /></div>}
      {topic === "services" && <>
        <p>Which service would you like to know more about?</p>
        {props.servicePicker}
        <div className="studio-chat-answer" aria-live="polite">
          <strong>{props.servicePrice}</strong><p>{props.serviceDescription}</p>
        </div>
        <button type="button" className="bs-btn" onClick={() => setTopic("estimate")}>Estimate this service</button>
      </>}
      {topic === "estimate" && <>
        <p>Choose your service and event details to see your estimate.</p>
        {props.servicePicker}
        {props.estimateFields}
        <div className="studio-chat-answer" role="status">
          <span>Estimated total</span><strong>{props.estimate}</strong>
        </div>
        <button type="button" className="bs-btn" onClick={() => setTopic("date")}>Check my date</button>
      </>}
      {topic === "date" && <>
        <p>Choose a time slot and tap an open date. Switch between morning and evening to see which shift is available.</p>
        {props.availabilityPicker}
        {props.selectedDate && <div className="studio-chat-answer" role="status">
          <strong>{props.selectedDate}</strong>
          <p>{props.availabilityStatus === "open"
            ? "This slot is currently open for an inquiry. The studio will confirm your booking separately."
            : props.availabilityStatus === "booked"
              ? "This slot is booked. Choose another time slot or date."
              : "Availability is unverified. Check the live calendar before sending an inquiry."}</p>
        </div>}
      </>}
      {(topic === "estimate" || topic === "date") && (
        <button type="button" className="bs-btn secondary" onClick={props.onContinue}>Continue in booking form</button>
      )}
      {props.whatsapp && <a className="studio-chat-whatsapp" href={"https://wa.me/" + props.whatsapp.replace(/^\+/, "")}
        target="_blank" rel="noopener noreferrer"><MessageCircle size={17} aria-hidden /> Ask the artist on WhatsApp</a>}
    </dialog>
  );
}
