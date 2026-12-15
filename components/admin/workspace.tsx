"use client";
import { StudioLogo, type LogoSettings } from "@/components/brand/StudioLogo";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { ThemePicker } from "@/components/theme-picker";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import Link from "next/link";
import {
  CalendarDays,
  Award,
  BadgePercent,
  Sparkles,
  ClipboardList,
  GalleryHorizontalEnd,
  Layers3,
  MessagesSquare,
  NotebookText,
  SlidersHorizontal,
  PanelsTopLeft,
  Plus,
  LogOut,
  Pencil,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import {
  CredentialPreview,
  DetailsForm,
  StudioApiError,
  action,
  asRow,
  blank,
  cleanLists,
  editable,
  rows,
  str,
  type Row,
  type Section,
} from "./forms";
import { mediaUrl } from "@/lib/catalog/media";
import { UnusedUploads } from "./unused-uploads";
import { WebsiteEditor, type WebsiteRecord } from "./website-editor";
import {
  BeautyMenusEditor,
  type BeautyMenusRecord,
} from "./beauty-menus-editor";
import { parsePrice } from "./beauty-menu-draft";
import { BookingConfirmation } from "./booking-confirmation";
const sections = [
  {
    id: "inquiries",
    name: "Inquiries",
    icon: MessagesSquare,
    single: "inquiry",
  },
  { id: "bookings", name: "Bookings", icon: ClipboardList, single: "booking" },
  {
    id: "calendar",
    name: "Calendar",
    icon: CalendarDays,
    single: "date block",
  },
  {
    id: "portfolio",
    name: "Portfolio",
    icon: GalleryHorizontalEnd,
    single: "look",
  },
  { id: "services", name: "Services", icon: Layers3, single: "package" },
  { id: "beauty_menus", name: "Beauty menus", icon: Sparkles, single: "menu" },
  {
    id: "offers",
    name: "Seasonal offers",
    icon: BadgePercent,
    single: "offer",
  },
  { id: "transformations", name: "Client transformations", icon: Sparkles, single: "client" },
  { id: "credentials", name: "Credentials", icon: Award, single: "credential" },
  {
    id: "website",
    name: "Website settings",
    icon: PanelsTopLeft,
    single: "website",
  },
  {
    id: "content",
    name: "Site content",
    icon: SlidersHorizontal,
    single: "section",
  },
  {
    id: "reviews",
    name: "Client reviews",
    icon: NotebookText,
    single: "review",
  },
] as const;
const money = (v: unknown) =>
  typeof v === "number"
    ? new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 2,
      }).format(v / 100)
    : "—";
const label = (v: unknown) =>
  str(v)
    .replaceAll("_", " ")
    .replace(/^./, (c) => c.toUpperCase());
