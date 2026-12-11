"use client";
import { DiscountBreakdown } from "./discount-breakdown";
import type { AppliedBookingOffer } from "@/lib/pricing/calculate";
import { useId, useRef, useState, type FormEvent } from "react";
import {
  Check,
  CircleCheck,
  CreditCard,
  Landmark,
  LockKeyhole,
  Smartphone,
  Wallet,
  ReceiptText,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "./ui/dialog";
import "./payments.css";
import type { SectionCopy } from "@/lib/catalog/website";

export type PaymentMethod = "any" | "upi" | "card" | "netbanking";
export type PaymentMode = "preview" | "test" | "live" | "unavailable";
const methods = [
  { key: "any", label: "All methods", icon: Wallet },
  { key: "upi", label: "UPI", icon: Smartphone },
  { key: "card", label: "Card", icon: CreditCard },
  { key: "netbanking", label: "Netbanking", icon: Landmark },
] as const;
const currency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});
const money = (minor: number) => currency.format(minor / 100);

export function PaymentMethodPicker({
  method,
  onMethodChange,
  disabled = false,
}: {
  method: PaymentMethod;
  onMethodChange: (value: PaymentMethod) => void;
  disabled?: boolean;
}) {
  const group = useId();
  return (
    <fieldset className="pm-methods" disabled={disabled}>
      <legend>Preferred payment method</legend>
      <div className="pm-method-options">
        {methods.map(({ key, label, icon: Icon }) => (
          <label key={key}>
            <input
              type="radio"
              name={group}
              checked={method === key}
              onChange={() => onMethodChange(key)}
              value={key}
            />
            <span>
              <Icon aria-hidden="true" size={17} />
              {label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function PortalAccess() {
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const id = useId();
  function openPortal(event: FormEvent) {
    event.preventDefault();
    try {
      const url = new URL(link.trim());
      const path = url.pathname.match(/^\/portal\/([a-f0-9]{64})\/?$/);
      if (
        url.origin !== window.location.origin ||
        url.username ||
        url.password ||
        !path
      )
        throw new Error();
      window.location.assign("/portal/" + path[1]);
    } catch {
      setError(
        "Use the private studio portal link from your booking confirmation email.",
      );
    }
  }
  return (
    <form className="pm-portal" onSubmit={openPortal}>
      <div className="pm-card-title">
        <LockKeyhole size={20} aria-hidden="true" />
        <h3>Your private client portal</h3>
      </div>
      <p>
        View your outstanding balance and pay through the private link in your
        booking confirmation.
      </p>
      <label htmlFor={id}>Private portal link</label>
      <input
        id={id}
        value={link}
        onChange={(e) => {
          setLink(e.target.value);
          setError("");
        }}
        placeholder="Paste your studio portal link"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        required
        type="text"
        inputMode="url"
        aria-invalid={!!error}
        aria-describedby={error ? id + "-error" : undefined}
      />
      {error && (
        <p role="alert" id={id + "-error"}>
          {error}
        </p>
      )}
      <button className="pm-button" type="submit">
        <LockKeyhole size={16} />
        Open my booking
      </button>
    </form>
  );
}

type PaymentProps = {
  copy: SectionCopy;
  packageName: string;
  totalMinor: number;
  depositMinor: number;
  appliedOffer?: AppliedBookingOffer | null;
  depositPercent: number;
  method: PaymentMethod;
  onMethodChange: (method: PaymentMethod) => void;
  mode: PaymentMode;
  allowLocalPaymentPreview?: boolean;
  onBook: () => void;
  bookingStep?: "details" | "held" | "submitted";
};
export function PaymentSection({
  copy,
  packageName,
  totalMinor,
  depositMinor,
  appliedOffer,
  depositPercent,
  method,
  onMethodChange,
  mode,
  onBook,
  allowLocalPaymentPreview = false,
  bookingStep = "details",
}: PaymentProps) {
  const [kind, setKind] = useState<"deposit" | "balance">("deposit");
  const [preview, setPreview] = useState<"closed" | "review" | "receipt">(
    "closed",
  );
  const previewButton = useRef<HTMLButtonElement>(null);
  const isDeposit = kind === "deposit";
  const sample = mode === "preview";
  const localExample = allowLocalPaymentPreview && mode === "unavailable";
  const remainder = Math.max(0, totalMinor - depositMinor);
  const amount = isDeposit ? depositMinor : remainder;
  const complimentary = totalMinor === 0 && !!appliedOffer;
  const smallDeposit = isDeposit && depositMinor < 100 && !complimentary;
  const selectedMethod =
    method === "any"
      ? "Choose at checkout"
      : methods.find((m) => m.key === method)?.label;
  const label = isDeposit ? "Booking deposit" : "Remaining balance";
  const canReview = (sample || localExample) && amount >= 100;
  const steps = {
    details: {
      label: "Continue with event details",
      note: "Your 15-minute hold starts after you submit your event details.",
    },
    held: {
      label: "Review held deposit",
      note: "Your date is on hold. Review the final deposit before completing checkout.",
    },
    submitted: {
      label: "View payment status",
      note: "Check the studio’s payment record for this booking.",
    },
  }[bookingStep];
  const actionLabel = complimentary
    ? bookingStep === "submitted" ? "View booking confirmation" : "Continue to complimentary booking"
    : smallDeposit || mode === "unavailable" ? "Send a booking inquiry" : steps.label;
  const actionNote = complimentary
    ? bookingStep === "submitted" ? "Your date is confirmed. No payment is due." : "Choose your date and confirm your details. The offer covers the full amount."
    : smallDeposit ? "This deposit is below ₹1. The studio can help arrange your appointment."
    : mode === "unavailable" ? "Online deposits are unavailable. The studio can help with your booking." : steps.note;
  return (
    <section
      className="payment-section"
      id="payments"
      aria-labelledby="payment-title"
    >
      <div className="pm-layout">
        <div className="pm-intro">
          {copy.eyebrow && <span className="eyebrow pm-kicker">
            <i />
            {copy.eyebrow}
          </span>}
          <h2 id="payment-title">
            {copy.title} <em>{copy.accent}</em>
          </h2>
          {copy.intro && <p>{copy.intro}</p>}
          <div className="pm-tabs" role="group" aria-label="Payment type">
            <button
              type="button"
              aria-pressed={isDeposit}
              onClick={() => setKind("deposit")}
            >
              <span className="pm-indicator">
                {isDeposit && <Check size={12} />}
              </span>
              Booking deposit
            </button>
            <button
              type="button"
              aria-pressed={!isDeposit}
              onClick={() => setKind("balance")}
            >
              <span className="pm-indicator">
                {!isDeposit && <Check size={12} />}
              </span>
              Remaining balance
            </button>
          </div>
          <p className="pm-merchant-note">
            <LockKeyhole size={15} aria-hidden="true" />
            {complimentary && isDeposit ? "Complimentary booking · No payment required" : sample
              ? "Interactive preview · No money is collected"
              : mode === "test"
                ? "Razorpay test mode · No real funds move"
                : mode === "unavailable"
                  ? "Contact the studio for payment arrangements"
                  : "Online payments through Razorpay"}
          </p>
        </div>
        <div className="pm-card">
          {!isDeposit && !sample ? (
            <PortalAccess />
          ) : (
            <>
              <div className="pm-receipt-head">
                <div>
                  <span className="pm-small-label">{label}</span>
                  <h3>{packageName}</h3>
                </div>
                <ReceiptText size={24} strokeWidth={1.35} aria-hidden="true" />
              </div>
              <div className="pm-amount">
                <span>{money(amount)}</span>
                <small>INR</small>
              </div>
              <dl className="pm-costs">
                <DiscountBreakdown offer={appliedOffer} totalMinor={totalMinor} grouped />
                <div>
                  <dt>Event total</dt>
                  <dd>{money(totalMinor)}</dd>
                </div>
                <div>
                  <dt>
                    {isDeposit
                      ? "Balance after deposit"
                      : "Example deposit paid"}
                    {!isDeposit && " (" + depositPercent + "%)"}
                  </dt>
                  <dd>{money(isDeposit ? remainder : depositMinor)}</dd>
                </div>
              </dl>
              {amount >= 100 && (mode !== "unavailable" || localExample) &&
                bookingStep !== "submitted" && (
                  <PaymentMethodPicker
                    method={method}
                    onMethodChange={onMethodChange}
                  />
                )}
              {sample ? (
                <>
                  <button
                    className="pm-button"
                    ref={previewButton}
                    disabled={!canReview}
                    onClick={() => setPreview("review")}
                  >
                    <ReceiptText size={16} />
                    {canReview
                      ? "Preview " + kind + " checkout"
                      : "Balance settled"}
                  </button>
                  <span className="pm-caption">
                    {isDeposit
                      ? depositPercent + "% of the current estimate."
                      : "This example assumes the booking deposit has been paid."}{" "}
                    <a href="#booking">Edit quote</a>
                  </span>
                </>
              ) : (
                <>
                  <button className="pm-button" onClick={onBook}>
                    <LockKeyhole size={16} />
                    {actionLabel}
                  </button>
                  <span className="pm-caption">
                    {actionNote}
                  </span>
                </>
              )}
            </>
          )}
          {localExample && canReview && (
            <button
              className="pm-sample-link"
              ref={previewButton}
              type="button"
              onClick={() => setPreview("review")}
            >
              Preview {kind} checkout
            </button>
          )}
        </div>
      </div>
      {(sample || localExample) && (
        <Dialog
          open={preview !== "closed"}
          onOpenChange={(open) => {
            if (!open) setPreview("closed");
          }}
        >
          <DialogContent
            className="pm-dialog"
            closeLabel="Close payment preview"
            onCloseAutoFocus={(e) => {
              e.preventDefault();
              previewButton.current?.focus();
            }}
          >
            <div className="pm-preview-icon">
              {preview === "receipt" ? (
                <CircleCheck size={24} />
              ) : (
                <ReceiptText size={24} />
              )}
            </div>
            <span className="pm-small-label">Checkout preview</span>
            <DialogTitle>
              {preview === "receipt"
                ? "Example receipt"
                : isDeposit
                  ? "Review your deposit"
                  : "Review your balance"}
            </DialogTitle>
            <DialogDescription>
              {preview === "receipt"
                ? "This simulated payment is complete. No money moved and no date was reserved."
                : "Try the checkout flow with a sample payment. No bank details are needed."}
            </DialogDescription>
            <dl className="pm-preview-details">
              <div>
                <dt>Package</dt>
                <dd>{packageName}</dd>
              </div>
              <div>
                <dt>{label}</dt>
                <dd>{money(amount)}</dd>
              </div>
              <div>
                <dt>Payment method</dt>
                <dd>
                  {method === "any" ? "Any available method" : selectedMethod}
                </dd>
              </div>
              <div>
                <dt>Balance after payment</dt>
                <dd>{money(isDeposit ? remainder : 0)}</dd>
              </div>
            </dl>
            {preview === "review" ? (
              <button
                className="pm-button"
                onClick={() => setPreview("receipt")}
              >
                Simulate {money(amount)} payment
              </button>
            ) : (
              <button
                className="pm-button"
                onClick={() => setPreview("closed")}
              >
                Done
              </button>
            )}
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}
