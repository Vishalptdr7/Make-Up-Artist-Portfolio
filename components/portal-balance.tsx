"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BookingApiError, requestJson } from "./booking-api";
import {
  openCheckout,
  type CheckoutOrder,
  type CheckoutReceipt,
} from "./razorpay-checkout";
import {
  PaymentMethodPicker,
  type PaymentMethod,
  type PaymentMode,
} from "./payment-section";
import { PaymentStatus } from "./payment-status";

export function BalanceButton({
  token,
  client,
  bookingCode,
  balanceMinor,
  mode,
}: {
  token: string;
  client: { name: string; email: string; phone: string };
  bookingCode: string;
  balanceMinor: number;
  mode: PaymentMode;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("any");
  // undefined means checkout has not submitted. null means the hosted callback
  // returned without a usable receipt and the portal must wait for its webhook.
  const [receipt, setReceipt] = useState<CheckoutReceipt | null | undefined>(
    undefined,
  );
  const opening = useRef(false);
  const available = mode === "live" || mode === "test";
  const refresh = useCallback(() => router.refresh(), [router]);
  useEffect(() => {
    if (receipt !== null) return;
    const timers = [2000, 6000, 14000, 30000].map((ms) =>
      setTimeout(refresh, ms),
    );
    return () => timers.forEach(clearTimeout);
  }, [receipt, refresh]);
  async function pay() {
    if (opening.current || receipt !== undefined || !available) return;
    opening.current = true;
    setBusy(true);
    setError("");
    try {
      const order = await requestJson<CheckoutOrder>(
        "/api/portal/" + encodeURIComponent(token) + "/balance",
        {},
      );
      if (order.bookingCode !== bookingCode || order.amount !== balanceMinor) {
        refresh();
        throw new Error(
          "Your balance has changed. Review the updated amount before paying.",
        );
      }
      const result = await openCheckout({
        ...order,
        client,
        preferredMethod: method,
      });
      if (result.state === "submitted") {
        setReceipt(result.receipt);
      }
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Secure checkout could not open.",
      );
      if (
        e instanceof BookingApiError &&
        (e.status === 409 || e.status === 404)
      )
        refresh();
    } finally {
      opening.current = false;
      setBusy(false);
    }
  }
  if (receipt !== undefined)
    return (
      <PaymentStatus
        receipt={receipt}
        bookingCode={bookingCode}
        kind="balance"
        onPaid={refresh}
        onRefresh={refresh}
        onFailed={() => {
          setReceipt(undefined);
          setError("");
          refresh();
        }}
      />
    );
  return (
    <div>
      {available && (
        <PaymentMethodPicker
          method={method}
          onMethodChange={setMethod}
          disabled={busy}
        />
      )}
      {mode === "test" && <p>Razorpay test mode. Use test payment details.</p>}
      {!available && (
        <p>
          Online balance payments are currently unavailable. Contact the studio
          to arrange payment.
        </p>
      )}
      <button
        type="button"
        className="studio-primary"
        disabled={busy || !available}
        onClick={pay}
      >
        {busy ? "Opening secure checkout…" : "Pay remaining balance"}
      </button>
      {error && (
        <p role="alert" className="studio-error">
          {error}
        </p>
      )}
    </div>
  );
}