function priceRange(lower: unknown, upper: unknown) {
  return typeof lower === "number" && typeof upper === "number" && upper > lower
    ? money(lower) + "–" + money(upper)
    : money(lower);
}
function serviceName(record: Row) {
  return str(asRow(record.serviceSelection).name) || str(record.submittedPackageName);
}
function rowTitle(s: Section, r: Row) {
  return (
    str(r.title) ||
    str(r.name) ||
    str(r.bookingCode) ||
    str(asRow(r.client).name) ||
    str(r.clientName) ||
    label(r.sectionKey) ||
    str(r.blockDate) ||
    s
  );
}
function rowSub(s: Section, r: Row) {
  if (s === "transformations") return "Order " + r.displayOrder + " · " + (Array.isArray(r.after) ? r.after.length : 0) + " after photos";
  if (s === "offers")
    return (
      r.discountPercent + "% · " + str(r.startDate) + " – " + str(r.endDate)
    );
  if (s === "credentials")
    return [
      label(r.kind),
      str(r.organization),
      str(r.year),
      r.isDemo ? "Example" : "",
      "Order " + r.displayOrder,
    ]
      .filter(Boolean)
      .join(" · ");
  if (s === "inquiries" || s === "bookings")
    return [
      serviceName(r),
      r.eventDate,
      label(r.slotLabel),
      s === "bookings" ? asRow(r.client).name : asRow(r.client).email || asRow(r.client).phone,
    ]
      .filter(Boolean)
      .join(" · ");
  if (s === "portfolio")
    return [
      str(r.lightingType),
      String(r.stylingMins) + " min",
      "Order " + r.displayOrder,
    ]
      .filter(Boolean)
      .join(" · ");
  if (s === "services")
    return [
      label(r.category),
      money(r.basePriceMinor),
      String(r.durationMins) + " min",
    ].join(" · ");
  if (s === "calendar")
    return [label(r.slotLabel), str(r.notes)].filter(Boolean).join(" · ");
  if (s === "reviews")
    return [r.eventLabel, String(r.rating) + "/5"].join(" · ");
  return r.sectionKey === "pricing_rules"
    ? "Guest, distance and early-call fees"
    : Array.isArray(r.payload)
      ? r.payload.length + " entries"
      : "";
}
function publicationStatus(record: Row, section: Section) {
  if (section === "credentials")
    return record.isPublished ? "Published" : "Draft";
  const instant = Date.parse(str(record.publishedAt));
  if (!Number.isFinite(instant)) return "Draft";
  return instant > Date.now() ? "Scheduled" : "Published";
}
function publicLook(slug: string) {
  return "/?look=" + encodeURIComponent(slug);
}
function tag(s: Section, r: Row, today: string) {
  if (s === "transformations") return r.visible ? "Published" : "Hidden";
  if (s === "offers") {
    if (!r.isActive) return "Disabled";
    if (today < str(r.startDate)) return "Scheduled";
    return today > str(r.endDate) ? "Ended" : "Active now";
  }
  if (s === "services") return r.isActive ? "Active" : "Inactive";
  if (s === "portfolio" || s === "credentials") return publicationStatus(r, s);
  if (s === "reviews") return r.isPublished ? "Published" : "Unpublished";
  if (s === "calendar") return label(r.source);
  return label(r.status);
}
type Editor = { record: Row; draft: Row; existing: boolean };
type MenuBookingTerms = { durationMins: number; basePriceMinor?: number };
function MenuConversion({
  selection,
  disabled,
  onConfirm,
}: {
  selection: Row;
  disabled: boolean;
  onConfirm: (terms: MenuBookingTerms) => void;
}) {
  const [base, setBase] = useState("");
  const baseInput = useRef<HTMLInputElement>(null);
  const lower = Number(selection.minPriceMinor);
  const upper = Number(selection.maxPriceMinor);
  const ranged = lower !== upper;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const duration = event.currentTarget.elements.namedItem("durationMins") as HTMLInputElement;
    const terms: MenuBookingTerms = { durationMins: duration.valueAsNumber };
    if (ranged) {
      const minor = parsePrice(base);
      if (minor === undefined || minor < lower || minor > upper) {
        baseInput.current?.setCustomValidity("Enter a price in the quoted range with up to two decimal places.");
        baseInput.current?.reportValidity();
        return;
      }
      terms.basePriceMinor = minor;
    }
    onConfirm(terms);
  }
  return (
    <form onSubmit={submit}>
      <fieldset className="studio-section" disabled={disabled}>
        <legend>Confirm appointment terms</legend>
        <p>
          {ranged
            ? "Agree a service price with the client within " + priceRange(lower, upper) + "."
            : "The service price is " + money(lower) + "."}
          {" "}This price is the final booking total. Include any extras or discounts in the amount agreed with the client.
        </p>
        <div className="studio-fields">
          {ranged && (
            <label>
              Agreed service price (₹)
              <input
                ref={baseInput}
                type="text"
                inputMode="decimal"
                required
                maxLength={16}
                value={base}
                onChange={(e) => {
                  e.currentTarget.setCustomValidity("");
                  setBase(e.target.value);
                }}
              />
            </label>
          )}
          <label>
            Appointment duration (minutes)
            <input type="number" name="durationMins" min={1} max={1440} step={1} required />
          </label>
        </div>
        <button type="submit" className="studio-outline">Convert to confirmed booking</button>
      </fieldset>
    </form>
  );
}
function RecordInfo({ r, type }: { r: Row; type: Section }) {
  if (type !== "inquiries" && type !== "bookings" && type !== "calendar")
    return null;
  const moneyField =
    type === "inquiries"
      ? r.estimatedTotalMinor
      : asRow(r.pricing).totalAmountMinor;
  const offer = asRow(asRow(r.pricing).appliedOffer);
  const selection = asRow(r.serviceSelection);
  const menu = selection.source === "menu";
  const rangedEstimate = type === "inquiries" &&
    typeof r.estimatedTotalMinor === "number" &&
    typeof r.estimatedMaxTotalMinor === "number" &&
    r.estimatedMaxTotalMinor > r.estimatedTotalMinor;
  const fields =
    type === "calendar"
      ? [
          ["Blocked date", r.blockDate],
          ["Session", label(r.slotLabel)],
          ["Source", label(r.source)],
          ["Notes", r.notes],
        ]
      : [
          ["Client", asRow(r.client).name],
          ["Email", asRow(r.client).email],
          ["Phone", asRow(r.client).phone],
          [menu ? "Beauty service" : "Package", serviceName(r)],
          ["Category", selection.categoryLabel],
          ...(menu
            ? type === "inquiries"
              ? [["Service price", priceRange(selection.minPriceMinor, selection.maxPriceMinor)]]
              : [
                  ["Agreed service price", money(asRow(r.pricing).baseMinor)],
                  ["Duration", selection.durationMins + " minutes"],
                ]
            : []),
          ["Event date", r.eventDate],
          ["Session", label(r.slotLabel)],
          ["Ready by", r.readyByTime],
          ["Venue", r.venueAddress],
          ["Status", label(r.status)],
          ...(offer.name
            ? [
                [
                  "Seasonal offer",
                  str(offer.name) + " · " + offer.discountPercent + "%",
                ],
                ...(!rangedEstimate ? [["Booking discount", money(offer.discountMinor)]] : []),
              ]
            : []),
          ...(!serviceName(r) && r.packageId ? [["Package ID", r.packageId]] : []),
          [
            type === "inquiries" ? "Estimated total" : "Total",
            type === "inquiries" ? priceRange(moneyField, r.estimatedMaxTotalMinor) : money(moneyField),
          ],
          ...(type === "inquiries"
            ? [
                ["Venue distance", r.venueDistanceKm + " km"],
                ["Extra guests", String(r.extraGuestCount)],
                ["Artist WhatsApp alert", r.whatsAppStatus],
                ["Skin & event notes", r.skinTypeAndNotes],
              ]
            : [["Balance due", money(asRow(r.pricing).balanceDueMinor)]]),
        ];
  return (
    <dl className="studio-dl studio-record-info">
      {fields
        .filter(([, v]) => v != null && v !== "")
        .map(([k, v]) => (
          <div key={String(k)}>
            <dt>{String(k)}</dt>
            <dd>{String(v)}</dd>
          </div>
        ))}
    </dl>
  );
}
export function Workspace({
  logo,
  admin,
  privateStorage,
}: {
  logo: LogoSettings;
  admin: string;
  privateStorage: boolean;
}) {
  const [expandedNav, setExpandedNav] = useState(false);
  const [section, setSection] = useState<Section>("inquiries"),
    [page, setPage] = useState(1),
    [total, setTotal] = useState(0),
    [studioDate, setStudioDate] = useState(""),
    [studioTimezone, setStudioTimezone] = useState(""),
    [items, setItems] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true),
    [revision, refresh] = useState(0),
    [editor, setEditor] = useState<Editor | null>(null);
  const [busy, setBusy] = useState(false),
    [uploading, setUploading] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [publishedLink, setPublishedLink] = useState(""),
    [portal, setPortal] = useState(""),
    [previews, setPreviews] = useState<Record<number, string>>({});
  const top = useRef<HTMLHeadingElement>(null);
  const portalField = useRef<HTMLInputElement>(null);
  const [settingsDirty, setSettingsDirty] = useState(false);
  const [identity, setIdentity] = useState(logo);
  const [convertedBooking, setConvertedBooking] = useState("");
  const draftTab = useRef<Window | null>(null);
  const finishHandoff = useCallback((href: string | null) => {
    const tab = draftTab.current;
    draftTab.current = null;
    if (!tab || tab.closed) return;
    try {
      if (tab.location.href !== "about:blank") return;
      const destination = href ? new URL(href) : null;
      if (destination?.origin === "https://api.whatsapp.com" && destination.pathname === "/send/") tab.location.replace(destination.href);
      else tab.close();
    } catch {
      // A browser may revoke the tab handle. The confirmed booking keeps its manual link.
    }
  }, []);
  useEffect(() => () => finishHandoff(null), [finishHandoff]);
  const meta = sections.find((s) => s.id === section)!;
  const hasPublishing = section === "portfolio" || section === "credentials";
  const singleton = section === "website" || section === "beauty_menus";
  const reset = useCallback(() => {
    finishHandoff(null);
    setError("");
    setNotice("");
    setPublishedLink("");
    setPortal("");
    setConvertedBooking("");
    setPreviews({});
  }, [finishHandoff]);
  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    setItems([]);
    fetch("/api/admin/workspace/" + section + "?page=" + page, {
      cache: "no-store",
      signal: ctrl.signal,
    })
      .then(async (r) => {
        if (r.status === 401) {
          window.location.replace("/admin/login");
          return;
        }
        const body = await r.json();
        if (!r.ok)
          throw new Error(body.error || "Records could not be loaded.");
        if (ctrl.signal.aborted) return;
        setItems(body.items);
        setTotal(body.total);
        setStudioDate(body.studioDate);
        setStudioTimezone(str(body.studioTimezone));
        if (page > 1 && !body.items.length)
          setPage(Math.max(1, Math.ceil(body.total / 25)));
      })
      .catch((e) => {
        if (!ctrl.signal.aborted)
          setError(e.message || "Check your connection.");
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
  }, [section, page, revision]);
  function open(record?: Row) {
    reset();
    const existing = Boolean(record);
    setEditor({
      record: record || {},
      draft: existing ? editable(section, record!) : blank(section),
      existing,
    });
    top.current?.scrollIntoView({ block: "start" });
  }
  function navigate(next: Section) {
    if (next === section) return;
    if (
      (settingsDirty || dirty || (editor && !editor.existing)) &&
      !window.confirm(
        "Leave " +
          meta.name.toLowerCase() +
          " and discard your unpublished changes?",
      )
    )
      return;
    setSettingsDirty(false);
    reset();
    setItems([]);
    setLoading(true);
    setEditor(null);
    setPage(1);
    setTotal(0);
    setSection(next);
  }
  async function run(job: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await job();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not complete this action.",
      );
      if (hasPublishing || section === "offers") {
        if (e instanceof StudioApiError && e.status === 409)
          refresh((n) => n + 1);
        top.current?.scrollIntoView({ block: "start" });
      }
    } finally {
      setBusy(false);
    }
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!editor || busy || uploading) return;
    const submitter = (e.nativeEvent as SubmitEvent)
      .submitter as HTMLButtonElement | null;
    const requested = submitter?.value;
    const publication =
      requested === "publish" || requested === "draft" ? requested : "preserve";
    const wasDraft = publicationStatus(editor.record, section) === "Draft";
    if (
      hasPublishing &&
      !wasDraft &&
      publication === "draft" &&
      !window.confirm(
        "Unpublish this " +
          meta.single +
          " and save the current edits as a draft?",
      )
    )
      return;
    await run(async () => {
      const draft = { ...editor.draft };
      const isLook = section === "portfolio";
      if (isLook && !asRow(draft.media).coverImageId)
        throw new Error("Choose a cover image for this look.");
      if (section === "credentials") {
        if (publication !== "preserve")
          draft.isPublished = publication === "publish";
        if (draft.isPublished && !draft.imageId)
          throw new Error("Choose an image before publishing this credential.");
        if (draft.isPublished && !str(draft.alt).trim())
          throw new Error(
            "Describe the credential image for screen readers before publishing.",
          );
      }
      const result = await action(
        section,
        "save",
        str(editor.record._id) || undefined,
        cleanLists(draft),
        hasPublishing
          ? {
              publication,
              expectedUpdatedAt: str(editor.record.updatedAt) || undefined,
            }
          : (section === "offers" || section === "transformations") && editor.existing
            ? { expectedUpdatedAt: str(editor.record.updatedAt) }
            : undefined,
      );
      setEditor(null);
      if (hasPublishing) {
        const status =
          publication === "publish"
            ? "Published"
            : publicationStatus(result, section);
        const title = str(draft.title);
        if (status === "Published") {
          setNotice(
            publication === "publish"
              ? "“" + title + "” published."
              : "Changes to “" + title + "” published.",
          );
          setPublishedLink(
            isLook ? publicLook(str(result.slug)) : "/#credentials",
          );
        } else if (status === "Scheduled") {
          setNotice(
            "Changes saved. “" +
              title +
              "” is scheduled for " +
              new Date(str(result.publishedAt)).toLocaleString() +
              ".",
          );
        } else {
          setNotice(
            (wasDraft
              ? "Draft saved. "
              : label(meta.single) + " unpublished. ") +
              "“" +
              title +
              "” is visible only in your studio.",
          );
        }
        top.current?.scrollIntoView({ block: "start" });
      } else if (section === "offers") {
        setNotice(
          "“" +
            str(draft.name) +
            "” saved. " +
            (draft.isActive
              ? "Enabled for the selected booking dates."
              : "This offer is disabled."),
        );
        top.current?.scrollIntoView({ block: "start" });
      } else setNotice("Changes saved.");
      refresh((n) => n + 1);
    });
  }
  const canCreate = !singleton && !["inquiries", "bookings"].includes(section);
  const id = str(editor?.record._id),
    rec = editor?.record ?? {};
  const publicationState = publicationStatus(rec, section);
  const dirty =
    editor?.existing &&
    JSON.stringify(editor.draft) !== JSON.stringify(editable(section, rec));
  async function copyPortalLink() {
    try {
      await navigator.clipboard.writeText(portal);
      setNotice("Private link copied.");
    } catch {
      portalField.current?.focus();
      portalField.current?.select();
      setNotice("Use your device’s Copy command to copy the selected link.");
    }
  }
  async function privateLink(mode: "convert" | "rotate", terms?: MenuBookingTerms) {
    if (
      !window.confirm(
        mode === "convert"
          ? "Confirm the " +
              label(rec.slotLabel) +
              " session on " +
              str(rec.eventDate) +
              "? The client will owe the full booking balance. After confirmation, WhatsApp will open with a message for you to review and send."
          : "Create a new private link? The previous link will expire.",
      )
    )
      return;
    await run(async () => {
      if (mode === "convert") {
        // Reserve a tab while the owner's click still has browser user activation.
        try {
          const tab = window.open("about:blank", "_blank");
          draftTab.current = tab;
          if (tab) {
            tab.opener = null;
            tab.document.title = "Preparing booking confirmation";
            tab.document.body.textContent = "Preparing your WhatsApp confirmation…";
          }
        } catch { finishHandoff(null); }
      }
      const result = await action(section, mode, id, terms).catch(error => {
        finishHandoff(null);
        throw error;
      });
      if (mode === "convert") setConvertedBooking(str(result.bookingId));
      setPortal(window.location.origin + "/portal/" + result.token);
      setNotice(
        mode === "convert"
          ? "Booking confirmed. Review the draft in WhatsApp and press Send. If it didn’t open, use Send WhatsApp Confirmation below."
          : "Private link replaced. Share the new link with your client.",
      );
      setEditor(null);
      refresh((n) => n + 1);
    });
  }
  async function contract(file: File) {
    await run(async () => {
      const record = {
        fileName: file.name,
        contentType: file.type,
        size: file.size,
      };
      const signed = await action("bookings", "contract-sign", id, record);
      const put = await fetch(signed.url, {
        method: "PUT",
        body: file,
        headers: signed.headers,
      });
      if (!put.ok) throw new Error("The contract upload failed.");
      await action("bookings", "contract-complete", id, {
        ticket: signed.ticket,
      });
      setNotice("Signed contract attached.");
      refresh((n) => n + 1);
    });
  }
  const canDelete =
    !!id &&
    (["portfolio", "credentials", "services", "reviews", "offers", "transformations"].includes(
      section,
    ) ||
      (section === "calendar" && rec.source === "manual_block"));
  const editableForm =
    section === "calendar"
      ? !editor?.existing
      : !(section === "inquiries" && rec.status === "converted");
  const canComplete =
    rec.status === "confirmed" && str(rec.eventDate) < studioDate;
  const canCancel = ["confirmed", "pending_deposit"].includes(str(rec.status));
  async function updateBookingStatus(mode: "cancel" | "complete") {
    const reference = str(rec.bookingCode);
    const prompt =
      mode === "cancel"
        ? "Cancel " +
          reference +
          ", release its date and revoke the client link? Previously captured payments will stay on record for review."
        : "Mark " +
          reference +
          " completed? The client will retain access to the portal and the recorded balance will stay unchanged.";
    if (!window.confirm(prompt)) return;
    await run(async () => {
      await action("bookings", mode, id, { confirmed: true });
      setEditor(null);
      setNotice(
        mode === "cancel"
          ? reference +
              " cancelled. The studio released its reservation and revoked its portal link."
          : reference + " completed.",
      );
      refresh((n) => n + 1);
    });
  }
  return (
    <main className="studio studio-workspace">
      <aside className="studio-sidebar">
        <Link href="/" className="studio-wordmark">
          <StudioLogo brand={identity} />
        </Link>
        <button
          type="button"
          className="studio-nav-expand studio-outline"
          aria-expanded={expandedNav}
          aria-controls="studio-sections"
          onClick={() => setExpandedNav(value => !value)}
        >
          <PanelsTopLeft size={17} aria-hidden="true" />
          {expandedNav ? "Compact menu" : "All sections"}
        </button>
        <nav id="studio-sections" aria-label="Studio sections" data-expanded={expandedNav}>
          {sections.map((s) => (
            <button
              type="button"
              disabled={busy || uploading}
              aria-current={s.id === section ? "page" : undefined}
              key={s.id}
              onClick={() => navigate(s.id)}
            >
              <s.icon size={18} />
              {s.name}
            </button>
          ))}
        </nav>
        <div className="studio-account">
          <small>{admin}</small>
          <a className="studio-text" href="/admin/password" onClick={(event) => {
            if (busy || uploading || ((settingsDirty || dirty || (editor && !editor.existing)) &&
              !window.confirm("Leave this page and discard unsaved changes?"))) event.preventDefault();
          }}>Change password</a>
          <button
            className="studio-text"
            onClick={() => {
              if (
                (settingsDirty || dirty || (editor && !editor.existing)) &&
                !window.confirm(
                  "Sign out and discard your unpublished changes?",
                )
              )
                return;
              void run(async () => {
                const response = await fetch("/api/auth/sign-out", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: "{}",
                });
                if (!response.ok) throw new Error("Could not sign out.");
                window.location.replace("/admin/login");
              });
            }}
          >
            <LogOut size={16} />
            Sign out
          </button>
        </div>
      </aside>
      <div className="studio-body">
        <div className="studio-toolbar">
          <span className="studio-kicker">Studio workspace</span>
          <Link className="studio-text" href="/">
            View portfolio
          </Link>
          <ThemePicker />
        </div>
        <header className="studio-page-heading">
          <div>
            <h1 ref={top}>
              {editor
                ? editor.existing
                  ? rowTitle(section, rec)
                  : "New " + meta.single
                : meta.name}
            </h1>
            {!editor && !singleton && (
              <p>
                {total}{" "}
                {total === 1
                  ? meta.single
                  : section === "content"
                    ? "sections"
                    : section === "calendar"
                      ? "date blocks"
                      : section === "portfolio"
                        ? "looks"
                        : section === "services"
                          ? "packages"
                          : meta.name.toLowerCase()}
              </p>
            )}
          </div>
          {editor ? (
            <button
              className="studio-outline"
              disabled={busy || uploading}
              onClick={() => {
                if ((dirty || !editor.existing) && !window.confirm("Discard unsaved changes and return to the list?")) return;
                reset();
                setEditor(null);
              }}
            >
              Back to list
            </button>
          ) : (
            <div className="studio-actions">
              {section === "calendar" && (
                <button
                  className="studio-outline"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      const { result } = await action(section, "sync");
                      const summary = asRow(result);
                      setNotice(
                        "Google Calendar synced. Busy slots: " + summary.busySlots +
                        ". Overlaps with local blocks or bookings: " + summary.conflicts + ".",
                      );
                      refresh((n) => n + 1);
                    })
                  }
                >
                  Sync Google Calendar
                </button>
              )}
              {canCreate && (
                <button
                  className="studio-primary"
                  disabled={busy}
                  onClick={() => open()}
                >
                  <Plus size={17} />
                  New {meta.single}
                </button>
              )}
            </div>
          )}
        </header>
        {section === "portfolio" && !editor && <UnusedUploads />}
        {error && (
          <p role="alert" className="studio-error">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="studio-notice">
            {notice}{" "}
            {publishedLink && (
              <a
                className="studio-text"
                href={publishedLink}
                target="_blank"
                rel="noopener noreferrer"
              >
                {section === "credentials"
                  ? "View credentials"
                  : "View published look"}
              </a>
            )}
          </p>
        )}
        {portal && (
          <div className="studio-linkbox">
            <label>
              Private client portal link
              <input
                ref={portalField}
                readOnly
                value={portal}
                onFocus={(e) => e.target.select()}
              />
            </label>
            <button type="button" className="studio-outline" onClick={copyPortalLink}>
              Copy link
            </button>
          </div>
        )}
        {convertedBooking && !editor && <BookingConfirmation key={convertedBooking} id={convertedBooking} onDraftReady={finishHandoff} />}
        {singleton ? (
          loading ? (
            <p className="studio-loading" role="status"><BrandLogo variant="monogram" decorative />Loading {meta.name.toLowerCase()}…</p>
          ) : (
            items[0] &&
            (section === "beauty_menus" ? (
              <BeautyMenusEditor
                initial={items[0] as unknown as BeautyMenusRecord}
                onDirty={setSettingsDirty}
                onBusy={setUploading}
              />
            ) : (
              <WebsiteEditor
                initial={items[0] as unknown as WebsiteRecord}
                onDirty={setSettingsDirty}
                onBusy={setUploading}
                onPublished={(brand) =>
                  setIdentity({
                    name: brand.name,
                    descriptor: brand.descriptor,
                    logoImageId: brand.logoImageId,
                    logoHeight: brand.logoHeight,
                  })
                }
              />
            ))
          )
        ) : editor ? (
          <div className="studio-editor">
            <RecordInfo r={rec} type={editor.existing ? section : "services"} />
            {section === "bookings" && rec.status === "confirmed" && <BookingConfirmation key={id} id={id} />}
            {privateStorage && section === "inquiries" && rows(rec.moodboards).length > 0 && (
              <div className="studio-section">
                <h2>Moodboards</h2>
                <div className="studio-attachments">
                  {rows(rec.moodboards).map((m, i) => (
                    <div key={i}>
                      <button
                        className="studio-outline"
                        disabled={busy}
                        onClick={() =>
                          run(async () => {
                            const { url } = await action(
                              "inquiries",
                              "moodboard",
                              id,
                              { index: i },
                            );
                            setPreviews((p) => ({ ...p, [i]: url }));
                          })
                        }
                      >
                        {previews[i] ? "Refresh preview" : str(m.fileName)}
                      </button>
                      {previews[i] && (
                        <img
                          src={previews[i]}
                          referrerPolicy="no-referrer"
                          className="studio-preview"
                          width={300}
                          height={240}
                          alt={str(m.fileName)}
                        />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
            {editableForm && (
              <form className="studio-form" onSubmit={save}>
                {hasPublishing && (
                  <p className="studio-notice">
                    {publicationState === "Draft" ? (
                      "Draft · Only visible in your studio until you publish it."
                    ) : publicationState === "Scheduled" ? (
                      "Scheduled for " +
                      new Date(str(rec.publishedAt)).toLocaleString() +
                      "."
                    ) : (
                      <>
                        Published ·{" "}
                        <a
                          className="studio-text"
                          href={
                            section === "credentials"
                              ? "/#credentials"
                              : publicLook(str(rec.slug))
                          }
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {section === "credentials"
                            ? "View credentials"
                            : "View published look"}
                        </a>
                      </>
                    )}
                  </p>
                )}
                <fieldset disabled={busy || uploading} className="studio-flat">
                  <DetailsForm
                    key={section + id}
                    section={section}
                    value={editor.draft}
                    existing={editor.existing}
                    studioTimezone={studioTimezone}
                    change={(draft) =>
                      setEditor((old) => old && { ...old, draft })
                    }
                    onBusy={setUploading}
                  />
                </fieldset>
                <div className="studio-actions">
                  {hasPublishing ? (
                    <>
                      {publicationState === "Draft" ? (
                        <>
                          <button
                            type="submit"
                            className="studio-outline"
                            value="draft"
                            disabled={busy || uploading}
                          >
                            Save draft
                          </button>
                          <button
                            type="submit"
                            className="studio-primary"
                            value="publish"
                            disabled={busy || uploading}
                          >
                            Publish {meta.single}
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="submit"
                            className="studio-primary"
                            value="preserve"
                            disabled={busy || uploading}
                          >
                            Save changes
                          </button>
                          {publicationState === "Scheduled" && (
                            <button
                              type="submit"
                              className="studio-outline"
                              value="publish"
                              disabled={busy || uploading}
                            >
                              Publish now
                            </button>
                          )}
                          <button
                            type="submit"
                            className="studio-outline"
                            value="draft"
                            disabled={busy || uploading}
                          >
                            {publicationState === "Scheduled"
                              ? "Move to draft"
                              : "Unpublish " + meta.single}
                          </button>
                        </>
                      )}
                    </>
                  ) : (
                    <button
                      className="studio-primary"
                      disabled={busy || uploading}
                    >
                      {busy ? "Working…" : "Save changes"}
                    </button>
                  )}
                </div>
              </form>
            )}
            {section === "bookings" && (
              <section className="studio-section">
                <h2>Payment history</h2>
                {rows(rec.payments).length ? (
                  rows(rec.payments).map((p) => (
                    <dl
                      key={str(p._id)}
                      className="studio-dl studio-record-info"
                    >
                      <div>
                        <dt>{label(p.paymentType)} amount</dt>
                        <dd>{money(p.amountMinor)}</dd>
                      </div>
                      <div>
                        <dt>Payment status</dt>
                        <dd>{label(p.status)}</dd>
                      </div>
                      {!!p.paidAt && (
                        <div>
                          <dt>Paid at (your local time)</dt>
                          <dd>{new Date(str(p.paidAt)).toLocaleString()}</dd>
                        </div>
                      )}
                      <div>
                        <dt>Razorpay order</dt>
                        <dd>{str(p.gatewayOrderId)}</dd>
                      </div>
                      {!!p.gatewayPaymentId && (
                        <div>
                          <dt>Payment reference</dt>
                          <dd>{str(p.gatewayPaymentId)}</dd>
                        </div>
                      )}
                      {!!p.refundId && (
                        <div>
                          <dt>Refund reference</dt>
                          <dd>{str(p.refundId)}</dd>
                        </div>
                      )}
                      {!!p.refundReason && (
                        <div>
                          <dt>Refund reason</dt>
                          <dd>{str(p.refundReason)}</dd>
                        </div>
                      )}
                    </dl>
                  ))
                ) : (
                  <p>No online payments recorded.</p>
                )}
              </section>
            )}
            {section === "bookings" && rec.status !== "cancelled" && (
              <section className="studio-section">
                <h2>Client portal</h2>
                <div className="studio-actions">
                  {["confirmed", "completed"].includes(str(rec.status)) && (
                    <button
                      className="studio-outline"
                      disabled={busy}
                      onClick={() => privateLink("rotate")}
                    >
                      Generate private link
                    </button>
                  )}
                  {privateStorage && <label className="studio-file">
                    {rec.contractR2Key
                      ? "Replace signed contract"
                      : "Upload signed contract"}
                    <input
                      type="file"
                      accept="application/pdf"
                      disabled={busy}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void contract(file);
                        e.target.value = "";
                      }}
                    />
                  </label>}
                </div>
              </section>
            )}
            {section === "bookings" && (canCancel || canComplete) && (
              <section className="studio-section">
                <h2>Booking status</h2>
                <div className="studio-actions">
                  {canComplete && (
                    <button
                      className="studio-outline"
                      disabled={busy || dirty}
                      onClick={() => updateBookingStatus("complete")}
                    >
                      Mark completed
                    </button>
                  )}
                  {canCancel && (
                    <button
                      className="studio-outline"
                      disabled={busy || dirty}
                      onClick={() => updateBookingStatus("cancel")}
                    >
                      Cancel booking
                    </button>
                  )}
                </div>
                {dirty && (
                  <p>
                    Save the current edits before changing the booking status.
                  </p>
                )}
              </section>
            )}
            {section === "inquiries" &&
              ["new", "quoted"].includes(str(rec.status)) && (
                <div>
                  {asRow(rec.serviceSelection).source === "menu" ? (
                    <MenuConversion
                      key={id}
                      selection={asRow(rec.serviceSelection)}
                      disabled={busy || !!dirty}
                      onConfirm={(terms) => { void privateLink("convert", terms); }}
                    />
                  ) : (
                    <button
                      className="studio-outline"
                      disabled={busy || dirty}
                      onClick={() => privateLink("convert")}
                    >
                      Convert to confirmed booking
                    </button>
                  )}
                  {dirty && (
                    <p>Save the updated inquiry before reserving the date.</p>
                  )}
                </div>
              )}
            {canDelete && (
              <button
                className="studio-text studio-delete"
                disabled={busy}
                onClick={() => {
                  if (window.confirm("Remove this " + meta.single + "?"))
                    void run(async () => {
                      await action(
                        section,
                        "delete",
                        id,
                        undefined,
                        section === "offers" || section === "transformations"
                          ? { expectedUpdatedAt: str(rec.updatedAt) }
                          : undefined,
                      );
                      setEditor(null);
                      setNotice("Record removed.");
                      refresh((n) => n + 1);
                    });
                }}
              >
                Remove {meta.single}
              </button>
            )}
          </div>
        ) : (
          <>
            {loading ? (
              <p className="studio-loading" role="status"><BrandLogo variant="monogram" decorative />Loading records…</p>
            ) : items.length ? (
              <div className="studio-list">
                {items.map((r) => (
                  <button
                    className="studio-row"
                    key={str(r._id)}
                    onClick={() => open(r)}
                  >
                    {section === "portfolio" && (
                      <img
                        src={mediaUrl(str(asRow(r.media).coverImageId), 160)}
                        alt=""
                        loading="lazy"
                        width={52}
                        height={60}
                      />
                    )}
                    {section === "transformations" && (
                      <img src={mediaUrl(str(r.before),160)} alt="" width={60} height={60} loading="lazy" />
                    )}
                    {section === "credentials" && (
                      <CredentialPreview
                        thumbnail
                        imageId={str(r.imageId)}
                        alt={str(r.alt)}
                      />
                    )}
                    <span>
                      <strong>{rowTitle(section, r)}</strong>
                      <small>{rowSub(section, r)}</small>
                    </span>
                    {tag(section, r, studioDate) && (
                      <em>{tag(section, r, studioDate)}</em>
                    )}
                    <Pencil size={16} aria-hidden />
                  </button>
                ))}
              </div>
            ) : (
              !error && (
                <div className="studio-empty">
                  <meta.icon size={28} />
                  <h2>No {meta.name.toLowerCase()} yet</h2>
                </div>
              )
            )}
            {total > 25 && (
              <div className="studio-pager">
                <button
                  aria-label="Previous page"
                  className="studio-outline"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  <ChevronLeft size={16} />
                </button>
                <span>
                  Page {page} of {Math.ceil(total / 25)}
                </span>
                <button
                  aria-label="Next page"
                  className="studio-outline"
                  disabled={page * 25 >= total}
                  onClick={() => setPage((p) => p + 1)}
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}
