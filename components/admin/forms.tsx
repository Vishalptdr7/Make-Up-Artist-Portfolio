"use client";
import { useEffect, useState } from "react";
import { Plus, Trash2, Upload } from "lucide-react";
import { mediaUrl } from "@/lib/catalog/media";
export type Row = Record<string, unknown>;
export const asRow = (v: unknown): Row =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Row) : {};
export const str = (v: unknown) => (typeof v === "string" ? v : "");
export const rows = (v: unknown) => (Array.isArray(v) ? v.map(asRow) : []);
export type Section =
  | "portfolio"
  | "transformations"
  | "credentials"
  | "offers"
  | "beauty_menus"
  | "services"
  | "content"
  | "website"
  | "inquiries"
  | "bookings"
  | "calendar"
  | "reviews";
export const contentDefaults: Record<string, unknown> = {
  pricing_rules: {
    extraGuestMinor: 0,
    travelPerKmMinor: 0,
    includedKm: 0,
    earlyBefore: "06:00",
    earlyFeeMinor: 0,
  },
  faqs: [],
  kit_brands: [],
  hygiene_protocol: [],
  skin_prep_guide: [],
};
export const blank = (section: Section): Row => {
  if (section === "transformations") return {title:"",caption:"",before:"",after:[],visible:true,displayOrder:0};
  if (section === "offers")
    return {
      name: "",
      startDate: "",
      endDate: "",
      discountPercent: "",
      isActive: false,
    };
  if (section === "credentials")
    return {
      title: "",
      kind: "certificate",
      organization: "",
      year: "",
      caption: "",
      imageId: "",
      alt: "",
      displayOrder: 0,
      isPublished: false,
      isDemo: false,
    };
  if (section === "portfolio")
    return {
      slug: "",
      title: "",
      caption: "",
      media: { coverImageId: "" },
      tags: [],
      products: [],
      stylingMins: 90,
      lightingType: "Daylight",
      isFeatured: false,
      displayOrder: 0,
      publishedAt: null,
    };
  if (section === "services")
    return {
      slug: "",
      name: "",
      category: "bridal",
      description: "",
      basePriceMinor: 100000,
      depositPercent: 25,
      durationMins: 90,
      inclusions: [],
      isActive: true,
      displayOrder: 0,
    };
  if (section === "content") return { sectionKey: "faqs", payload: [] };
  if (section === "reviews")
    return {
      portfolioItemId: "",
      clientName: "",
      eventLabel: "",
      rating: 5,
      reviewText: "",
      displayOrder: 0,
      isVerified: false,
      isPublished: false,
    };
  if (section === "bookings") return { trialNotes: "", daySchedule: [] };
  if (section === "calendar")
    return { blockDate: "", slotLabel: "full_day", notes: "" };
  return {
    status: "new",
    eventDate: "",
    readyByTime: "",
    slotLabel: "full_day",
  };
};
type Kind =
  | "short"
  | "long"
  | "list"
  | "number"
  | "money"
  | "time"
  | "date"
  | "toggle"
  | "pick"
  | "booking"
  | "look";
type Field = {
  key: string;
  label: string;
  kind?: Kind;
  choices?: string[];
  optional?: boolean;
  min?: number;
  max?: number;
  maxLength?: number;
  pattern?: string;
};
const f = (
  key: string,
  label: string,
  kind: Kind = "short",
  options: Partial<Field> = {},
): Field => ({ key, label, kind, ...options });
const pick = (key: string, label: string, choices: string[]) =>
  f(key, label, "pick", { choices });
const nameOf = (s: string) =>
  s.replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase());
