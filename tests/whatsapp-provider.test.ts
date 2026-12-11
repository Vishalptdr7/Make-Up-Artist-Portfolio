import test from "node:test";
import assert from "node:assert/strict";
import {
  artistWhatsAppNumber,
  invalidWhatsAppFields,
  sendArtistInquiryWhatsApp,
  whatsAppConfigured,
  WHATSAPP_ENV_KEYS,
} from "../lib/integrations/whatsapp";

const config = {
  WHATSAPP_ACCESS_TOKEN: "fake.token.for.test",
  WHATSAPP_ARTIST_NUMBER: "+919999900000",
  WHATSAPP_PHONE_NUMBER_ID: "12345678",
  WHATSAPP_TEMPLATE_NAME: "artist_inquiry",
  WHATSAPP_TEMPLATE_LANGUAGE: "en_IN",
  WHATSAPP_GRAPH_VERSION: "v27.0",
};
const inquiry = {
  _id: "65aa00000000000000000401",
  client: {
    name: "Ria\r\n   Shah",
    phone: "+919000000000",
    email: "ria@example.invalid",
  },
  eventDate: "2027-02-21",
  slotLabel: "morning" as const,
  readyByTime: "10:30",
  venueAddress: "Suite 5\t\u202eGarden Hotel",
  estimatedTotalMinor: 4583249,
  skinTypeAndNotes: "private skincare notes",
  moodboards: [{ storageKey: "private/moodboards/reference.jpg" }],
};

test("WhatsApp validates server configuration independently of the public chat shortcut", () => {
  assert.deepEqual(
    invalidWhatsAppFields({
      NEXT_PUBLIC_WHATSAPP_NUMBER: "919999900000",
    }).sort(),
    [...WHATSAPP_ENV_KEYS].sort(),
  );
  assert.deepEqual(invalidWhatsAppFields(config), []);
  assert.equal(
    artistWhatsAppNumber({ WHATSAPP_ARTIST_NUMBER: "+919999900000" }),
    "919999900000",
  );
  assert.equal(
    artistWhatsAppNumber({ WHATSAPP_ARTIST_NUMBER: "919999900000" }),
    "919999900000",
  );
  assert.equal(
    artistWhatsAppNumber({ WHATSAPP_ARTIST_NUMBER: "91@99 9990" }),
    undefined,
  );
  assert.deepEqual(
    invalidWhatsAppFields({
      ...config,
      WHATSAPP_TEMPLATE_NAME: "New Inquiry",
      WHATSAPP_GRAPH_VERSION: "v27.0/other",
      WHATSAPP_ARTIST_NUMBER: "call me",
      WHATSAPP_PHONE_NUMBER_ID: "1?debug=true",
    }).sort(),
    [
      "WHATSAPP_ARTIST_NUMBER",
      "WHATSAPP_GRAPH_VERSION",
      "WHATSAPP_PHONE_NUMBER_ID",
      "WHATSAPP_TEMPLATE_NAME",
    ].sort(),
  );
});

test("artist inquiry uses the private destination, approved positional fields and a provider acceptance ID", async (t) => {
  const previous = Object.fromEntries(
    WHATSAPP_ENV_KEYS.map((key) => [key, process.env[key]]),
  );
  Object.assign(process.env, config);
  t.after(() => {
    for (const key of WHATSAPP_ENV_KEYS) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  });
  assert.equal(whatsAppConfigured(), true);
  const responses = [
    Response.json({ messages: [{ id: "wamid.test123" }] }),
    Response.json({ messages: [] }),
    Response.json(
      { error: { message: "Private response body" } },
      { status: 429 },
    ),
  ];
  const attempts = t.mock.method(
    globalThis,
    "fetch",
    async (url: string, options: RequestInit) => {
      assert.equal(url, "https://graph.facebook.com/v27.0/12345678/messages");
      assert.equal(options.method, "POST");
      assert.equal(
        new Headers(options.headers).get("authorization"),
        "Bearer " + config.WHATSAPP_ACCESS_TOKEN,
      );
      const body = JSON.parse(String(options.body));
      assert.equal(body.to, "919999900000");
      assert.equal(body.template.name, "artist_inquiry");
      assert.equal(body.template.language.code, "en_IN");
      assert.deepEqual(body.template.components, [
        {
          type: "body",
          parameters: [
            inquiry._id,
            "Ria Shah",
            inquiry.client.phone,
            "Event Makeup",
            "2027-02-21",
            "Morning",
            "10:30",
            "Suite 5 Garden Hotel",
            "₹45,832.49",
          ].map((text) => ({ type: "text", text })),
        },
      ]);
      assert.doesNotMatch(
        String(options.body),
        /example\.invalid|skincare|moodboards/,
      );
      return responses.shift()!;
    },
  );
  assert.equal(
    await sendArtistInquiryWhatsApp(inquiry, "Event Makeup"),
    "wamid.test123",
  );
  await assert.rejects(
    sendArtistInquiryWhatsApp(inquiry, "Event Makeup"),
    /valid message reference/,
  );
  await assert.rejects(sendArtistInquiryWhatsApp(inquiry, "Event Makeup"), {
    message: "WhatsApp rejected the notification request (HTTP 429).",
  });
  await assert.rejects(
    sendArtistInquiryWhatsApp(
      { ...inquiry, estimatedTotalMinor: -1 },
      "Event Makeup",
    ),
    /stored inquiry/,
  );
  delete process.env.WHATSAPP_ARTIST_NUMBER;
  assert.equal(whatsAppConfigured(), false);
  await assert.rejects(
    sendArtistInquiryWhatsApp(inquiry, "Event Makeup"),
    /not configured/,
  );
  assert.equal(attempts.mock.callCount(), 3);
});

test("a beauty inquiry sends the selected service and the complete estimate range", async (t) => {
  for (const [key, value] of Object.entries(config)) {
    const previous = process.env[key];
    process.env[key] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
  }
  const attempts = t.mock.method(globalThis, "fetch", async (_url: string, options: RequestInit) => {
    const message = JSON.parse(String(options.body));
    const fields = message.template.components[0].parameters;
    assert.equal(fields.length, 9);
    assert.equal(fields[3].text, "Hair Colour");
    assert.equal(fields[8].text, "₹125.25–₹420.75");
    return Response.json({ messages: [{ id: "wamid.menu" }] });
  });
  const ranged = { ...inquiry, estimatedTotalMinor: 12525, estimatedMaxTotalMinor: 42075 };
  assert.equal(await sendArtistInquiryWhatsApp(ranged, "Hair Colour"), "wamid.menu");
  await assert.rejects(
    sendArtistInquiryWhatsApp({ ...ranged, estimatedMaxTotalMinor: 10000 }, "Hair Colour"),
    /stored inquiry/,
  );
  assert.equal(attempts.mock.callCount(), 1);
});
