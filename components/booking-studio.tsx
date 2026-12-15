"use client";

import { Fragment, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import dynamic from "next/dynamic";
import { CalendarDays, Check, ChevronDown, Clock3, MessageCircle, Minus, Plus } from "lucide-react";
import { bookingTime, clockParts, displayTime, readyTimeForSlot } from "@/lib/booking/clock";
import type { Catalog, Package } from "@/lib/catalog/types";
import { calculateBeautyEstimate, guestRateMinor, type BeautyBookingOption } from "@/lib/catalog/beauty-booking";
import type { SectionCopy, WebsiteSettings } from "@/lib/catalog/website";
import type { BookingOffer } from "@/lib/pricing/offers";
import {
  calculateQuote,
  projectedCallTime,
  slotTimingIssue,
  type AppliedBookingOffer,
} from "@/lib/pricing/calculate";
import { SeasonalOffer, useCurrentBookingOffer } from "./seasonal-offer";
import { DiscountBreakdown } from "./discount-breakdown";
import { MoodboardUpload, type Moodboard } from "./moodboard-upload";
import { BookingApiError, requestJson } from "./booking-api";
import {
  openCheckout,
  type CheckoutOrder,
  type CheckoutReceipt,
} from "./razorpay-checkout";
import {
  PaymentSection,
  PaymentMethodPicker,
  type PaymentMethod,
  type PaymentMode,
} from "./payment-section";
import { PaymentStatus } from "./payment-status";
import {
  StudioCalendar,
  displayDate,
  isSlotBusy,
  slotNames,
  studioToday,
  useAvailability,
  type Slot,
} from "./studio-calendar";
import "./studio.css";
import { whatsAppDraftLink } from "@/lib/booking/whatsapp-link";

function InquiryWhatsAppActions({ draftUrl }: { draftUrl: string }) {
  const [feedback, setFeedback] = useState("");
  const draftText = useRef<HTMLTextAreaElement>(null);
  const url = new URL(draftUrl);
  const message = url.searchParams.get("text") ?? "";
  // An already-open receipt may still have a wa.me link from before the update.
  const href = url.hostname === "wa.me"
    ? whatsAppDraftLink(url.pathname.slice(1), message)
    : draftUrl;

  async function copyMessage() {
    try {
      await navigator.clipboard.writeText(message);
      setFeedback("Copied. Paste the message into WhatsApp.");
    } catch {
      draftText.current?.focus();
      draftText.current?.select();
      setFeedback("Use your device’s Copy command, then paste into WhatsApp.");
    }
  }

  return <>
    <a className="bs-btn" href={href} target="_blank" rel="noopener noreferrer">
      Message the artist on WhatsApp
    </a>
    <details className="w-full">
      <summary className="cursor-pointer">View or copy inquiry message</summary>
      <label className="bs-field my-3">
        Original message
        <textarea ref={draftText} value={message} readOnly rows={6} />
      </label>
      <button type="button" className="bs-btn secondary" onClick={copyMessage}>Copy message</button>
      <p role="status">{feedback}</p>
    </details>
  </>;
}

const StudioChat = dynamic(() => import("./studio-chat"));

const hours = Array.from({ length: 12 }, (_, index) => index + 1);
const minutes = Array.from({ length: 60 }, (_, index) => String(index).padStart(2, "0"));

function ReadyByField({ value, slot, onChange }: {
  value: string;
  slot: Slot;
  onChange: (time: string) => void;
}) {
  const time = clockParts(value);
  const canChoosePeriod = slot === "full_day";
  return (
    <fieldset className="bs-ready">
      <legend className="bs-field-label">Ready by</legend>
      <div className="bs-clock">
        <select aria-label="Hour" value={time.hour} required
          onChange={e => onChange(bookingTime({ ...time, hour: Number(e.target.value) }))}>
          {hours.map(hour => <option key={hour} value={hour}>{hour}</option>)}
        </select>
        <span aria-hidden="true">:</span>
        <select aria-label="Minute" value={time.minute} required
          onChange={e => onChange(bookingTime({ ...time, minute: e.target.value }))}>
          {minutes.map(minute => <option key={minute} value={minute}>{minute}</option>)}
        </select>
        <div className="bs-period">
          <select aria-label="AM or PM" value={time.period} disabled={!canChoosePeriod}
            onChange={e => onChange(bookingTime({ ...time, period: e.target.value === "PM" ? "PM" : "AM" }))}>
            <option>AM</option>
            <option>PM</option>
          </select>
          {canChoosePeriod && <ChevronDown size={14} aria-hidden="true" />}
        </div>
      </div>
    </fieldset>
  );
}

const rupees = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});
const money = (minor: number) => rupees.format(minor / 100);
function moneyRange(min: number, max: number | undefined, from = false) {
  if (max === undefined || min === max) return money(min);
  return from ? `From ${money(min)} to ${money(max)}` : `${money(min)} – ${money(max)}`;
}