export class StudioApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export async function requestJSON(url: string, options?: RequestInit) {
  const r = await fetch(url, options);
  const payload = await r.json();
  if (!r.ok)
    throw new StudioApiError(
      r.status,
      payload.error || "The request could not be completed.",
    );
  return payload;
}
export async function action(
  section: Section,
  op: string,
  id?: string,
  data?: unknown,
  options?: {
    publication?: "publish" | "draft" | "preserve";
    expectedUpdatedAt?: string;
  },
) {
  return requestJSON("/api/admin/workspace/" + section, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: op, id, data, ...options }),
  });
}
function Reference({
  field,
  value,
  onChange,
}: {
  field: Field;
  value: string;
  onChange: (s: string) => void;
}) {
  const [q, setQ] = useState(""),
    [options, setOptions] = useState<{ id: string; label: string }[]>([]),
    [current, setCurrent] = useState(""),
    [error, setError] = useState("");
  const kind = field.kind === "look" ? "portfolio" : "bookings";
  useEffect(() => {
    let active = true;
    if (value) {
      requestJSON("/api/admin/choices?kind=" + kind + "&q=" + value)
        .then((r) => {
          if (active) setCurrent(r.items[0]?.label || value);
        })
        .catch(() => {
          if (active) setCurrent(value);
        });
    }
    return () => {
      active = false;
    };
  }, [kind, value]);
  useEffect(() => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      requestJSON(
        "/api/admin/choices?kind=" + kind + "&q=" + encodeURIComponent(q),
        { signal: ctrl.signal },
      )
        .then((r) => {
          setOptions(r.items);
          setError("");
        })
        .catch(() => {
          if (!ctrl.signal.aborted) setError("Could not load records.");
        });
    }, 180);
    return () => {
      ctrl.abort();
      clearTimeout(timer);
    };
  }, [kind, q]);
  return (
    <fieldset className="studio-ref">
      <legend>{field.label}</legend>
      <input
        aria-label={"Search " + field.label}
        placeholder="Search by name"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <select
        aria-label={field.label}
        value={value}
        required={!field.optional}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">Choose a record</option>
        {value && !options.some((o) => o.id === value) && (
          <option value={value}>{current || value}</option>
        )}
        {options.map((o) => (
          <option value={o.id} key={o.id}>
            {o.label}
          </option>
        ))}
      </select>
      {error && <small role="alert">{error}</small>}
    </fieldset>
  );
}
function Fields({
  fields,
  value,
  change,
}: {
  fields: Field[];
  value: Row;
  change: (v: Row) => void;
}) {
  function update(key: string, v: unknown) {
    const next = { ...value };
    if (v === undefined) delete next[key];
    else next[key] = v;
    change(next);
  }
  return (
    <div className="studio-fields">
      {fields.map((field) => {
        const { key, label, kind, optional } = field,
          v = value[key];
        if (kind === "booking" || kind === "look")
          return (
            <Reference
              key={key}
              field={field}
              value={str(v)}
              onChange={(s) => update(key, s || undefined)}
            />
          );
        if (kind === "toggle")
          return (
            <label key={key} className="studio-check">
              <input
                type="checkbox"
                checked={Boolean(v)}
                onChange={(e) => update(key, e.target.checked)}
              />
              {label}
            </label>
          );
        const common = { required: !optional };
        if (kind === "long" || kind === "list")
          return (
            <label className="studio-wide" key={key}>
              {label}
              <textarea
                {...common}
                maxLength={field.maxLength}
                rows={kind === "list" ? 4 : 3}
                value={
                  kind === "list"
                    ? Array.isArray(v)
                      ? v.join("\n")
                      : ""
                    : str(v)
                }
                onChange={(e) =>
                  update(
                    key,
                    kind === "list"
                      ? e.target.value.split("\n")
                      : e.target.value,
                  )
                }
              />
            </label>
          );
        if (kind === "pick")
          return (
            <label key={key}>
              {label}
              <select
                value={str(v) || String(field.choices?.[0] || "")}
                onChange={(e) => update(key, e.target.value)}
              >
                {field.choices?.map((c) => (
                  <option key={c} value={c}>
                    {nameOf(c)}
                  </option>
                ))}
              </select>
            </label>
          );
        if (kind === "money" || kind === "number")
          return (
            <label key={key}>
              {label}
              <input
                {...common}
                type="number"
                min={field.min ?? 0}
                max={field.max}
                step={kind === "money" ? "0.01" : "1"}
                defaultValue={
                  typeof v === "number" && Number.isFinite(v)
                    ? kind === "money" ? v / 100 : v
                    : ""
                }
                onChange={(e) => {
                  const amount = e.currentTarget.valueAsNumber;
                  const next = kind === "money" ? Math.round(amount * 100) : amount;
                  update(key, Number.isFinite(next) ? next : undefined);
                }}
              />
            </label>
          );
        return (
          <label key={key}>
            {label}
            <input
              {...common}
              type={kind === "time" || kind === "date" ? kind : "text"}
              maxLength={field.maxLength}
              pattern={field.pattern}
              value={str(v)}
              onChange={(e) => update(key, e.target.value)}
            />
          </label>
        );
      })}
    </div>
  );
}
function Entries({
  title,
  data,
  fields,
  change,
}: {
  title: string;
  data: Row[];
  fields: Field[];
  change: (v: Row[]) => void;
}) {
  const [keys, setKeys] = useState(() => data.map(() => crypto.randomUUID()));
  function move(from: number, to: number) {
    const next = [...data], ids = [...keys];
    [next[from], next[to]] = [next[to], next[from]];
    [ids[from], ids[to]] = [ids[to], ids[from]];
    change(next);
    setKeys(ids);
  }
  function add() {
    const item: Row = {};
    for (const field of fields) {
      if (field.choices) item[field.key] = field.choices[0];
      else if (field.kind === "list") item[field.key] = [];
      else item[field.key] = "";
    }
    change([...data, item]);
    setKeys([...keys, crypto.randomUUID()]);
  }
  return (
    <fieldset className="studio-section">
      <legend>{title}</legend>
      {data.map((item, index) => (
        <div className="studio-repeat" key={keys[index] ?? index}>
          <Fields
            fields={fields}
            value={item}
            change={(v) =>
              change(data.map((old, i) => (i === index ? v : old)))
            }
          />
          {data.length > 1 && <div className="studio-actions">
            <button type="button" className="studio-text" disabled={index === 0}
              onClick={() => move(index, index - 1)}>Move up</button>
            <button type="button" className="studio-text" disabled={index === data.length - 1}
              onClick={() => move(index, index + 1)}>Move down</button>
          </div>}
          <button
            type="button"
            className="studio-text"
            onClick={() => {
              change(data.filter((_, i) => i !== index));
              setKeys(keys.filter((_, i) => i !== index));
            }}
          >
            <Trash2 size={15} />
            Remove
          </button>
        </div>
      ))}
      <button
        className="studio-outline studio-small"
        type="button"
        onClick={add}
      >
        <Plus size={16} /> Add entry
      </button>
    </fieldset>
  );
}
export async function uploadStudioMedia(
  file: File,
  kind: "image" | "video",
): Promise<string> {
  if (!file.size || file.size > (kind === "image" ? 20 : 60) * 1024 * 1024)
    throw new Error("Choose a file up to 20 MB per image or 60 MB per reel.");
  const signed = await requestJSON("/api/admin/media-sign", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind }),
  });
  if (signed.localUpload) {
    const uploaded = await requestJSON(signed.url, {
      method: "POST",
      headers: { "Content-Type": file.type, "X-Media-Kind": kind },
      body: file,
    });
    if (
      uploaded.resource_type !== kind ||
      typeof uploaded.public_id !== "string"
    )
      throw new Error("The studio could not save this file.");
    return uploaded.public_id;
  }
  const form = new FormData();
  for (const [name, v] of Object.entries(signed.fields))
    form.append(name, String(v));
  form.append("file", file);
  const res = await fetch(signed.url, { method: "POST", body: form });
  const result = await res.json();
  if (
    !res.ok ||
    result.public_id !== signed.fields.public_id ||
    result.resource_type !== kind
  )
    throw new Error("Cloudinary could not accept this file.");
  return result.public_id;
}
function MediaFields({
  value,
  change,
  onBusy,
}: {
  value: Row;
  change: (v: Row) => void;
  onBusy: (b: boolean) => void;
}) {
  const [pending, setPending] = useState(""),
    [error, setError] = useState("");
  const specs = [
    ["coverImageId", "Cover image"],
    ["beforeImageId", "Before photo"],
    ["afterImageId", "After photo"],
    ["videoReelId", "Video reel"],
  ];
  async function upload(key: string, file: File) {
    const kind = key === "videoReelId" ? "video" : "image";
    setPending(key);
    onBusy(true);
    setError("");
    try {
      change({ ...value, [key]: await uploadStudioMedia(file, kind) });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setPending("");
      onBusy(false);
    }
  }
  return (
    <fieldset className="studio-section">
      <legend>Portfolio media</legend>
      <div className="studio-media-grid">
        {specs.map(([key, label]) => (
          <div key={key} className="studio-media-field">
            <strong>{label}</strong>
            {!!value[key] && (key === "videoReelId" ? (
              <video controls muted aria-label={label} preload="metadata" src={mediaUrl(str(value[key]), 360, true)} style={{ width: "100%", maxHeight: 180 }} />
            ) : (
              <img src={mediaUrl(str(value[key]), 360)} alt={label} style={{ width: "100%", height: 160, objectFit: "contain" }} />
            ))}
            <small>{str(value[key]) || "No file selected"}</small>
            <label className="studio-file">
              <Upload size={15} />
              {pending === key ? "Uploading…" : value[key] ? "Replace file" : "Choose file"}
              <input
                disabled={!!pending}
                type="file"
                accept={
                  key === "videoReelId"
                    ? "video/mp4,video/webm,video/quicktime"
                    : "image/jpeg,image/png,image/webp,image/avif"
                }
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void upload(key, file);
                  e.target.value = "";
                }}
              />
            </label>
            {key !== "coverImageId" && !!value[key] && (
              <button
                type="button"
                className="studio-text"
                onClick={() => {
                  const next = { ...value };
                  delete next[key];
                  change(next);
                }}
              >
                Remove file
              </button>
            )}
          </div>
        ))}
      </div>
      {error && (
        <p role="alert" className="studio-error">
          {error}
        </p>
      )}
    </fieldset>
  );
}
export function CredentialPreview({
  imageId,
  alt,
  thumbnail = false,
}: {
  imageId: string;
  alt: string;
  thumbnail?: boolean;
}) {
  const [failed, setFailed] = useState("");
  if (!imageId || failed === imageId)
    return thumbnail ? null : (
      <p className="studio-image-hint">
        {imageId
          ? "Image preview unavailable. Choose a replacement to update it."
          : "Choose a photograph or a scan of this credential."}
      </p>
    );
  return (
    <img
      className={
        thumbnail ? "studio-credential-thumb" : "studio-credential-image"
      }
      src={mediaUrl(imageId, thumbnail ? 160 : 850)}
      alt={thumbnail ? "" : alt || "Credential preview"}
      width={thumbnail ? 52 : 600}
      height={thumbnail ? 60 : 340}
      loading={thumbnail ? "lazy" : "eager"}
      onError={() => setFailed(imageId)}
    />
  );
}
function CredentialMedia({
  value,
  change,
  onBusy,
}: {
  value: Row;
  change: (v: Row) => void;
  onBusy: (v: boolean) => void;
}) {
  const [uploading, setUploading] = useState(false),
    [error, setError] = useState("");
  async function upload(file: File) {
    setError("");
    setUploading(true);
    onBusy(true);
    try {
      change({ ...value, imageId: await uploadStudioMedia(file, "image") });
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "The image could not be uploaded.",
      );
    } finally {
      setUploading(false);
      onBusy(false);
    }
  }
  return (
    <fieldset className="studio-section">
      <legend>Credential image</legend>
      <div className="studio-credential-media">
        <CredentialPreview imageId={str(value.imageId)} alt={str(value.alt)} />
        <div className="studio-actions">
          <label className="studio-file">
            <Upload size={15} />
            {uploading
              ? "Uploading…"
              : value.imageId
                ? "Replace image"
                : "Choose image"}
            <input
              type="file"
              aria-label="Upload credential image"
              accept="image/jpeg,image/png,image/webp,image/avif"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void upload(f);
              }}
              disabled={uploading}
            />
          </label>
          {Boolean(value.imageId) && (
            <button
              type="button"
              className="studio-text"
              disabled={uploading}
              onClick={() => {
                setError("");
                change({ ...value, imageId: "" });
              }}
            >
              Remove image
            </button>
          )}
        </div>
        {error && (
          <p className="studio-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </fieldset>
  );
}
export function DetailsForm({
  section,
  value,
  change,
  existing,
  onBusy,
  studioTimezone,
}: {
  section: Section;
  value: Row;
  change: (r: Row) => void;
  existing: boolean;
  onBusy: (v: boolean) => void;
  studioTimezone?: string;
}) {
  const fields = (spec: Field[]) => (
    <Fields fields={spec} value={value} change={change} />
  );
  if (section === "offers")
    return (
      <>
        <p>
          Clients qualify on the date they book in the studio’s time zone
          {studioTimezone ? " (" + studioTimezone + ")" : ""}. Both dates are
          included.
        </p>
        {fields([
          f("name", "Offer name", "short", { maxLength: 120 }),
          f(
            "discountPercent",
            "Discount on the booking subtotal (%)",
            "number",
            { min: 1, max: 100 },
          ),
          f("startDate", "Booking start date", "date"),
          f("endDate", "Booking end date", "date"),
          f("isActive", "Enable this offer", "toggle"),
        ])}
        <p>
          The discount applies to the whole booking subtotal, including the
          package and extras. If offers overlap, clients receive the highest
          eligible percentage. The deposit is calculated from the discounted
          total.
        </p>
      </>
    );
  if (section === "transformations") return <>
    {fields([f("title","Client or look title"),f("caption","Caption","long",{optional:true}),f("displayOrder","Display order (lowest first)","number",{min:0,max:999999}),f("visible","Show on homepage","toggle")])}
    <ClientPhotos value={value} change={change} onBusy={onBusy} />
  </>;
  if (section === "credentials")
    return (
      <>
        {fields([
          f("title", "Credential title", "short", { maxLength: 140 }),
          pick("kind", "Category", [
            "certificate",
            "diploma",
            "artist_photo",
            "achievement",
          ]),
          f(
            "organization",
            value.kind === "artist_photo"
              ? "Artist or studio name (optional)"
              : value.kind === "achievement"
                ? "Recognising organisation (optional)"
                : "Issuing organisation (optional)",
            "short",
            {
              optional: true,
              maxLength: 160,
            },
          ),
          f("year", "Year (YYYY, optional)", "short", {
            optional: true,
            maxLength: 4,
            pattern: "[0-9]{4}",
          }),
          f("caption", "Caption (optional)", "long", {
            optional: true,
            maxLength: 1200,
          }),
          f("displayOrder", "Display order (lowest first)", "number", {
            min: 0,
            max: 999999,
          }),
          f("isDemo", "Example item", "toggle"),
        ])}
        <CredentialMedia value={value} change={change} onBusy={onBusy} />
        {fields([
          f("alt", "Image description for screen readers", "long", {
            optional: true,
            maxLength: 300,
          }),
        ])}
      </>
    );
  if (section === "portfolio")
    return (
      <>
        {fields([
          f("title", "Look title"),
          f("slug", "URL slug"),
          f("caption", "Caption", "long", { optional: true }),
          f("stylingMins", "Styling time (minutes)", "number", { min: 1 }),
          f("lightingType", "Lighting"),
          f("displayOrder", "Display order", "number"),
          f("isFeatured", "Feature this look", "toggle"),
        ])}
        <MediaFields
          value={asRow(value.media)}
          change={(media) => change({ ...value, media })}
          onBusy={onBusy}
        />
        <Entries
          title="Gallery tags"
          data={rows(value.tags)}
          change={(tags) => change({ ...value, tags })}
          fields={[
            pick("category", "Category", [
              "occasion",
              "technique",
              "skin_tone",
            ]),
            f("name", "Display name"),
            f("slug", "Filter slug"),
          ]}
        />
        <Entries
          title="Product breakdown"
          data={rows(value.products)}
          change={(products) => change({ ...value, products })}
          fields={[
            f("brand", "Brand"),
            f("productName", "Product name"),
            f("category", "Product category"),
            f("shadeOrNotes", "Shade or notes", "short", { optional: true }),
          ]}
        />
      </>
    );
  if (section === "services")
    return fields([
      f("name", "Package name"),
      f("slug", "URL slug"),
      pick("category", "Category", [
        "bridal",
        "sider",
        "party",
        "editorial",
        "trial",
      ]),
      f("basePriceMinor", "Base price (₹)", "money", { min: 1 }),
      f("depositPercent", "Deposit (%)", "number", { min: 1, max: 100 }),
      f("durationMins", "Duration (minutes)", "number", { min: 1 }),
      f("description", "Description", "long"),
      f("inclusions", "Inclusions (one per line)", "list"),
      f("displayOrder", "Display order", "number"),
      f("isActive", "Available for booking", "toggle"),
    ]);
  if (section === "content") {
    const k = str(value.sectionKey),
      v = value.payload,
      assign = (payload: unknown) => change({ ...value, payload });
    return (
      <>
        <label>
          Page section
          <select
            disabled={existing}
            value={k}
            onChange={(e) =>
              change({
                sectionKey: e.target.value,
                payload: structuredClone(contentDefaults[e.target.value]),
              })
            }
          >
            {Object.keys(contentDefaults).map((k) => (
              <option key={k} value={k}>
                {nameOf(k)}
              </option>
            ))}
          </select>
        </label>
        {k === "pricing_rules" ? (
          <Fields
            value={asRow(v)}
            change={assign}
            fields={[
              f("extraGuestMinor", "Package guest fee (₹). Beauty menus use the midpoint of the service price range.", "money"),
              f("travelPerKmMinor", "Travel per km (₹)", "money"),
              f("includedKm", "Included distance (km)", "number"),
              f("earlyBefore", "Early call before", "time"),
              f("earlyFeeMinor", "Package early call fee (₹)", "money"),
            ]}
          />
        ) : k === "faqs" ? (
          <Entries
            key={k}
            title="Frequently asked questions"
            data={rows(v)}
            change={assign}
            fields={[f("question", "Question"), f("answer", "Answer", "long")]}
          />
        ) : k === "skin_prep_guide" ? (
          <Entries
            key={k}
            title="Preparation timeline"
            data={rows(v)}
            change={assign}
            fields={[
              f("when", "When"),
              f("title", "Title"),
              f("steps", "Steps (one per line)", "list"),
            ]}
          />
        ) : (
          <Fields
            fields={[
              f(
                "items",
                k === "kit_brands"
                  ? "Brands (one per line)"
                  : "Hygiene steps (one per line)",
                "list",
                { optional: true },
              ),
            ]}
            value={{ items: v }}
            change={(r) => assign(r.items)}
          />
        )}
      </>
    );
  }
  if (section === "reviews")
    return fields([
      f("clientName", "Client name"),
      f("eventLabel", "Event label"),
      f("portfolioItemId", "Finished look (optional)", "look", { optional: true }),
      f("bookingId", "Verified client booking", "booking", { optional: true }),
      f("rating", "Rating (1–5)", "number", { min: 1, max: 5 }),
      f("reviewText", "Client review", "long"),
      f("displayOrder", "Display order (lowest first)", "number", { min: 0, max: 999999 }),
      f("isVerified", "Verified booking", "toggle"),
      f("isPublished", "Published", "toggle"),
    ]);
  if (section === "inquiries")
    return fields([
      pick("status", "Inquiry stage", [
        "new",
        "quoted",
        "declined",
        "archived",
      ]),
      f("eventDate", "Agreed event date", "date"),
      f("readyByTime", "Agreed ready-by time", "time"),
      pick("slotLabel", "Reserved session", ["morning", "evening", "full_day"]),
    ]);
  if (section === "bookings")
    return (
      <>
        {fields([f("trialNotes", "Trial notes", "long", { optional: true })])}
        <Entries
          title="Wedding-day schedule"
          fields={[f("time", "Time", "time"), f("task", "Activity")]}
          data={rows(value.daySchedule)}
          change={(daySchedule) => change({ ...value, daySchedule })}
        />
      </>
    );
  return fields([
    f("blockDate", "Date", "date"),
    pick("slotLabel", "Session", ["full_day", "morning", "evening"]),
    f("notes", "Reason", "long", { optional: true }),
  ]);
}
export function editable(section: Section, r: Row) {
  const defaults = blank(section),
    data: Row = {};
  for (const [key, fallback] of Object.entries(defaults))
    data[key] = r[key] ?? fallback;
  if (section === "reviews" && r.bookingId) data.bookingId = r.bookingId;
  return data;
}
// Trim blank lines introduced when pasting multiline inclusion lists or a guide.
export function cleanLists(v: unknown): unknown {
  if (Array.isArray(v))
    return v.filter((x) => typeof x !== "string" || x.trim()).map(cleanLists);
  if (v && typeof v === "object")
    return Object.fromEntries(
      Object.entries(v).map(([k, x]) => [k, cleanLists(x)]),
    );
  return v;
}

