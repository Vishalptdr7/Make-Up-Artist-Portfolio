"use client";

import { useEffect, useRef, useState } from "react";
import type { CheckoutReceipt } from "./razorpay-checkout";
import "./payment-status.css";

type PaymentState =
  "awaiting_capture" | "captured" | "refund_pending" | "refunded" | "failed";
type VerifiedPayment = {
  status: PaymentState;
  paymentType: "deposit" | "balance";
  amountMinor: number;
  currency: "INR";
  bookingCode: string;
};
const states = new Set<PaymentState>([
  "awaiting_capture",
  "captured",
  "refund_pending",
  "refunded",
  "failed",
]);
const delays = [0, 2000, 3000, 5000, 8000];
const rupees = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

function isPayment(
  value: unknown,
  kind: VerifiedPayment["paymentType"],
  code: string,
): value is VerifiedPayment {
  if (!value || typeof value !== "object") return false;
  const payment = value as Partial<VerifiedPayment>;
  return (
    states.has(payment.status as PaymentState) &&
    payment.paymentType === kind &&
    payment.currency === "INR" &&
    payment.bookingCode === code &&
    typeof payment.amountMinor === "number" &&
    Number.isSafeInteger(payment.amountMinor) &&
    payment.amountMinor > 0
  );
}

export function PaymentStatus({
  receipt,
  kind,
  bookingCode,
  onPaid,
  onFailed,
  onRefresh,
}: {
  receipt: CheckoutReceipt | null;
  kind: VerifiedPayment["paymentType"];
  bookingCode: string;
  onPaid?: () => void;
  onFailed?: () => void;
  onRefresh?: () => void;
}) {
  const [round, setRound] = useState(0),
    [checking, setChecking] = useState(!!receipt);
  const [payment, setPayment] = useState<VerifiedPayment | null>(null);
  const notified = useRef("");
  useEffect(() => {
    if (!receipt) {
      setChecking(false);
      return;
    }
    const activeReceipt = receipt;
    let stopped = false,
      timer: ReturnType<typeof setTimeout> | undefined,
      request: AbortController | undefined;
    const attempts = round === 0 ? delays : [0];
    setChecking(true);
    setPayment((previous) =>
      previous?.bookingCode === bookingCode ? previous : null,
    );
    async function poll(index: number) {
      request = new AbortController();
      const timeout = setTimeout(() => request?.abort(), 7500);
      let retry = true;
      try {
        const response = await fetch("/api/payments/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(activeReceipt),
          cache: "no-store",
          credentials: "same-origin",
          signal: request.signal,
        });
        if (response.ok) {
          const result: unknown = await response.json();
          if (!stopped && isPayment(result, kind, bookingCode)) {
            setPayment(result);
            retry = result.status === "awaiting_capture";
          }
        } else if (response.status >= 400 && response.status < 500) {
          // Invalid proof or a rate limit cannot be resolved by rapid retries.
          retry = false;
        }
      } catch {
        // A transport error gives us no evidence about the charge.
      } finally {
        clearTimeout(timeout);
        if (!stopped) {
          if (retry && index + 1 < attempts.length) {
            timer = setTimeout(() => void poll(index + 1), attempts[index + 1]);
          } else setChecking(false);
        }
      }
    }
    timer = setTimeout(() => void poll(0), 0);
    return () => {
      stopped = true;
      clearTimeout(timer);
      request?.abort();
    };
  }, [receipt, bookingCode, kind, round]);
  useEffect(() => {
    if (payment?.status === "captured" && notified.current !== bookingCode) {
      notified.current = bookingCode;
      onPaid?.();
    }
  }, [payment, bookingCode, onPaid]);

  const state = payment?.status ?? "awaiting_capture";
  const amount = payment ? rupees.format(payment.amountMinor / 100) : "";
  const result = {
    awaiting_capture: {
      title: checking
        ? "Verifying your payment"
        : "Payment confirmation pending",
      message: checking
        ? "The studio is checking the payment record."
        : kind === "deposit"
          ? "Keep your booking reference. Your confirmation and private portal link will arrive by email when the deposit is recorded."
          : "Keep your booking reference. Your portal will show the updated balance when the payment is recorded.",
    },
    captured: {
      title: kind === "deposit" ? "Deposit received" : "Balance paid",
      message:
        kind === "deposit"
          ? "Your " +
            amount +
            " deposit is recorded. Check your booking email for confirmation details and your private portal link."
          : "Your " + amount + " balance payment is confirmed.",
    },
    refund_pending: {
      title: "Refund in progress",
      message:
        "The studio could not apply this " +
        amount +
        " payment to the booking. A refund has been requested.",
    },
    refunded: {
      title: "Payment refunded",
      message:
        "The studio has recorded a refund of " +
        amount +
        ". Check your email for the refund reference.",
    },
    failed: {
      title: "Payment unsuccessful",
      message:
        "This payment attempt failed. You can review the booking before trying again.",
    },
  }[state];
  const buttonClass =
    kind === "deposit" ? "bs-btn secondary" : "studio-outline";
  return (
    <div className="payment-status">
      <div role="status" aria-live="polite" aria-atomic="true">
        <h3>{result.title}</h3>
        <p>{result.message}</p>
      </div>
      <dl className={kind === "balance" ? "studio-dl" : undefined}>
        <dt>Booking reference</dt>
        <dd>{bookingCode}</dd>
        {receipt && (
          <>
            <dt>Payment reference</dt>
            <dd style={{ overflowWrap: "anywhere" }}>
              {receipt.razorpay_payment_id}
            </dd>
          </>
        )}
      </dl>
      {(state === "awaiting_capture" || state === "refund_pending") &&
        (receipt || onRefresh) && (
          <button
            type="button"
            className={buttonClass}
            disabled={checking}
            onClick={() => {
              if (receipt) {
                setChecking(true);
                setRound((n) => n + 1);
              }
              onRefresh?.();
            }}
          >
            {checking ? "Checking payment…" : "Check payment status"}
          </button>
        )}
      {state === "failed" && onFailed && (
        <button type="button" className={buttonClass} onClick={onFailed}>
          Review payment options
        </button>
      )}
    </div>
  );
}