function MenuDiscount({ offer, total, maxTotal, baseSpread, grouped = false }: {
  offer?: AppliedBookingOffer; total: number; maxTotal?: number; baseSpread: number; grouped?: boolean;
}) {
  if (!offer) return null;
  if (!baseSpread || maxTotal === undefined) {
    return <DiscountBreakdown offer={offer} totalMinor={total} grouped={grouped} />;
  }
  const lowSubtotal = total + offer.discountMinor;
  const highSubtotal = lowSubtotal + baseSpread;
  const details = [
    ["Before discount", moneyRange(lowSubtotal, highSubtotal)],
    [`${offer.name} (${offer.discountPercent}% off)`, "Save " + moneyRange(offer.discountMinor, highSubtotal - maxTotal)],
  ];
  return details.map(([label, value]) => {
    const fields = <><dt>{label}</dt><dd>{value}</dd></>;
    return grouped ? <div className="bs-range-row" key={label}>{fields}</div> : <Fragment key={label}>{fields}</Fragment>;
  });
}
const categoryNames = {
  bridal: "Bridal",
  sider: "Guest",
  party: "Occasion",
  trial: "Trial",
  editorial: "Editorial",
};

function duration(mins: number) {
  const hours = Math.floor(mins / 60);
  return [
    hours ? hours + (hours === 1 ? " hr" : " hrs") : "",
    mins % 60 ? (mins % 60) + " min" : "",
  ]
    .filter(Boolean)
    .join(" ");
}

