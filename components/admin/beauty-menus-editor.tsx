"use client";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Upload } from "lucide-react";
import type { BeautyMenus } from "@/lib/catalog/beauty-menus";
import { mediaUrl } from "@/lib/catalog/media";
import {
  action,
  requestJSON,
  StudioApiError,
  uploadStudioMedia,
} from "./forms";
import { OrderedEntries } from "./website-fields";
import {
  blankService,
  categoryNames,
  editMenus,
  inputId,
  MenuInputError,
  publishableMenus,
  type DraftCategory,
  type MenuKey,
} from "./beauty-menu-draft";

export type BeautyMenusRecord = { version: number; payload: BeautyMenus };
type ImageFields = { imageId: string; imageAlt: string };

function TextInput({
  id,
  label,
  value,
  change,
  max,
  long,
  price,
  invalid,
}: {
  id: string;
  label: string;
  value: string;
  change: (value: string) => void;
  max?: number;
  long?: boolean;
  price?: boolean;
  invalid?: boolean;
}) {
  const common = {
    id,
    value,
    maxLength: max,
    "aria-labelledby": id + "-label",
    "aria-invalid": invalid || undefined,
    "aria-describedby": invalid ? "beauty-menu-error" : undefined,
  };
  return (
    <label className={long ? "studio-wide" : undefined} htmlFor={id}>
      <span id={id + "-label"}>{label}</span>
      {long ? (
        <textarea
          {...common}
          rows={3}
          onChange={(e) => change(e.target.value)}
        />
      ) : (
        <input
          {...common}
          type="text"
          inputMode={price ? "decimal" : undefined}
          onChange={(e) => change(e.target.value)}
        />
      )}
    </label>
  );
}
function MenuImage({
  type,
  value,
  change,
  altId,
  working,
  upload,
  invalid,
}: {
  type: "category" | "service";
  value: ImageFields;
  change: (fields: ImageFields) => void;
  altId: string;
  working: string | null;
  upload: (
    file: File,
    target: string,
    complete: (imageId: string) => void,
  ) => Promise<void>;
  invalid?: boolean;
}) {
  const label = type === "category" ? "Category image" : "Service image";
  return (
    <fieldset className="studio-ordered">
      <legend>{label}</legend>
      <div className="studio-logo-control">
        {value.imageId && (
          <img
            width={170}
            height={72}
            alt={value.imageAlt || label + " preview"}
            src={mediaUrl(value.imageId, 360)}
          />
        )}
        <div className="studio-actions">
          <label className="studio-file">
            <Upload size={16} />
            {working === altId
              ? "Uploading…"
              : (value.imageId ? "Replace " : "Upload ") + type + " image"}
            <input
              type="file"
              aria-label={"Upload " + type + " image"}
              accept="image/jpeg,image/png,image/webp,image/avif"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file)
                  void upload(file, altId, (imageId) =>
                    change({ imageAlt: value.imageAlt, imageId }),
                  );
              }}
            />
          </label>
          {value.imageId && (
            <button
              type="button"
              className="studio-text"
              onClick={() => change({ imageId: "", imageAlt: "" })}
            >
              Remove {type} image
            </button>
          )}
        </div>
        <TextInput
          id={altId}
          label={label + " description"}
          max={300}
          value={value.imageAlt}
          invalid={invalid}
          change={(imageAlt) => change({ imageId: value.imageId, imageAlt })}
        />
      </div>
    </fieldset>
  );
}

