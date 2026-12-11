"use client";

export type PaymentMethod = "upi" | "card" | "netbanking";
export type CheckoutReceipt = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};
export type CheckoutOrder = {
  keyId: string;
  orderId: string;
  amount: number;
  currency: string;
  bookingCode: string;
  preferredMethod?: PaymentMethod | "any";
  client?: { name?: string; email?: string; phone?: string };
};

type CheckoutResult =
  | { state: "submitted"; receipt: CheckoutReceipt | null }
  | { state: "dismissed" };
const methodNames: Record<PaymentMethod, string> = {
  upi: "UPI",
  card: "Card",
  netbanking: "NetBanking",
};
function displayOptions(method: CheckoutOrder["preferredMethod"]) {
  if (!method || method === "any") return undefined;
  return {
    display: {
      blocks: {
        preferred: { name: methodNames[method], instruments: [{ method }] },
      },
      sequence: ["block.preferred"],
      preferences: { show_default_blocks: true },
    },
  };
}
function receiptForOrder(
  response: unknown,
  orderId: string,
): CheckoutReceipt | null {
  if (typeof response !== "object" || response === null) return null;
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } =
    response as Partial<CheckoutReceipt>;
  if (
    razorpay_order_id !== orderId ||
    typeof razorpay_payment_id !== "string" ||
    !/^pay_[A-Za-z0-9]{1,100}$/.test(razorpay_payment_id) ||
    typeof razorpay_signature !== "string" ||
    !/^[A-Fa-f0-9]{64}$/.test(razorpay_signature)
  )
    return null;
  return { razorpay_order_id, razorpay_payment_id, razorpay_signature };
}
type RazorpayOptions = {
  key: string;
  order_id: string;
  amount: number;
  currency: string;
  description: string;
  config?: ReturnType<typeof displayOptions>;
  prefill?: { name?: string; email?: string; contact?: string };
  theme: { color: string };
  modal: { ondismiss: () => void };
  handler: (response: unknown) => void;
};

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => { open: () => void };
  }
}

let scriptLoading: Promise<void> | undefined;

function loadCheckout() {
  if (window.Razorpay) return Promise.resolve();
  if (scriptLoading) return scriptLoading;
  scriptLoading = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    const fail = () => {
      window.clearTimeout(timeout);
      script.remove();
      scriptLoading = undefined;
      reject(
        new Error(
          "Secure checkout could not load. Check your connection and reopen checkout.",
        ),
      );
    };
    const timeout = window.setTimeout(fail, 20000);
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => {
      window.clearTimeout(timeout);
      if (window.Razorpay) resolve();
      else fail();
    };
    script.onerror = fail;
    document.head.appendChild(script);
  });
  return scriptLoading;
}

export async function openCheckout(
  order: CheckoutOrder,
): Promise<CheckoutResult> {
  await loadCheckout();
  const Checkout = window.Razorpay;
  if (!Checkout) throw new Error("Secure checkout is unavailable.");
  return new Promise<CheckoutResult>((resolve) => {
    const checkout = new Checkout({
      key: order.keyId,
      order_id: order.orderId,
      amount: order.amount,
      currency: order.currency,
      description: order.bookingCode,
      ...(order.preferredMethod && order.preferredMethod !== "any"
        ? { config: displayOptions(order.preferredMethod) }
        : {}),
      prefill: {
        name: order.client?.name,
        email: order.client?.email || undefined,
        contact: order.client?.phone,
      },
      theme: { color: "#562132" },
      modal: { ondismiss: () => resolve({ state: "dismissed" }) },
      // Razorpay handles failed attempts inside its modal and permits a retry.
      // The capture webhook is the authority for booking confirmation.
      handler: (response) =>
        resolve({
          state: "submitted",
          receipt: receiptForOrder(response, order.orderId),
        }),
    });
    checkout.open();
  });
}
