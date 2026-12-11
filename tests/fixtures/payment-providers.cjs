// Loaded by the HTTP regression test's server process. Production never imports this fixture.
const { randomUUID } = require("node:crypto");
const originalFetch = globalThis.fetch;
const orders = new Map();
globalThis.fetch = async function (input, init) {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (url.hostname === "127.0.0.1" || url.hostname === "localhost")
    return originalFetch(input, init);
  const req = new Request(input, init);
  if (
    url.origin === "https://graph.facebook.com" &&
    url.pathname === "/v25.0/123456789/messages" &&
    req.method === "POST"
  ) {
    const body = await req.json();
    const reference = body.template.components[0].parameters[0].text;
    process.send?.({ type: "inquiry-alert", to: body.to, reference });
    return Response.json({ messages: [{ id: "wamid.local-test" }] });
  }
  if (
    url.origin === "https://api.razorpay.com" &&
    url.pathname === "/v1/orders"
  ) {
    if (req.method === "GET")
      return Response.json({
        items: [...orders.values()].filter(
          (o) => o.receipt === url.searchParams.get("receipt"),
        ),
      });
    if (req.method === "POST") {
      const { amount, currency, receipt } = await req.json();
      if (
        !Number.isSafeInteger(amount) ||
        amount <= 0 ||
        currency !== "INR" ||
        !receipt
      )
        return new Response(null, { status: 400 });
      if (!orders.has(receipt))
        orders.set(receipt, {
          id: "order_" + randomUUID().replaceAll("-", ""),
          amount,
          currency,
          receipt,
        });
      return Response.json(orders.get(receipt));
    }
  }
  if (
    url.origin === "https://api.resend.com" &&
    url.pathname === "/emails" &&
    req.method === "POST"
  ) {
    const email = await req.json();
    const path = email.text.match(/\/portal\/[a-f0-9]{64}/)?.[0];
    if (path && process.send)
      process.send({ type: "confirmation", portalPath: path });
    return Response.json({ id: "test-email" });
  }
  throw new Error("The payment test blocked an unexpected external request.");
};