function ServiceMenu({
  packages,
  onChoose,
  copy,
  showBooking,
  showPayments,
}: {
  packages: Package[];
  onChoose: (pkg: Package) => void;
  copy: SectionCopy;
  showBooking: boolean;
  showPayments: boolean;
}) {
  return (
    <section
      id="services"
      className="bs-section bs-services"
      aria-labelledby="services-title"
    >
      <div className="bs-inner">
        <div className="bs-section-heading">
          <div>
            {copy.eyebrow && <p className="bs-overline">{copy.eyebrow}</p>}
            <h2 id="services-title">
              {copy.title} <em>{copy.accent}</em>
            </h2>
          </div>
          {copy.intro && <p>{copy.intro}</p>}
        </div>
        <div className="bs-packages">
          {packages.map((pkg) => (
            <article key={pkg.id} className="bs-package">
              <span className="bs-category">{categoryNames[pkg.category]}</span>
              <h3>{pkg.name}</h3>
              <p>{pkg.description}</p>
              <div className="bs-package-price">
                {money(pkg.basePriceMinor)}
              </div>
              <div className="bs-package-facts">
                <span>
                  <Clock3 size={15} aria-hidden />
                  {duration(pkg.durationMins)}
                </span>
                {showPayments && <span>{pkg.depositPercent}% deposit</span>}
              </div>
              <ul>
                {pkg.inclusions.map((item, index) => (
                  <li key={index}>
                    <Check size={14} aria-hidden />
                    {item}
                  </li>
                ))}
              </ul>
              {showBooking && <a
                href="#booking"
                onClick={() => onChoose(pkg)}
                aria-label={`Choose ${pkg.name}`}
              >
                Choose package
              </a>}
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

type Hold = CheckoutOrder & {
  holdExpiresAt: string;
  totalAmountMinor: number;
  balanceDueMinor: number;
  appliedOffer?: AppliedBookingOffer;
  quoteChanged?: boolean;
};
type ComplimentaryBooking = {
  complimentary: true;
  bookingCode: string;
  amount: 0;
  totalAmountMinor: 0;
  balanceDueMinor: 0;
  appliedOffer: AppliedBookingOffer;
};
type InquiryPricing = {
  totalAmountMinor: number;
  estimatedMaxTotalMinor?: number;
  serviceSelection?: { source: "menu" | "package"; name: string; categoryLabel: string; minPriceMinor: number; maxPriceMinor: number };
  depositMinor?: number;
  balanceDueMinor?: number;
  appliedOffer?: AppliedBookingOffer;
};
type Result =
  | ({ type: "inquiry"; reference: string; artistWhatsAppQueued: boolean; whatsAppDraftUrl?: string } & InquiryPricing)
  | { type: "complimentary"; order: ComplimentaryBooking }
  | {
      type: "payment";
      order: Hold;
      proof: CheckoutReceipt | null;
    };

export default function BookingStudio({
  catalog,
  beautyOptions = [],
  website,
  initialOffer = null,
  timezone = "Asia/Kolkata",
  paymentMode = "unavailable",
  inquiryMessaging = "disabled",
  allowMoodboards = false,
  allowLocalPaymentPreview = false,
}: {
  catalog: Catalog;
  beautyOptions?: BeautyBookingOption[];
  website: WebsiteSettings;
  initialOffer?: BookingOffer | null;
  timezone?: string;
  paymentMode?: PaymentMode;
  inquiryMessaging?: "automatic" | "client_chat" | "disabled";
  allowMoodboards?: boolean;
  allowLocalPaymentPreview?: boolean;
}) {
  const mode: PaymentMode = catalog.demo
    ? "preview"
    : paymentMode === "preview"
      ? "unavailable"
      : paymentMode;
  const canPay = mode === "test" || mode === "live";
  const {offer, refreshOffer} = useCurrentBookingOffer(initialOffer, !catalog.demo && website.sections.booking.visible);
  const [chatOpen, setChatOpen] = useState(false);
  const [method, setMethod] = useState<PaymentMethod>("any");
  const [packageId, setPackageId] = useState(catalog.packages[0]?.id ?? beautyOptions[0]?.id ?? "");
  const menuGroups = useMemo(() => {
    const groups = new Map<string, BeautyBookingOption[]>();
    for (const option of beautyOptions) {
      const group = groups.get(option.menuKey);
      if (group) group.push(option);
      else groups.set(option.menuKey, [option]);
    }
    return [...groups.values()];
  }, [beautyOptions]);
  const [guests, setGuests] = useState(0);
  const [distance, setDistance] = useState("0");
  const [ready, setReady] = useState("10:00");
  const [today] = useState(() => studioToday(timezone));
  const [month, setMonth] = useState(today.slice(0, 7));
  const [date, setDate] = useState("");
  const [slot, setSlot] = useState<Slot>("morning");
  const [revision, setRevision] = useState(0);
  const availability = useAvailability(month, revision, !catalog.demo);
  const [stage, setStage] = useState<"event" | "contact">("event");
  const [client, setClient] = useState({ name: "", email: "", phone: "" });
  const [venue, setVenue] = useState("");
  const [skin, setSkin] = useState("");
  const [moodboards, setMoodboards] = useState<Moodboard[]>([]);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [held, setHeld] = useState<Hold | null>(null);
  const [remaining, setRemaining] = useState(0);
  const [receipt, setReceipt] = useState<Result | null>(null);
  const paneRef = useRef<HTMLDivElement>(null);
  const stageHeading = useRef<HTMLHeadingElement>(null);
  const submitting = useRef(false);
  const inquiryAttempt = useRef<{ payload: string; key: string } | null>(null);
  const holdAttempt = useRef<{
    payload: string;
    key: string;
    expires: number;
  } | null>(null);
  const beauty = beautyOptions.find((item) => item.id === packageId);
  const servicePackage = catalog.packages.find((item) => item.id === packageId);
  const pkg = beauty ?? servicePackage;
  const inquiryOnly = !website.sections.payments.visible || !!beauty;
  const km = Math.max(0, Math.min(Number(distance) || 0, 2000));
  const quoteInputs = { extraGuestCount: guests, venueDistanceKm: km, readyByTime: ready || "10:00" };
  const extraGuestMinor = beauty
    ? guestRateMinor(beauty.basePriceMinor, beauty.maxPriceMinor)
    : catalog.rules.extraGuestMinor;
  const beautyEstimate = beauty
    ? calculateBeautyEstimate(beauty, { ...catalog.rules, extraGuestMinor }, quoteInputs, offer)
    : null;
  const quote = beautyEstimate?.pricing ?? (servicePackage ? calculateQuote(servicePackage, catalog.rules, quoteInputs, offer) : null);
  const call = servicePackage && ready ? projectedCallTime(ready, servicePackage.durationMins) : null;
  const timingIssue =
    servicePackage && ready ? slotTimingIssue(slot, ready, servicePackage.durationMins) : null;
  const selectionBusy = isSlotBusy(date, slot, availability?.blocks ?? []);
  const reviewed = held ?? (receipt && receipt.type !== "inquiry" ? receipt.order : null);
  const inquiry = receipt?.type === "inquiry" ? receipt : null;
  const savedMenu = inquiry?.serviceSelection?.source === "menu" ? inquiry.serviceSelection : undefined;
  const displayedName = inquiry?.serviceSelection?.name ?? pkg?.name ?? "";
  const displayedMax = inquiry ? inquiry.estimatedMaxTotalMinor : beautyEstimate?.maxTotalMinor;
  const serviceMin = inquiry ? savedMenu?.minPriceMinor : beauty?.basePriceMinor;
  const serviceMax = inquiry ? savedMenu?.maxPriceMinor : beauty?.maxPriceMinor;
  const baseSpread = (serviceMax ?? 0) - (serviceMin ?? 0);
  const displayedTotal = reviewed?.totalAmountMinor ?? inquiry?.totalAmountMinor ?? quote?.totalAmountMinor ?? 0;
  const displayedOffer = reviewed ? reviewed.appliedOffer : inquiry ? inquiry.appliedOffer : quote?.appliedOffer;
  const displayedDeposit = reviewed ? reviewed.amount : inquiry ? inquiry.depositMinor : quote?.depositMinor;
  const displayedBalance = reviewed ? reviewed.balanceDueMinor : inquiry ? inquiry.balanceDueMinor : quote?.balanceDueMinor;
  const complimentary = !beauty && !!quote?.appliedOffer && quote.totalAmountMinor === 0;
  const gatewayMinimumMet = !!quote && quote.depositMinor >= 100;
  const depositPercent =
    reviewed && reviewed.totalAmountMinor > 0
      ? Math.round((reviewed.amount * 100) / reviewed.totalAmountMinor)
      : (pkg?.depositPercent ?? 0);
  const liveDate =
    !!date &&
    !!availability &&
    !availability.error &&
    !selectionBusy &&
    date.slice(0, 7) === month;

  useEffect(() => {
    if (!selectionBusy || held || receipt || busy) return;
    setDate("");
    setStage("event");
    setProblem("This slot is booked. Choose another time slot or date.");
  }, [selectionBusy, held, receipt, busy]);

  useEffect(() => {
    if (!held || receipt) return;
    function tick() {
      const seconds = Math.max(
        0,
        Math.ceil((Date.parse(held!.holdExpiresAt) - Date.now()) / 1000),
      );
      setRemaining(seconds);
      if (!seconds && !submitting.current) {
        setHeld(null);
        holdAttempt.current = null;
        setProblem(
          "The checkout hold expired. Check the date again to start a new booking.",
        );
        setStage("event");
        setRevision((value) => value + 1);
      }
    }
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [held, receipt]);

  function choosePackage(item: Package) {
    if (held || busy || (receipt && receipt.type !== "inquiry")) return;
    setPackageId(item.id);
    setStage("event");
    setReceipt(null);
    setProblem("");
  }

  function focusStep() {
    requestAnimationFrame(() => {
      const target = stageHeading.current ?? paneRef.current;
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({
        block: "center",
        behavior: "instant",
      });
    });
  }

  function chooseMonth(next: string) {
    setMonth(next);
    setDate("");
    setProblem("");
  }

  async function pay(order: Hold) {
    const result = await openCheckout({
      ...order,
      client,
      preferredMethod: method === "any" ? undefined : method,
    });
    if (result.state === "submitted") {
      setReceipt({ type: "payment", order, proof: result.receipt });
      setHeld(null);
      setRevision((n) => n + 1);
      focusStep();
    }
  }

  async function resume() {
    if (!held || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setProblem("");
    try {
      await pay(held);
    } catch (error) {
      setProblem(
        error instanceof Error
          ? error.message
          : "Could not open secure checkout.",
      );
    } finally {
      setBusy(false);
      submitting.current = false;
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pkg || submitting.current || uploadBusy || catalog.demo) return;
    setProblem("");
    if (!date) {
      setProblem("Choose your preferred event date.");
      setStage("event");
      return;
    }
    if (!liveDate) {
      setProblem(selectionBusy ? "This slot is booked. Choose another time slot or date." : "Check live availability before continuing.");
      setStage("event");
      focusStep();
      return;
    }
    if (stage === "event") {
      refreshOffer();
      setStage("contact");
      focusStep();
      return;
    }
    const action =
      ((event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)
        ?.value || "inquiry";
    const reserving = action === "deposit" || action === "complimentary";
    if (reserving && inquiryOnly) {
      setProblem("Send an inquiry so the artist can confirm this service’s price and timing.");
      return;
    }
    if (action === "complimentary" && !complimentary) {
      setProblem("The offer has changed. Review your updated quote before booking.");
      return;
    }
    if (action === "deposit" && (!canPay || !gatewayMinimumMet)) {
      setProblem(
        "This deposit is unavailable online. You can send a free inquiry.",
      );
      return;
    }
    if (reserving && timingIssue) {
      setProblem(timingIssue);
      return;
    }
    const payload = {
      packageId: pkg.slug,
      client,
      eventDate: date,
      slotLabel: slot,
      readyByTime: ready,
      venueAddress: venue,
      venueDistanceKm: km,
      extraGuestCount: guests,
      skinTypeAndNotes: skin,
      moodboards,
    };
    submitting.current = true;
    setBusy(true);
    try {
      if (reserving) {
        const signature = JSON.stringify([action,payload]);
        if (
          holdAttempt.current?.payload !== signature ||
          holdAttempt.current.expires <= Date.now()
        ) {
          holdAttempt.current = {
            payload: signature,
            key: crypto.randomUUID(),
            expires: Date.now() + 15 * 60_000,
          };
        }
        const order = await requestJson<Hold | ComplimentaryBooking>(
          "/api/bookings/hold",
          payload,
          undefined,
          holdAttempt.current.key,
          action === "complimentary" ? "complimentary" : undefined,
        );
        if ("complimentary" in order) {
          setReceipt({type:"complimentary", order});
          setRevision((n) => n + 1);
          focusStep();
          return;
        }
        if (action === "complimentary") {
          refreshOffer();
          throw new Error("Pricing has changed. Review the current estimate before paying.");
        }
        setRemaining(
          Math.max(
            0,
            Math.ceil((Date.parse(order.holdExpiresAt) - Date.now()) / 1000),
          ),
        );
        setHeld({
          ...order,
          quoteChanged: order.totalAmountMinor !== quote?.totalAmountMinor
            || order.amount !== quote?.depositMinor
            || order.appliedOffer?.id !== quote?.appliedOffer?.id,
        });
        focusStep();
      } else {
        const signature = JSON.stringify(payload);
        if (inquiryAttempt.current?.payload !== signature) {
          inquiryAttempt.current = { payload: signature, key: crypto.randomUUID() };
        }
        const result = await requestJson<{
          inquiryId: string;
          artistWhatsAppQueued: boolean;
          whatsAppDraftUrl?: string;
        } & InquiryPricing>(
          "/api/inquiries",
          payload,
          undefined,
          inquiryAttempt.current.key,
        );
        setReceipt({
          type: "inquiry",
          reference: result.inquiryId,
          artistWhatsAppQueued: result.artistWhatsAppQueued,
          whatsAppDraftUrl: result.whatsAppDraftUrl,
          totalAmountMinor: result.totalAmountMinor,
          estimatedMaxTotalMinor: result.estimatedMaxTotalMinor,
          serviceSelection: result.serviceSelection,
          depositMinor: result.depositMinor,
          balanceDueMinor: result.balanceDueMinor,
          appliedOffer: result.appliedOffer,
        });
        inquiryAttempt.current = null;
        focusStep();
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Could not send your request.";
      setProblem(message);
      if (reserving && error instanceof BookingApiError && [409,422].includes(error.status)) refreshOffer();
      if (error instanceof BookingApiError && error.status === 410)
        holdAttempt.current = null;
      if (/reserved|booked|unavailable slot/i.test(message)) {
        setDate("");
        setRevision((n) => n + 1);
        setStage("event");
        focusStep();
      }
    } finally {
      setBusy(false);
      submitting.current = false;
    }
  }

  function newRequest() {
    inquiryAttempt.current = null;
    holdAttempt.current = null;
    refreshOffer();
    setReceipt(null);
    setStage("event");
    setProblem("");
    setDate("");
    setClient({ name: "", email: "", phone: "" });
    setVenue("");
    setSkin("");
    setMoodboards([]);
    setRevision((n) => n + 1);
  }

  function retryFailedPayment() {
    if (receipt?.type !== "payment") return;
    setReceipt(null);
    if (Date.parse(receipt.order.holdExpiresAt) > Date.now()) {
      setHeld(receipt.order);
    } else {
      holdAttempt.current = null;
      setStage("event");
      setProblem(
        "The hold expired. Check the date again to start another checkout.",
      );
      setRevision((n) => n + 1);
    }
    focusStep();
  }

  function servicePicker(inChat = false) {
    return (
      <label className="bs-field">
        Service package
        <select
          id={inChat ? "chat-service" : "event-service"}
          value={packageId}
          aria-describedby={!inChat && beauty ? "bs-menu-selection" : undefined}
          onChange={(e) => {
            setPackageId(e.target.value);
            setProblem("");
          }}
        >
          {menuGroups.map(group => (
            <optgroup key={group[0].menuKey} label={group[0].categoryTitle}>
              {group.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
            </optgroup>
          ))}
          {catalog.packages.length > 0 && (
            <optgroup label="Studio packages">
              {catalog.packages.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </optgroup>
          )}
        </select>
      </label>
    );
  }

  function slotPicker(inChat: boolean) {
    return (
      <fieldset className="bs-slot">
        <legend>Artist availability</legend>
        <div>
          {(Object.keys(slotNames) as Slot[]).map(label => (
            <label key={label}>
              <input
                type="radio"
                name={inChat ? "chat-slot" : "slot"}
                value={label}
                checked={label === slot}
                onChange={() => {
                  setSlot(label);
                  setReady(current => readyTimeForSlot(current, label));
                  setProblem("");
                }}
              />
              <span>{slotNames[label]}</span>
            </label>
          ))}
        </div>
      </fieldset>
    );
  }

  function availabilityPicker(inChat = false) {
    return (
      <>
        {slotPicker(inChat)}
        <StudioCalendar
          date={date}
          month={month}
          slot={slot}
          today={today}
          blocks={availability?.blocks ?? []}
          loaded={catalog.demo || !!availability}
          preview={catalog.demo}
          error={availability?.error ?? false}
          onDate={(value) => {
            setDate(value);
            setProblem("");
          }}
          onMonth={chooseMonth}
          onRefresh={() => setRevision((n) => n + 1)}
        />
      </>
    );
  }

  function estimateFields(inChat = false) {
    return (
      <div className="bs-field-grid">
        <ReadyByField value={ready} slot={slot} onChange={setReady} />
        <label className="bs-field">
          Venue distance (km)
          <input
            type="number"
            min="0"
            max="2000"
            step="0.1"
            required
            value={distance}
            onChange={(e) => setDistance(e.target.value)}
          />
        </label>
        <div className="bs-field bs-guests">
          <label htmlFor={inChat ? "chat-guests" : "bs-guests"}>
            Additional guests
          </label>
          <div>
            <button
              type="button"
              aria-label="Remove one guest"
              disabled={!guests}
              onClick={() => setGuests((n) => n - 1)}
            >
              <Minus size={16} />
            </button>
            <input
              id={inChat ? "chat-guests" : "bs-guests"}
              type="number"
              min="0"
              max="50"
              step="1"
              value={guests}
              onChange={(e) =>
                setGuests(
                  Math.min(
                    50,
                    Math.max(
                      0,
                      Math.trunc(
                        Number(e.target.value) || 0,
                      ),
                    ),
                  ),
                )
              }
            />
            <button
              type="button"
              aria-label="Add one guest"
              disabled={guests >= 50}
              onClick={() => setGuests((n) => n + 1)}
            >
              <Plus size={16} />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      {website.sections.services.visible && (
        <ServiceMenu packages={catalog.packages} onChoose={choosePackage} copy={website.sections.services} showBooking={website.sections.booking.visible} showPayments={website.sections.payments.visible} />
      )}
      {website.sections.booking.visible && <section
        id="booking"
        className="bs-section bs-booking"
        aria-labelledby="booking-title"
      >
        <div className="bs-inner">
          <div className="bs-section-heading">
            <div>
              {website.sections.booking.eyebrow && <p className="bs-overline">{website.sections.booking.eyebrow}</p>}
              <h2 id="booking-title">
                {website.sections.booking.title} <em>{website.sections.booking.accent}</em>
              </h2>
            </div>
            {website.sections.booking.intro && <p>{website.sections.booking.intro}</p>}
          </div>
          {pkg && quote && !held && !receipt && stage === "event" && (
            <div className="mb-6">
              <button type="button" className="bs-btn secondary" aria-haspopup="dialog"
                onClick={() => setChatOpen(true)}>
                <MessageCircle size={17} aria-hidden /> Ask the studio
              </button>
              {chatOpen && (
                <StudioChat
                  beautyOptions={beautyOptions}
                  packages={catalog.packages}
                  onChooseService={id => {
                    setPackageId(id);
                    setProblem("");
                  }}
                  servicePicker={servicePicker(true)}
                  servicePrice={moneyRange(pkg.basePriceMinor, beauty?.maxPriceMinor)}
                  serviceDescription={pkg.description}
                  estimateFields={<>{slotPicker(true)}{estimateFields(true)}</>}
                  estimate={moneyRange(displayedTotal, displayedMax, true)}
                  availabilityPicker={availabilityPicker(true)}
                  selectedDate={date ? displayDate(date) + " · " + slotNames[slot] : ""}
                  availabilityStatus={catalog.demo || !availability || availability.error ? "unknown" : selectionBusy ? "booked" : "open"}
                  whatsapp={website.brand.whatsapp}
                  onClose={() => setChatOpen(false)}
                  onContinue={() => {
                    setChatOpen(false);
                    focusStep();
                  }}
                />
              )}
            </div>
          )}
          {pkg && offer && !held && !receipt && <SeasonalOffer offer={offer} timezone={timezone} />}
          {!pkg || !quote ? (
            <p>
              Services are currently being updated. Please check back
              soon.
            </p>
          ) : (
            <div className="bs-workspace">
              <div className="bs-event-pane" ref={paneRef} tabIndex={-1}>
                {receipt?.type === "payment" ? (
                  <div className="bs-status-panel">
                    <PaymentStatus
                      receipt={receipt.proof}
                      bookingCode={receipt.order.bookingCode}
                      kind="deposit"
                      onFailed={retryFailedPayment}
                    />
                    <dl>
                      <DiscountBreakdown offer={receipt.order.appliedOffer} totalMinor={receipt.order.totalAmountMinor} />
                      <dt>Booking total</dt>
                      <dd>{money(receipt.order.totalAmountMinor)}</dd>
                      <dt>Event date</dt>
                      <dd>{displayDate(date)}</dd>
                      <dt>Booking contact</dt>
                      <dd>{client.email || client.phone}</dd>
                    </dl>
                  </div>
                ) : receipt?.type === "complimentary" ? (
                  <div className="bs-status-panel" role="status">
                    <span className="bs-status-icon"><Check size={24} /></span>
                    <h3>Your complimentary booking is confirmed.</h3>
                    <p>Your date is reserved under {client.name}. Keep this reference for any questions about your booking.</p>
                    <dl>
                      <dt>Booking reference</dt><dd>{receipt.order.bookingCode}</dd>
                      <dt>Event date</dt><dd>{displayDate(date)} · {slotNames[slot]}</dd>
                      <DiscountBreakdown offer={receipt.order.appliedOffer} totalMinor={receipt.order.totalAmountMinor} />
                      <dt>Amount due</dt><dd>{money(0)}</dd>
                    </dl>
                    <button className="bs-btn secondary" onClick={newRequest}>Start another booking</button>
                  </div>
                ) : receipt ? (
                  <div className="bs-status-panel" role="status">
                    <span className="bs-status-icon">
                      <Check size={24} />
                    </span>
                    <h3>Inquiry received.</h3>
                    <p>
                      {receipt.whatsAppDraftUrl
                        ? "Your inquiry is saved. Open the message below, review the details, and tap Send in WhatsApp to share it with the artist."
                        : receipt.artistWhatsAppQueued
                          ? "Your inquiry is saved and a WhatsApp alert is queued for the artist. The studio will contact you about availability."
                          : "The studio has received your event details and will contact you about availability."}
                    </p>
                    <dl>
                      <dt>Reference</dt>
                      <dd>{receipt.reference}</dd>
                      <dt>Event date</dt>
                      <dd>{displayDate(date)}</dd>
                      <dt>Contact</dt>
                      <dd>{client.email || client.phone}</dd>
                      {savedMenu && <>
                        <dt>Selected service</dt><dd>{savedMenu.name}</dd>
                        <dt>Service price</dt><dd>{moneyRange(savedMenu.minPriceMinor, savedMenu.maxPriceMinor)}</dd>
                      </>}
                      <MenuDiscount offer={receipt.appliedOffer} total={receipt.totalAmountMinor} maxTotal={displayedMax} baseSpread={baseSpread} />
                      <dt>Saved estimate</dt><dd>{moneyRange(receipt.totalAmountMinor, displayedMax, true)}</dd>
                    </dl>
                    {receipt.whatsAppDraftUrl && (
                      <InquiryWhatsAppActions draftUrl={receipt.whatsAppDraftUrl} />
                    )}
                    <button className="bs-btn secondary" onClick={newRequest}>
                      Start another inquiry
                    </button>
                  </div>
                ) : held ? (
                  <div className="bs-status-panel">
                    <span className="bs-status-icon">
                      <Clock3 size={24} />
                    </span>
                    <h3>Your date is on hold.</h3>
                    <p>
                      Review the deposit for <b>{held.bookingCode}</b>. Your
                      hold expires in{" "}
                      <strong>
                        {Math.floor(remaining / 60)}m{" "}
                        {String(remaining % 60).padStart(2, "0")}s
                      </strong>
                      .
                    </p>
                    <dl className="bs-payment-review">
                      <DiscountBreakdown offer={held.appliedOffer} totalMinor={held.totalAmountMinor} />
                      <dt>Booking total</dt>
                      <dd>{money(held.totalAmountMinor)}</dd>
                      <dt>Deposit due now</dt>
                      <dd>
                        <strong>{money(held.amount)}</strong>
                      </dd>
                      <dt>Balance after deposit</dt>
                      <dd>{money(held.balanceDueMinor)}</dd>
                    </dl>
                    {held.quoteChanged && <p className="bs-timing-note" role="status">
                      Pricing changed since your estimate. Review the updated booking total and deposit above before paying.
                    </p>}
                    <PaymentMethodPicker
                      method={method}
                      onMethodChange={setMethod}
                      disabled={busy}
                    />
                    {mode === "test" && (
                      <p className="bs-submit-hint">
                        Razorpay test mode. Use test payment details.
                      </p>
                    )}
                    <button
                      type="button"
                      className="bs-btn"
                      disabled={busy || remaining <= 0}
                      onClick={() => void resume()}
                    >
                      {busy
                        ? "Checkout open…"
                        : `Pay ${money(held.amount)} deposit`}
                    </button>
                    {problem && (
                      <p className="bs-error" role="alert">
                        {problem}
                      </p>
                    )}
                  </div>
                ) : (
                  <form onSubmit={submit}>
                    <fieldset disabled={busy}>
                      <legend className="bs-visually-hidden">
                        Booking details
                      </legend>
                      <div className="bs-stage-heading">
                        <h3 ref={stageHeading} tabIndex={-1}>
                          {stage === "event" ? "Your event" : "Your details"}
                        </h3>
                        <span>Step {stage === "event" ? "1" : "2"} of 2</span>
                      </div>
                      {stage === "event" ? (
                        <>
                          {catalog.demo && (
                            <p className="bs-demo-note">
                              Preview the sample quote below. Inquiries and file uploads are unavailable in preview.
                            </p>
                          )}
                          {servicePicker()}
                          {beauty && <p className="bs-menu-selection" id="bs-menu-selection">
                            {beauty.categoryTitle} · {moneyRange(beauty.basePriceMinor, beauty.maxPriceMinor)}.
                            {" "}Send an inquiry to confirm your service price and appointment time.
                          </p>}
                          {quote && (
                            <a className="bs-estimate-link" href="#booking-estimate">
                              <span>View estimate ↓</span>
                              <strong>{moneyRange(displayedTotal, displayedMax, true)}</strong>
                            </a>
                          )}
                          {availabilityPicker()}
                          {estimateFields()}
                          {timingIssue && !catalog.demo && (
                            <p className="bs-timing-note" role="status">
                              {timingIssue}
                            </p>
                          )}
                          <button
                            type="submit"
                            className="bs-btn"
                            disabled={catalog.demo || !liveDate}
                          >
                            {catalog.demo
                              ? "Booking unavailable in preview"
                              : "Continue to contact details"}
                          </button>
                        </>
                      ) : (
                        <>
                          <div className="bs-selection">
                            <span>
                              <CalendarDays size={17} />
                              {displayDate(date)} · {slotNames[slot]}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setStage("event");
                                setProblem("");
                              }}
                            >
                              Edit event
                            </button>
                          </div>
                          <label className="bs-field">
                            Full name
                            <input
                              autoComplete="name"
                              required
                              maxLength={100}
                              minLength={2}
                              value={client.name}
                              onChange={(e) =>
                                setClient({ ...client, name: e.target.value })
                              }
                            />
                          </label>
                          <div className="bs-field-grid bs-pair">
                            <label className="bs-field">
                              Email address (optional)
                              <input
                                type="email"
                                autoComplete="email"
                                placeholder="you@example.com"
                                maxLength={254}
                                value={client.email}
                                onChange={(e) =>
                                  setClient({
                                    ...client,
                                    email: e.target.value,
                                  })
                                }
                              />
                            </label>
                            <label className="bs-field">
                              Mobile number
                              <input
                                type="tel"
                                autoComplete="tel"
                                required
                                minLength={7}
                                maxLength={25}
                                value={client.phone}
                                onChange={(e) =>
                                  setClient({
                                    ...client,
                                    phone: e.target.value,
                                  })
                                }
                              />
                            </label>
                          </div>
                          <label className="bs-field">
                            Venue address
                            <input
                              autoComplete="street-address"
                              required
                              minLength={3}
                              maxLength={500}
                              value={venue}
                              onChange={(e) => setVenue(e.target.value)}
                            />
                          </label>
                          <label className="bs-field">
                            <span>
                              Skin type, sensitivities & preferences{" "}
                              <small>Optional</small>
                            </span>
                            <textarea
                              rows={3}
                              maxLength={3000}
                              value={skin}
                              onChange={(e) => setSkin(e.target.value)}
                            />
                          </label>
                          {allowMoodboards && (
                            <MoodboardUpload
                              items={moodboards}
                              onChange={setMoodboards}
                              onBusy={setUploadBusy}
                            />
                          )}
                          {inquiryMessaging !== "disabled" && (
                            <p className="bs-submit-hint">
                              {inquiryMessaging === "automatic"
                                ? "Sending an inquiry shares your name, phone number and event details with the artist on WhatsApp."
                                : "After saving your inquiry, you can send your name, phone number and event details to the artist on WhatsApp."}
                            </p>
                          )}
                          <p className="bs-submit-hint">
                            {!liveDate
                              ? "Edit your event and choose an available slot to continue."
                              : inquiryOnly
                                ? "The artist will confirm the final service price and appointment time after your inquiry."
                              : complimentary
                                ? liveDate && !timingIssue
                                  ? "This offer covers your full booking. Confirm your date without a deposit."
                                  : "This offer covers your full booking. Send a free inquiry to discuss a suitable time."
                              : !gatewayMinimumMet
                                ? "This quote is below the ₹1 minimum online deposit. Send a free inquiry to discuss your appointment."
                              : !canPay
                                ? "Online payments are currently unavailable. You can still send a free inquiry."
                                : liveDate && !timingIssue
                                  ? `An inquiry is free. Locking the date gives you 15 minutes to review and pay the deposit, estimated at ${money(quote.depositMinor)}.`
                                  : "Send a free inquiry to discuss your event with the studio."}
                          </p>
                          <div className="bs-actions">
                            <button
                              type="submit"
                              value="inquiry"
                              disabled={uploadBusy || busy || !liveDate}
                              className={inquiryOnly ? "bs-btn" : "bs-btn secondary"}
                            >
                              {busy ? "Please wait…" : "Send inquiry"}
                            </button>
                            {!inquiryOnly && <button
                              type="submit"
                              value={complimentary ? "complimentary" : "deposit"}
                              disabled={
                                uploadBusy ||
                                busy ||
                                (!complimentary && (!canPay || !gatewayMinimumMet)) ||
                                !liveDate ||
                                !!timingIssue
                              }
                              className="bs-btn"
                            >
                              {busy ? "Please wait…" : complimentary ? "Confirm complimentary booking" : "Lock date now"}
                            </button>}
                          </div>
                          {timingIssue && (
                            <p className="bs-submit-hint">{timingIssue}</p>
                          )}
                        </>
                      )}
                      {problem && (
                        <div role="alert" className="bs-error">
                          {problem}
                        </div>
                      )}
                    </fieldset>
                  </form>
                )}
              </div>
              <aside
                id="booking-estimate"
                tabIndex={-1}
                className="bs-quote"
                aria-label={
                  reviewed ? "Confirmed booking pricing" : inquiry ? "Saved estimate" : "Live estimate"
                }
              >
                <p className="bs-overline">
                  {reviewed ? "Confirmed pricing" : inquiry ? "Saved estimate" : "Your estimate"}
                </p>
                <h3>{displayedName}</h3>
                <p className="bs-quote-date">
                  {date ? displayDate(date) : "Select your date"}
                  <span> · {slotNames[slot]}</span>
                </p>
                <dl>
                  {!reviewed && !inquiry && (
                    <>
                      <div className={beauty ? "bs-range-row" : undefined}>
                        <dt>{beauty ? "Service price" : "Package"}</dt>
                        <dd>{moneyRange(quote.baseMinor, beauty?.maxPriceMinor)}</dd>
                      </div>
                      <div>
                        <dt>
                          Additional guests{" "}
                          <small>
                            {guests} × {money(extraGuestMinor)}
                          </small>
                        </dt>
                        <dd>{money(quote.guestsMinor)}</dd>
                      </div>
                      <div>
                        <dt>
                          Travel{" "}
                          <small>
                            {catalog.rules.includedKm} km included ·{" "}
                            {money(catalog.rules.travelPerKmMinor)}/km after
                          </small>
                        </dt>
                        <dd>{money(quote.travelMinor)}</dd>
                      </div>
                      {!beauty && <div>
                        <dt>
                          Early call{" "}
                          <small>
                            {call
                              ? `Estimated start ${displayTime(call.time)}${call.previousDay ? " the previous night" : ""}. `
                              : ""}
                            Fee applies before {displayTime(catalog.rules.earlyBefore)} or
                            overnight.
                          </small>
                        </dt>
                        <dd>{money(quote.earlyMinor)}</dd>
                      </div>}
                    </>
                  )}
                  <MenuDiscount offer={displayedOffer} total={displayedTotal} maxTotal={displayedMax} baseSpread={baseSpread} grouped />
                  <div className={beauty || savedMenu ? "bs-total bs-range-row" : "bs-total"}>
                    <dt>{reviewed ? "Booking total" : inquiry ? "Saved estimate" : "Estimated total"}</dt>
                    <dd aria-live="polite">{moneyRange(displayedTotal, displayedMax, true)}</dd>
                  </div>
                  {!inquiryOnly && !savedMenu && displayedDeposit !== undefined && <div>
                    <dt>{inquiry ? "Deposit" : "Deposit (" + depositPercent + "%)"}</dt>
                    <dd>{money(displayedDeposit)}</dd>
                  </div>}
                  {!inquiryOnly && !savedMenu && displayedBalance !== undefined && <div>
                    <dt>Balance after deposit</dt>
                    <dd>{money(displayedBalance)}</dd>
                  </div>}
                </dl>
                {!reviewed && !inquiry && !held && stage === "event" && (
                  <a className="bs-return-link" href="#event-service">↑ Back to your event</a>
                )}
                <p className="bs-quote-foot">
                  {reviewed
                    ? "Amounts in INR for booking " + reviewed.bookingCode + "."
                    : inquiryOnly || savedMenu ? "Estimate in INR. The artist will confirm the service price and timing with you."
                    : "All prices in INR. Review your final deposit before payment."}
                </p>
              </aside>
            </div>
          )}
        </div>
      </section>}
      {website.sections.booking.visible && website.sections.payments.visible && servicePackage && !savedMenu && quote && displayedDeposit !== undefined && (
        <PaymentSection
          copy={website.sections.payments}
          packageName={displayedName}
          totalMinor={displayedTotal}
          depositMinor={displayedDeposit}
          appliedOffer={displayedOffer}
          depositPercent={depositPercent}
          method={method}
          onMethodChange={setMethod}
          mode={mode}
          allowLocalPaymentPreview={allowLocalPaymentPreview}
          bookingStep={
            receipt && receipt.type !== "inquiry"
              ? "submitted"
              : held
                ? "held"
                : "details"
          }
          onBook={() => {
            if (receipt?.type === "inquiry") newRequest();
            focusStep();
          }}
        />
      )}
    </>
  );
}