function ClientPhotos({value,change,onBusy}: {
  value: Row; change: (value: Row) => void; onBusy: (busy: boolean) => void;
}) {
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const after = value.after as string[];
  async function upload(index: number, file: File) {
    setBusy(true);
    onBusy(true);
    setError("");
    try {
      const photo = await uploadStudioMedia(file,"image");
      if (!index) change({...value,before:photo});
      else {
        const photos = [...after];
        photos[index-1] = photo;
        change({...value,after:photos});
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setBusy(false);
      onBusy(false);
    }
  }
  return <fieldset className="studio-section" disabled={busy}>
    <legend>Client photos</legend>
    <p>Upload one before photo and one to three after photos approved for public display.</p>
    <div className="studio-media-grid">
      {[str(value.before), ...after, ...(after.length < 3 ? [""] : [])].map((photo,index)=>{
        const label = index ? "After makeup " + index : "Before makeup";
        return <div key={index} className="studio-media-field">
          <strong>{label}</strong>
          {photo && <img src={mediaUrl(photo,320)} alt={label} style={{width:"100%",height:170,objectFit:"contain"}} />}
          <label className="studio-file">
            <Upload size={16}/>{busy ? "Uploading…" : photo ? "Replace" : "Upload"}
            <input aria-label={label} type="file" accept="image/jpeg,image/png,image/webp,image/avif"
              onChange={event=>{
                const file=event.target.files?.[0];
                event.target.value="";
                if(file) void upload(index,file);
              }}/>
          </label>
          {index>1 && photo && <button type="button" className="studio-text"
            onClick={()=>{
              const photos=[...after];
              [photos[index-2],photos[index-1]]=[photos[index-1],photos[index-2]];
              change({...value,after:photos});
            }}>Move earlier</button>}
          {index>0 && photo && <button type="button" className="studio-text"
            onClick={()=>change({...value,after:after.filter((_,i)=>i!==index-1)})}>Remove {label.toLowerCase()}</button>}
        </div>;
      })}
    </div>
    {error && <p role="alert">{error}</p>}
  </fieldset>;
}
