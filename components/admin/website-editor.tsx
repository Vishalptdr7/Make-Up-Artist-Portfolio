"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { StudioLogo, usesBuiltInLogo } from "@/components/brand/StudioLogo";
import { Upload } from "lucide-react";
import { websiteSchema, type WebsiteSettings } from "@/lib/catalog/website";
import { heroPortraits } from "@/lib/catalog/hero-portraits";
import {
  action,
  requestJSON,
  StudioApiError,
  uploadStudioMedia,
} from "./forms";
import {
  Group,
  LinkFields,
  Links,
  LookPicker,
  OrderedEntries,
  TextFields,
} from "./website-fields";

export type WebsiteRecord = { version: number; payload: WebsiteSettings };
const sectionNames: Record<keyof WebsiteSettings["sections"], string> = {
  portfolio: "Portfolio gallery",
  credentials: "Artist credentials",
  transformations: "Client transformations",
  comparison: "Before & after",
  services: "Services & packages",
  beautyMenus: "Beauty services",
  booking: "Booking & availability",
  payments: "Payments",
  reviews: "Client reviews",
  kit: "Kit & hygiene",
  faq: "FAQs",
  prep: "Skin preparation",
  instagram: "Instagram",
};
const colorNames: Record<keyof WebsiteSettings["palette"], string> = {
  background: "Page background",
  text: "Text",
  surface: "Secondary surface",
  gold: "Champagne detail",
  accent: "Accent & buttons",
};
export function WebsiteEditor({
  initial,
  onDirty,
  onBusy,
  onPublished,
}: {
  initial: WebsiteRecord;
  onDirty: (dirty: boolean) => void;
  onBusy: (busy: boolean) => void;
  onPublished: (brand: WebsiteSettings["brand"]) => void;
}) {
  const [saved, setSaved] = useState(initial),
    [draft, setDraft] = useState(initial.payload);
  const [status, setStatus] = useState(""),
    [error, setError] = useState(""),
    [conflict, setConflict] = useState(false);
  const [working, setWorking] = useState<"save" | "reload" | "upload" | null>(
    null,
  );
  const form = useRef<HTMLFormElement>(null);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved.payload);
  useEffect(() => {
    onDirty(dirty);
    if (!dirty) return;
    const prevent = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", prevent);
    return () => window.removeEventListener("beforeunload", prevent);
  }, [dirty, onDirty]);
  useEffect(() => {
    onBusy(!!working);
    return () => onBusy(false);
  }, [working, onBusy]);
  function set<K extends keyof WebsiteSettings>(
    key: K,
    value: WebsiteSettings[K],
  ) {
    setStatus("");
    setDraft((prev) => ({ ...prev, [key]: value }));
  }
  async function publish(event: FormEvent) {
    event.preventDefault();
    if (!dirty || working || conflict) return;
    setError("");
    setStatus("");
    const checked = websiteSchema.safeParse(draft);
    if (!checked.success) {
      const issue = checked.error.issues[0];
      const groupName = String(
        issue.path[0] === "palette" || issue.path[0] === "fonts"
          ? "appearance"
          : issue.path[0] === "comparisonLookSlug"
            ? "sections"
            : issue.path[0],
      );
      const group = form.current?.querySelector<HTMLDetailsElement>(
        `[data-group="${groupName}"]`,
      );
      if (group) {
        group.open = true;
        group.scrollIntoView({ block: "start" });
      }
      setError(issue.path.join(" › ") + " — " + issue.message);
      return;
    }
    setWorking("save");
    try {
      const result = await action("website", "save", undefined, {
        version: saved.version,
        payload: checked.data,
      });
      setSaved({ version: result.version, payload: checked.data });
      setDraft(checked.data);
      onPublished(checked.data.brand);
      setStatus("Website changes published.");
    } catch (e) {
      if (e instanceof StudioApiError && e.status === 409) setConflict(true);
      setError(
        e instanceof Error ? e.message : "Could not publish your changes.",
      );
    } finally {
      setWorking(null);
    }
  }
  async function reload() {
    if (
      !window.confirm(
        "Replace your unsaved edits with the latest published settings?",
      )
    )
      return;
    setWorking("reload");
    try {
      const response = await requestJSON("/api/admin/workspace/website", {
        cache: "no-store",
      });
      const record: WebsiteRecord = response.items[0];
      setSaved(record);
      setDraft(record.payload);
      setConflict(false);
      setError("");
      setStatus("Latest published settings loaded.");
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not reload website settings.",
      );
    } finally {
      setWorking(null);
    }
  }
  async function uploadPhoto(file: File, apply: (id: string) => void) {
    setWorking("upload");
    setError("");
    setStatus("");
    try {
      apply(await uploadStudioMedia(file, "image"));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not upload this image.");
    } finally {
      setWorking(null);
    }
  }
  return (
    <form ref={form} onSubmit={publish} className="studio-form studio-website">
      <datalist id="studio-website-destinations">
        {[
          "#portfolio",
          "#beauty-services",
          "#makeup",
          "#skin",
          "#hair",
          "#credentials",
          "#comparison",
          "#transformations",
          "#services",
          "#booking",
          "#payments",
          "#client-guide",
          "#kit",
          "#faq",
          "#skin-prep",
          "#reviews",
          "#seasonal-offer",
          "#instagram",
          "/admin",
        ].map((target) => (
          <option value={target} key={target} />
        ))}
      </datalist>
      <fieldset
        className="studio-flat studio-website-stack"
        disabled={!!working}
      >
        <Group title="Studio identity & contact" group="brand" open>
          <TextFields
            value={draft.brand}
            change={(brand) => set("brand", brand)}
            fields={[
              ["name", "Artist or studio name", { max: 100 }],
              ["descriptor", "Studio descriptor", { max: 100 }],
              ["city", "City", { max: 100 }],
              ["country", "Country", { max: 100 }],
              ["mapUrl", "Studio map link", { type: "url", max: 2048, hint: "Paste the HTTPS share link to your map pin. Clear this field to show only the address." }],
              ["bio", "Artist biography", { long: true, max: 1200 }],
              ["travelNote", "Travel availability", { max: 140 }],
              ["email", "Public contact email", { type: "email", max: 254 }],
              [
                "instagram",
                "Instagram username",
                { max: 30, hint: "Enter the handle without @." },
              ],
              [
                "whatsapp",
                "Public WhatsApp number",
                {
                  type: "tel",
                  max: 16,
                  hint: "Use international format, including the country code. This opens the public chat shortcut.",
                },
              ],
            ]}
          />
          <div className="studio-logo-control">
            <strong>Studio logo</strong>
            <StudioLogo brand={draft.brand} />
            {usesBuiltInLogo(draft.brand.logoImageId) && (
              <small>The built-in Ritu's Glam artwork is active. Upload a logo to replace it. Your artist name and descriptor remain in the studio byline.</small>
            )}
            {draft.brand.logoImageId && usesBuiltInLogo(draft.brand.logoImageId) && (
              <small>Your previous upload is still saved. Upload it again to display it instead of the RG artwork.</small>
            )}
            <label className="studio-logo-size">
                {usesBuiltInLogo(draft.brand.logoImageId) ? "Logo scale" : "Logo height"}
                <input
                  type="range"
                  min={24}
                  max={200}
                  step={2}
                  aria-valuemin={24}
                  aria-valuemax={200}
                  aria-valuenow={draft.brand.logoHeight}
                  value={draft.brand.logoHeight}
                  onChange={(e) =>
                    set("brand", { ...draft.brand, logoHeight: Number(e.target.value) })
                  }
                />
                <span>{draft.brand.logoHeight}{usesBuiltInLogo(draft.brand.logoImageId) ? "%" : "px"}</span>
              </label>
            <div className="studio-actions">
              <label className="studio-file">
                <Upload size={15} />
                {working === "upload"
                  ? "Uploading…"
                  : draft.brand.logoImageId
                    ? "Replace logo"
                    : "Upload logo"}
                <input
                  type="file"
                  aria-label="Upload studio logo"
                  accept="image/jpeg,image/png,image/webp,image/avif"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void uploadPhoto(f, logoImageId => set("brand", { ...draft.brand, logoImageId }));
                    e.target.value = "";
                  }}
                />
              </label>
              {draft.brand.logoImageId && (
                <button
                  type="button"
                  className="studio-text"
                  onClick={() =>
                    set("brand", { ...draft.brand, logoImageId: "" })
                  }
                >
                  {usesBuiltInLogo(draft.brand.logoImageId) ? "Clear previous logo selection" : "Use built-in RG logo"}
                </button>
              )}
            </div>
          </div>
        </Group>
        <Group title="Colours & typography" group="appearance">
          <div className="studio-fields">
            {(Object.keys(colorNames) as (keyof typeof colorNames)[]).map(
              (key) => (
                <label key={key}>
                  {colorNames[key]}
                  <span className="studio-swatch">
                    <input
                      aria-label={colorNames[key] + " colour picker"}
                      type="color"
                      value={
                        /^#[0-9a-f]{6}$/i.test(draft.palette[key])
                          ? draft.palette[key]
                          : "#000000"
                      }
                      onChange={(e) =>
                        set("palette", {
                          ...draft.palette,
                          [key]: e.target.value,
                        })
                      }
                    />
                    <input
                      aria-label={colorNames[key] + " hex value"}
                      maxLength={7}
                      value={draft.palette[key]}
                      onChange={(e) =>
                        set("palette", {
                          ...draft.palette,
                          [key]: e.target.value,
                        })
                      }
                    />
                  </span>
                </label>
              ),
            )}
            <label>
              Heading typeface
              <select
                value={draft.fonts.heading}
                onChange={(e) =>
                  set("fonts", {
                    ...draft.fonts,
                    heading: e.target
                      .value as WebsiteSettings["fonts"]["heading"],
                  })
                }
              >
                <option value="editorial">Editorial serif</option>
                <option value="classic">Classic serif</option>
                <option value="modern">Modern sans serif</option>
              </select>
            </label>
            <label>
              Body typeface
              <select
                value={draft.fonts.body}
                onChange={(e) =>
                  set("fonts", {
                    ...draft.fonts,
                    body: e.target.value as WebsiteSettings["fonts"]["body"],
                  })
                }
              >
                <option value="sans">Sans serif</option>
                <option value="serif">Serif</option>
              </select>
            </label>
          </div>
          <div
            className="studio-theme-preview"
            style={{
              backgroundColor: draft.palette.background,
              color: draft.palette.text,
              borderColor: draft.palette.gold,
              fontFamily:
                draft.fonts.body === "serif"
                  ? "Georgia,serif"
                  : "var(--st-sans)",
            }}
          >
            <strong
              style={{
                fontFamily:
                  draft.fonts.heading === "modern"
                    ? "var(--st-sans)"
                    : draft.fonts.heading === "classic"
                      ? "Georgia,serif"
                      : "var(--st-serif)",
              }}
            >
              {draft.brand.name}
            </strong>
            <span>{draft.brand.descriptor}</span>
            <i style={{ background: draft.palette.accent }} />
            <i style={{ background: draft.palette.surface }} />
            <i style={{ background: draft.palette.gold }} />
          </div>
        </Group>
        <Group title="Homepage hero" group="hero">
          <small>Clear either button label to hide that button. Keep its destination for later.</small>
          <TextFields
            value={draft.hero}
            change={(v) => set("hero", v)}
            fields={[
              ["eyebrow", "Small heading", { max: 100 }],
              ["heading", "Headline", { max: 160 }],
              ["accent", "Accent headline", { max: 160 }],
              ["description", "Introduction", { long: true, max: 1200 }],
            ]}
          />
          <fieldset className="studio-ordered">
            <legend>Primary button</legend>
            <LinkFields
              value={draft.hero.primary}
              change={(v) => set("hero", { ...draft.hero, primary: v })}
            />
          </fieldset>
          <fieldset className="studio-ordered">
            <legend>Secondary button</legend>
            <LinkFields
              value={draft.hero.secondary}
              change={(v) => set("hero", { ...draft.hero, secondary: v })}
            />
          </fieldset>
          <p>
            Choose up to ten published looks. An empty selection uses your
            featured portfolio.
          </p>
          <label className="studio-check">
            <input type="checkbox" checked={draft.hero.showFallbackPhoto}
              onChange={e => set("hero", { ...draft.hero, showFallbackPhoto: e.target.checked })} />
            Show the sample bridal portrait when no looks are published
          </label>
          <fieldset className="studio-ordered">
            <legend>Additional editorial portraits</legend>
            <p>These AI-generated examples rotate after your portfolio photos every three seconds. Uncheck any portrait to hide it.</p>
            <div className="studio-media-grid">
              {heroPortraits.map(photo => (
                <label key={photo.id} className="studio-check">
                  <input type="checkbox" checked={draft.hero.editorialIds.includes(photo.id)}
                    onChange={e => set("hero", { ...draft.hero, editorialIds: e.target.checked
                      ? [...draft.hero.editorialIds, photo.id]
                      : draft.hero.editorialIds.filter(id => id !== photo.id) })} />
                  <img src={photo.image} width={56} height={56} loading="lazy" alt="" />
                  {photo.name}
                </label>
              ))}
            </div>
          </fieldset>
          <OrderedEntries
            title="Hero photographs"
            noun="Slide"
            items={draft.hero.slides}
            change={(slides) => set("hero", { ...draft.hero, slides })}
            add={() => ({ lookSlug: "", caption: "", alt: "" })}
            limit={10}
            render={(slide, replace) => (
              <>
                <LookPicker
                  kind="hero"
                  label="Portfolio look"
                  value={slide.lookSlug}
                  onChange={(lookSlug) => replace({ ...slide, lookSlug })}
                />
                <TextFields
                  value={slide}
                  change={replace}
                  fields={[
                    ["caption", "Photograph caption", { max: 160 }],
                    [
                      "alt",
                      "Image description for screen readers",
                      { max: 300 },
                    ],
                  ]}
                />
              </>
            )}
          />
        </Group>
        <Group title="Header navigation" group="navigation">
          <p>
            Choose a page section, an internal path, an HTTPS address or a
            mailto link.
          </p>
          <Links
            title="Navigation links"
            value={draft.navigation.links}
            change={(links) =>
              set("navigation", { ...draft.navigation, links })
            }
          />
          <fieldset className="studio-ordered">
            <legend>Booking button</legend>
            <small>Clear the label to hide this header button.</small>
            <LinkFields
              value={draft.navigation.booking}
              change={(booking) =>
                set("navigation", { ...draft.navigation, booking })
              }
            />
          </fieldset>
        </Group>
        <Group title="Homepage sections" group="sections">
          <fieldset className="studio-ordered">
            <legend>Homepage order</legend>
            <small>The hero stays first. Hidden sections keep their position for when you show them again.</small>
            {draft.sectionOrder.map((key, index) => {
              const name = key === "guide" ? "Client guide, Instagram and reviews"
                : key === "booking" ? "Packages, booking and payments" : sectionNames[key];
              const move = (to: number) => {
                const order = [...draft.sectionOrder];
                [order[index], order[to]] = [order[to], order[index]];
                set("sectionOrder", order);
              };
              return <div key={key} className="studio-actions">
                <span>{index + 1}. {name}</span>
                <button type="button" className="studio-text" aria-label={"Move " + name + " up"}
                  disabled={index === 0} onClick={() => move(index - 1)}>Move up</button>
                <button type="button" className="studio-text" aria-label={"Move " + name + " down"}
                  disabled={index === draft.sectionOrder.length - 1} onClick={() => move(index + 1)}>Move down</button>
              </div>;
            })}
          </fieldset>
          {(
            Object.keys(sectionNames) as (keyof WebsiteSettings["sections"])[]
          ).map((key) => {
            const current = draft.sections[key];
            const replace = (section: typeof current) =>
              set("sections", { ...draft.sections, [key]: section });
            return (
              <details key={key} className="studio-website-section">
                <summary>
                  {sectionNames[key]}
                  <small>{current.visible ? "Visible" : "Hidden"}</small>
                </summary>
                <div>
                  <label className="studio-check">
                    <input
                      type="checkbox"
                      checked={current.visible}
                      onChange={(e) =>
                        replace({ ...current, visible: e.target.checked })
                      }
                    />
                    Show this section
                  </label>
                  {key === "booking" && (
                    <small>
                      Hiding booking also hides the homepage payment section and
                      package booking links.
                    </small>
                  )}
                  {key === "payments" && (
                    <small>
                      Checkout also requires Razorpay to be enabled on the server.
                      When it is off, clients can still get estimates and send inquiries.
                    </small>
                  )}
                  <TextFields
                    value={current}
                    change={replace}
                    fields={[
                      ["eyebrow", "Small heading", { max: 100 }],
                      ["title", "Section heading", { max: 140 }],
                      ["accent", "Accent heading", { max: 140 }],
                      [
                        "intro",
                        "Section introduction",
                        { long: true, max: 1200 },
                      ],
                    ]}
                  />
                  {key === "reviews" && (
                    <TextFields value={draft.sections.reviews} change={replace} fields={[
                      ["emptyText", "Message when there are no reviews", { max: 600 }],
                      ["shareLabel", "WhatsApp review button (clear to hide)", { max: 100 }],
                      ["shareMessage", "Prefilled WhatsApp review message", { max: 600 }],
                    ]} />
                  )}
                  {key === "comparison" && (
                    <LookPicker
                      kind="comparison"
                      label="Before-and-after look"
                      value={draft.comparisonLookSlug}
                      onChange={(v) => set("comparisonLookSlug", v)}
                    />
                  )}
                </div>
              </details>
            );
          })}
        </Group>
        <Group title="Footer & contact invitation" group="footer">
          <TextFields
            value={draft.footer}
            change={(v) => set("footer", v)}
            fields={[
              ["contactHeading", "Contact heading", { max: 120 }],
              ["contactLabel", "Contact button label", { max: 64 }],
              ["contactText", "Contact description", { long: true, max: 600 }],
              [
                "copyright",
                "Copyright line",
                {
                  max: 240,
                  hint: "Use {year}, {name} and {descriptor} to keep the line current.",
                },
              ],
            ]}
          />
          <Links
            title="Footer links"
            value={draft.footer.links}
            change={(links) => set("footer", { ...draft.footer, links })}
          />
        </Group>
        <Group title="Search & sharing" group="seo">
          <TextFields
            value={draft.seo}
            change={(v) => set("seo", v)}
            fields={[
              ["title", "Page title", { max: 160 }],
              [
                "description",
                "Search description",
                {
                  long: true,
                  max: 500,
                  hint: "Use {name} or {city} to follow your studio profile.",
                },
              ],
            ]}
          />
        </Group>
      </fieldset>
      <div className="studio-website-publish">
        {error && (
          <p role="alert" className="studio-error">
            {error}
          </p>
        )}
        {conflict && (
          <button
            type="button"
            className="studio-outline"
            disabled={!!working}
            onClick={reload}
          >
            Reload published version
          </button>
        )}
        <div className="studio-actions">
          <button
            className="studio-primary"
            disabled={!dirty || !!working || conflict}
          >
            {working === "save" ? "Publishing…" : "Publish website changes"}
          </button>
          <span role="status">
            {status || (dirty ? "Unpublished changes" : "Up to date")}
          </span>
        </div>
      </div>
    </form>
  );
}