export function BeautyMenusEditor({
  initial,
  onDirty,
  onBusy,
}: {
  initial: BeautyMenusRecord;
  onDirty: (value: boolean) => void;
  onBusy: (value: boolean) => void;
}) {
  const [saved, setSaved] = useState(initial),
    [draft, setDraft] = useState(() => editMenus(initial.payload));
  const [key, setKey] = useState<MenuKey>("makeup"),
    [openId, setOpenId] = useState("");
  const [working, setWorking] = useState<string | null>(null),
    [conflict, setConflict] = useState(false);
  const [error, setError] = useState(""),
    [invalid, setInvalid] = useState(""),
    [notice, setNotice] = useState("");
  const baseline = useMemo(
    () => JSON.stringify(editMenus(saved.payload)),
    [saved.payload],
  );
  const dirty = JSON.stringify(draft) !== baseline,
    menu = draft[key];
  useEffect(() => {
    onDirty(dirty);
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, onDirty]);
  useEffect(() => {
    onBusy(!!working);
    return () => onBusy(false);
  }, [working, onBusy]);
  useEffect(() => {
    if (invalid) document.getElementById(invalid)?.focus();
  }, [invalid]);
  function update(value: DraftCategory) {
    setNotice("");
    setInvalid("");
    if (!conflict) setError("");
    setDraft((old) => ({ ...old, [key]: value }));
  }
  async function upload(
    file: File,
    target: string,
    complete: (id: string) => void,
  ) {
    setWorking(target);
    if (!conflict) setError("");
    setNotice("");
    try {
      complete(await uploadStudioMedia(file, "image"));
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "The image could not be uploaded.",
      );
    } finally {
      setWorking(null);
    }
  }
  async function publish(event: FormEvent) {
    event.preventDefault();
    if (!dirty || working || conflict) return;
    setNotice("");
    setError("");
    setInvalid("");
    try {
      const payload = publishableMenus(draft);
      setWorking("publish");
      const response = await action("beauty_menus", "save", undefined, {
        version: saved.version,
        payload,
      });
      setSaved({ version: response.version, payload });
      setDraft(editMenus(payload));
      setNotice("Beauty menus published.");
    } catch (e) {
      if (e instanceof MenuInputError) {
        setKey(e.menu);
        setOpenId(e.serviceId || "");
        setInvalid(inputId(e.menu, e.field, e.serviceId));
      }
      if (e instanceof StudioApiError && e.status === 409) {
        setConflict(true);
        setError(
          "Another tab published changes to these menus. Your edits are still here. Copy anything you want to keep before reloading.",
        );
      } else
        setError(
          e instanceof Error
            ? e.message
            : "Could not publish the beauty menus.",
        );
    } finally {
      setWorking(null);
    }
  }
  async function reload() {
    if (
      !window.confirm(
        "Replace your unpublished edits with the latest published menus?",
      )
    )
      return;
    setWorking("reload");
    try {
      const data = await requestJSON("/api/admin/workspace/beauty_menus", {
        cache: "no-store",
      });
      const record: BeautyMenusRecord = data.items[0];
      setSaved(record);
      setDraft(editMenus(record.payload));
      setConflict(false);
      setError("");
      setInvalid("");
      setOpenId("");
      setNotice("Latest published menus loaded.");
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Could not reload the published menus.",
      );
    } finally {
      setWorking(null);
    }
  }
  const categoryField = (field: string) => inputId(key, field);
  return (
    <form noValidate className="studio-form studio-website" onSubmit={publish}>
      <fieldset
        disabled={!!working}
        className="studio-flat studio-website-stack"
      >
        <div
          role="group"
          aria-label="Beauty menu categories"
          className="studio-actions"
        >
          {(Object.keys(categoryNames) as MenuKey[]).map((k) => (
            <button
              type="button"
              key={k}
              aria-pressed={key === k}
              className={key === k ? "studio-primary" : "studio-outline"}
              onClick={() => {
                setKey(k);
                setOpenId("");
              }}
            >
              {categoryNames[k]}
            </button>
          ))}
        </div>
        <section
          aria-label={categoryNames[key] + " menu"}
          className="studio-website-group"
        >
          <div className="studio-website-group-body">
            <div className="studio-fields">
              <TextInput
                id={categoryField("title")}
                label="Category title"
                max={120}
                value={menu.title}
                invalid={invalid === categoryField("title")}
                change={(title) => update({ ...menu, title })}
              />
              <label>
                Category display order (lowest first)
                <input type="number" min={0} max={999999} step={1}
                  placeholder={String(Object.keys(categoryNames).indexOf(key))}
                  value={menu.displayOrder ?? ""}
                  onChange={e => update({ ...menu, displayOrder: e.target.value === "" ? undefined : e.target.valueAsNumber })}
                />
              </label>
              <label className="studio-check">
                <input
                  type="checkbox"
                  checked={menu.isVisible}
                  onChange={(e) =>
                    update({ ...menu, isVisible: e.target.checked })
                  }
                />
                Show category
              </label>
              <TextInput
                long
                id={categoryField("intro")}
                label="Introduction"
                max={700}
                value={menu.intro}
                invalid={invalid === categoryField("intro")}
                change={(intro) => update({ ...menu, intro })}
              />
              <TextInput
                long
                id={categoryField("inclusions")}
                label="Inclusions (one per line)"
                value={menu.inclusions}
                invalid={invalid === categoryField("inclusions")}
                change={(inclusions) => update({ ...menu, inclusions })}
              />
            </div>
            <MenuImage
              type="category"
              value={menu}
              altId={categoryField("imageAlt")}
              working={working}
              upload={upload}
              invalid={invalid === categoryField("imageAlt")}
              change={(fields) => update({ ...menu, ...fields })}
            />
            <OrderedEntries
              title="Services"
              noun="Service"
              items={menu.services}
              itemKey={(service) => service.id}
              limit={50}
              add={() => {
                const service = blankService();
                setOpenId(service.id);
                return service;
              }}
              change={(services) => update({ ...menu, services })}
              render={(service, replace) => {
                const field = (name: string) => inputId(key, name, service.id),
                  expanded = openId === service.id;
                return (
                  <>
                    <button
                      type="button"
                      className="studio-outline"
                      style={{ overflowWrap: "anywhere", textAlign: "start" }}
                      aria-expanded={expanded}
                      aria-controls={field("panel")}
                      onClick={() => setOpenId(expanded ? "" : service.id)}
                    >
                      {service.name || "Untitled service"}
                      {service.isVisible ? "" : " · Hidden"}
                    </button>
                    <div id={field("panel")} hidden={!expanded}>
                      {expanded && (
                        <div className="studio-form">
                          <div className="studio-fields">
                            <TextInput
                              id={field("name")}
                              label="Service name"
                              max={120}
                              value={service.name}
                              invalid={invalid === field("name")}
                              change={(name) => replace({ ...service, name })}
                            />
                            <label className="studio-check">
                              <input
                                type="checkbox"
                                checked={service.isVisible}
                                onChange={(e) =>
                                  replace({
                                    ...service,
                                    isVisible: e.target.checked,
                                  })
                                }
                              />
                              Show service
                            </label>
                            <TextInput
                              id={field("speciality")}
                              label="Speciality"
                              max={600}
                              long
                              value={service.speciality}
                              invalid={invalid === field("speciality")}
                              change={(speciality) =>
                                replace({ ...service, speciality })
                              }
                            />
                            <TextInput
                              id={field("minimum")}
                              label="Minimum price (₹)"
                              price
                              value={service.minimum}
                              invalid={invalid === field("minimum")}
                              change={(minimum) =>
                                replace({ ...service, minimum })
                              }
                            />
                            <TextInput
                              id={field("maximum")}
                              label="Maximum price (₹)"
                              price
                              value={service.maximum}
                              invalid={invalid === field("maximum")}
                              change={(maximum) =>
                                replace({ ...service, maximum })
                              }
                            />
                          </div>
                          <MenuImage
                            type="service"
                            value={service}
                            altId={field("imageAlt")}
                            working={working}
                            upload={upload}
                            invalid={invalid === field("imageAlt")}
                            change={(fields) =>
                              replace({ ...service, ...fields })
                            }
                          />
                        </div>
                      )}
                    </div>
                  </>
                );
              }}
            />
          </div>
        </section>
      </fieldset>
      <div className="studio-website-publish">
        {error && (
          <p id="beauty-menu-error" role="alert" className="studio-error">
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
            Reload published menus
          </button>
        )}
        <div className="studio-actions">
          <button
            className="studio-primary"
            disabled={!dirty || !!working || conflict}
          >
            {working === "publish" ? "Publishing…" : "Publish menus"}
          </button>
          <span role="status">
            {notice || (dirty ? "Unpublished changes" : "Up to date")}
          </span>
        </div>
      </div>
    </form>
  );
}
