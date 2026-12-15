import { ThemePicker } from "@/components/theme-picker";
import { StudioLogo } from "@/components/brand/StudioLogo";
import Link from "next/link";
import { privateStorageEnabled } from "@/lib/integrations/r2";
import type { Metadata } from "next";
import { getPortalBooking } from "@/lib/booking/portal";
import { getPaymentMode } from "@/lib/booking/payment-config";
import { razorpayEnabled } from "@/lib/runtime/config";
import { Payment, ServicePackage } from "@/lib/db/models";
import { brand } from "@/lib/brand";
import { getWebsite } from "@/lib/catalog/read";
import { BalanceButton } from "@/components/portal-balance";
import { DiscountBreakdown } from "@/components/discount-breakdown";
import "../../studio.css";
export const metadata: Metadata = {
  title: "Your studio appointment",
  robots: { index: false, follow: false, noarchive: true },
  referrer: "no-referrer",
};
export const dynamic = "force-dynamic";
const money = (v: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(v / 100);
export default async function Portal({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const website = await getWebsite();
  const booking = /^[a-f0-9]{64}$/.test(token)
    ? await getPortalBooking(token)
    : null;
  if (!booking)
    return (
      <main className="studio studio-entry">
      <ThemePicker />
        <Link href="/" className="studio-wordmark">
          <StudioLogo brand={website.brand} />
        </Link>
        <section className="studio-login">
          <span className="studio-kicker">Client portal</span>
          <h1>Link unavailable</h1>
          <p>
            Use the latest private link from your artist to view your
            appointment.
          </p>
          <Link className="studio-text" href="/">
            Visit the atelier
          </Link>
        </section>
      </main>
    );
  const [pkg, paid] = await Promise.all([
    !booking.serviceSelection?.name && booking.packageId
      ? ServicePackage.findById(booking.packageId).select("name")
      : null,
    Payment.find({
      bookingId: booking._id,
      status: "captured",
      refundReason: { $exists: false },
    }).select("amountMinor paymentType"),
  ]);
  const deposit = paid
    .filter((p) => p.paymentType === "deposit")
    .reduce((sum, p) => sum + p.amountMinor, 0);
  const complimentary = booking.pricing.totalAmountMinor === 0 && !!booking.pricing.appliedOffer;
  const balancePaid = paid
    .filter((p) => p.paymentType === "balance")
    .reduce((sum, p) => sum + p.amountMinor, 0);
  const event = new Intl.DateTimeFormat("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(booking.eventDate + "T12:00:00Z"));
  return (
    <main className="studio studio-portal">
      <header className="studio-top">
        <Link href="/" className="studio-wordmark">
          <StudioLogo brand={website.brand} />
        </Link>
        <span className="studio-kicker">Private client portal</span>
        <ThemePicker />
      </header>
      <section className="studio-intro">
        <span className="studio-kicker">{booking.bookingCode}</span>
        <h1>Your appointment, {booking.client.name.split(" ")[0]}.</h1>
        <p>{event}</p>
      </section>
      <div className="studio-panels">
        <section className="studio-panel">
          <span className="studio-kicker">Booking details</span>
          <h2>{booking.serviceSelection?.name || pkg?.name || "Studio appointment"}</h2>
          <dl className="studio-dl">
            {booking.serviceSelection?.categoryLabel && (
              <>
                <dt>Category</dt>
                <dd>{booking.serviceSelection.categoryLabel}</dd>
              </>
            )}
            {booking.serviceSelection?.source === "menu" && (
              <>
                <dt>Duration</dt>
                <dd>{booking.serviceSelection.durationMins} minutes</dd>
              </>
            )}
            <dt>Status</dt>
            <dd>{booking.status.replaceAll("_", " ")}</dd>
            <dt>Session</dt>
            <dd>{booking.slotLabel.replace("_", " ")}</dd>
            <dt>Ready by</dt>
            <dd>
              {booking.readyByTime} · {brand.timezone}
            </dd>
            <dt>Venue</dt>
            <dd>{booking.venueAddress}</dd>
          </dl>
        </section>
        <section className="studio-panel studio-tinted">
          <span className="studio-kicker">Payments</span>
          <h2>
            {complimentary ? "Complimentary booking" : booking.pricing.balanceDueMinor === 0
              ? "Paid in full"
              : "Your balance"}
          </h2>
          <dl className="studio-dl">
            <DiscountBreakdown offer={booking.pricing.appliedOffer} totalMinor={booking.pricing.totalAmountMinor} />
            <dt>Booking total</dt>
            <dd>{money(booking.pricing.totalAmountMinor)}</dd>
            {!complimentary && <><dt>Deposit paid</dt><dd>{money(deposit)}</dd></>}
            {balancePaid > 0 && (
              <>
                <dt>Balance paid</dt>
                <dd>{money(balancePaid)}</dd>
              </>
            )}
            <dt>Balance due</dt>
            <dd>
              <strong>{money(booking.pricing.balanceDueMinor)}</strong>
            </dd>
          </dl>
          {booking.pricing.balanceDueMinor > 0 && booking.pricing.balanceDueMinor < 100 && <p>This balance is below ₹1. Contact the studio to arrange settlement.</p>}
          {razorpayEnabled() && booking.pricing.balanceDueMinor >= 100 &&
            ["confirmed", "completed"].includes(booking.status) && (
              <BalanceButton
                token={token}
                bookingCode={booking.bookingCode}
                balanceMinor={booking.pricing.balanceDueMinor}
                mode={getPaymentMode()}
                client={{
                  name: booking.client.name,
                  email: booking.client.email,
                  phone: booking.client.phone,
                }}
              />
            )}
        </section>
        <section className="studio-panel">
          <h2>Getting-ready timeline</h2>
          {booking.daySchedule.length ? (
            <ol className="studio-timeline">
              {[...booking.daySchedule]
                .sort((a, b) => a.time.localeCompare(b.time))
                .map((s, i) => (
                  <li key={i}>
                    <strong>{s.time}</strong>
                    <span>{s.task}</span>
                  </li>
                ))}
            </ol>
          ) : (
            <p>Your artist will add your appointment schedule here.</p>
          )}
        </section>
        <section className="studio-panel">
          <h2>Notes from your artist</h2>
          <p className="studio-multiline">
            {booking.trialNotes ||
              "Your trial notes will appear here after your consultation."}
          </p>
          {booking.contractR2Key && privateStorageEnabled() && (
            <a
              className="studio-outline"
              href={"/api/portal/" + token + "/contract"}
              referrerPolicy="no-referrer"
            >
              Download signed contract
            </a>
          )}
        </section>
      </div>
    </main>
  );
}
