import assert from "node:assert/strict";
import test from "node:test";
import {
  openCheckout,
  type CheckoutOrder,
  type CheckoutReceipt,
} from "../components/razorpay-checkout";

const order: CheckoutOrder = {
  keyId: "rzp_test_fixture",
  orderId: "order_Test123",
  amount: 10000,
  currency: "INR",
  bookingCode: "MUA-2026-TEST",
};
const proof: CheckoutReceipt = {
  razorpay_order_id: order.orderId,
  razorpay_payment_id: "pay_Test123",
  razorpay_signature: "a".repeat(64),
};
type Options = ConstructorParameters<NonNullable<Window["Razorpay"]>>[0];

test("a successful hosted callback forwards the signed receipt for server verification", async () => {
  let options: Options | undefined;
  class LocalCheckout {
    constructor(private input: Options) {
      options = input;
    }
    open() {
      this.input.handler(proof);
    }
  }
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { Razorpay: LocalCheckout },
  });
  try {
    assert.deepEqual(await openCheckout({ ...order, preferredMethod: "upi" }), {
      state: "submitted",
      receipt: proof,
    });
    assert.deepEqual(options?.config?.display.blocks.preferred.instruments, [
      { method: "upi" },
    ]);
    assert.equal(
      options?.config?.display.preferences.show_default_blocks,
      true,
    );
    await openCheckout({ ...order, preferredMethod: "any" });
    assert.equal(options && "config" in options, false);
  } finally {
    Reflect.deleteProperty(globalThis, "window");
  }
});

test("dismissal and incomplete or mismatched proof do not become verified charges", async () => {
  let response: unknown = { ...proof, razorpay_order_id: "order_Other" };
  let dismiss = false;
  class LocalCheckout {
    constructor(private input: Options) {}
    open() {
      if (dismiss) this.input.modal.ondismiss();
      else this.input.handler(response);
    }
  }
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { Razorpay: LocalCheckout },
  });
  try {
    assert.deepEqual(await openCheckout(order), {
      state: "submitted",
      receipt: null,
    });
    response = { ...proof, razorpay_signature: undefined };
    assert.deepEqual(await openCheckout(order), {
      state: "submitted",
      receipt: null,
    });
    dismiss = true;
    assert.deepEqual(await openCheckout(order), { state: "dismissed" });
  } finally {
    Reflect.deleteProperty(globalThis, "window");
  }
});
