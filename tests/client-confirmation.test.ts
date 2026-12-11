import assert from "node:assert/strict";
import test from "node:test";
import { confirmationPhone, makeClientConfirmation } from "../lib/booking/client-confirmation";

const record = {
  name: "Guest & Family", service: "Bridal styling", eventDate: "2026-12-14", ready: "10:00",
  session: "full_day", duration: 90, venue: "Hall #2", total: 1500050, currency: "INR", reference: "MUA-2026-0142",
};

test("WhatsApp recipient normalization keeps explicit international country codes", () => {
  for (const raw of ["98765 43210", "09876543210", "91 (98765) 43210", "+91-9876543210", "00919876543210"])
    assert.equal(confirmationPhone(raw), "919876543210");
  assert.equal(confirmationPhone("+1 (202) 555-0145"), "12025550145");
  assert.equal(confirmationPhone("0044 7400 123456"), "447400123456");
  for (const raw of ["+91", "+999121234567", "+12+34", "1234", "tel:9876543210", "9876543210?text=other", "", null])
    assert.equal(confirmationPhone(raw), undefined);
});

test("confirmation contains final agreed details, one amount and properly encoded Unicode", () => {
  const draft = makeClientConfirmation(record, "9876543210", "+91 9876543211", "https://studio.example");
  const link = new URL(draft.href!);
  assert.equal(link.origin + link.pathname, "https://api.whatsapp.com/send/");
  assert.equal(link.searchParams.get("phone"), "919876543210");
  assert.equal(link.searchParams.get("text"), draft.message);
  for (const emoji of ["✨", "📋", "👤", "💄", "📅", "🕐", "⏰", "⌛", "📍", "💰", "🔖", "✅", "💖", "📞", "🌐"])
    assert.ok(link.href.includes(encodeURIComponent(emoji)), emoji);
  assert.ok(!link.href.includes("%EF%BF%BD"));
  for (const value of ["14 December 2026", "10:00 AM", "Full Day", "90 minutes", "₹15,000.5", "💖",
    record.reference, record.venue, record.name, "📞 +919876543211", "🌐 https://studio.example"])
    assert.ok(draft.message.includes(value), value);
  assert.equal(draft.message.match(/₹/g)?.length, 1);
  assert.doesNotMatch(draft.message, /estimated|deposit|balance|paid|undefined|NaN|null/i);
});

test("confirmation handles midnight, noon, missing contact details and invalid records", () => {
  for (const [ready, formatted] of [["00:00", "12:00 AM"], ["12:00", "12:00 PM"], ["23:45", "11:45 PM"]]) {
    const draft = makeClientConfirmation({ ...record, total: 0, ready }, null, "", "javascript:bad");
    assert.ok(draft.message.includes(formatted));
    assert.equal(draft.amount, "₹0");
    assert.equal(draft.href, null);
    assert.ok(!draft.message.includes("🌐") && !draft.message.includes("📞"));
  }
  for (const changes of [{total:NaN}, {total:-1}, {duration:0}, {eventDate:"2026-02-30"}, {ready:"24:00"}, {venue:" "}, {service:null}])
    assert.throws(() => makeClientConfirmation({...record, ...changes}, "9876543210"));
});
