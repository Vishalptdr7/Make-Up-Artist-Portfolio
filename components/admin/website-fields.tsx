"use client";
import { useEffect, useId, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { mediaUrl } from "@/lib/catalog/media";
import { requestJSON } from "./forms";

type Spec<T> = [
  key: Extract<keyof T, string>,
  label: string,
  options?: {
    long?: boolean;
    max?: number;
    hint?: string;
    type?: string;
    suggestions?: string;
  },
];
export function TextFields<T extends object>({
  value,
  fields,
  change,
}: {
  value: T;
  fields: Spec<T>[];
  change: (value: T) => void;
}) {
  return (
    <div className="studio-fields">
      {fields.map(([key, label, options = {}]) => {
        const props = {
          value: String(value[key] ?? ""),
          maxLength: options.max,
          onChange: (
            e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
          ) => change({ ...value, [key]: e.target.value }),
        };
        return (
          <label key={key} className={options.long ? "studio-wide" : undefined}>
            {label}
            {options.long ? (
              <textarea {...props} rows={3} />
            ) : (
              <input
                {...props}
                list={options.suggestions}
                type={options.type || "text"}
              />
            )}
            {options.hint && <small>{options.hint}</small>}
          </label>
        );
      })}
    </div>
  );
}

export function Group({
  title,
  children,
  open = false,
  group,
}: {
  title: string;
  children: ReactNode;
  open?: boolean;
  group: string;
}) {
  return (
    <details
      className="studio-website-group"
      data-group={group}
      open={open || undefined}
    >
      <summary>{title}</summary>
      <div className="studio-website-group-body">{children}</div>
    </details>
  );
}

export function OrderedEntries<T>({
  title,
  noun,
  items,
  add,
  limit,
  change,
  render,
  itemKey,
}: {
  title: string;
  noun: string;
  items: T[];
  add: () => T;
  limit: number;
  change: (next: T[]) => void;
  render: (item: T, replace: (next: T) => void, index: number) => ReactNode;
  itemKey?: (item: T) => string;
}) {
  const move = (from: number, to: number) => {
    const next = [...items];
    [next[from], next[to]] = [next[to], next[from]];
    change(next);
  };
  return (
    <fieldset className="studio-ordered">
      <legend>{title}</legend>
      {items.map((item, i) => (
        <div className="studio-ordered-item" key={itemKey ? itemKey(item) : i}>
          <div className="studio-ordered-toolbar">
            <strong>
              {noun} {i + 1}
            </strong>
            <div>
              <button
                type="button"
                title="Move up"
                aria-label={`Move ${noun} ${i + 1} up`}
                disabled={i === 0}
                onClick={() => move(i, i - 1)}
              >
                <ArrowUp size={16} />
              </button>
              <button
                type="button"
                title="Move down"
                aria-label={`Move ${noun} ${i + 1} down`}
                disabled={i === items.length - 1}
                onClick={() => move(i, i + 1)}
              >
                <ArrowDown size={16} />
              </button>
              <button
                type="button"
                title="Remove"
                aria-label={`Remove ${noun} ${i + 1}`}
                onClick={() => change(items.filter((_, n) => n !== i))}
              >
                <Trash2 size={16} />
              </button>
            </div>
          </div>
          {render(
            item,
            (next) => change(items.map((entry, n) => (n === i ? next : entry))),
            i,
          )}
        </div>
      ))}
      {items.length < limit && (
        <button
          type="button"
          className="studio-outline"
          onClick={() => change([...items, add()])}
        >
          <Plus size={15} />
          Add {noun.toLowerCase()}
        </button>
      )}
    </fieldset>
  );
}

type WebsiteLink = { label: string; href: string };
export function LinkFields({
  value,
  change,
  prefix = "",
}: {
  value: WebsiteLink;
  change: (link: WebsiteLink) => void;
  prefix?: string;
}) {
  return (
    <TextFields
      value={value}
      change={change}
      fields={[
        ["label", prefix + "Label", { max: 64 }],
        [
          "href",
          prefix + "Destination",
          { max: 440, suggestions: "studio-website-destinations" },
        ],
      ]}
    />
  );
}
export function Links({
  title,
  value,
  change,
}: {
  title: string;
  value: WebsiteLink[];
  change: (links: WebsiteLink[]) => void;
}) {
  return (
    <OrderedEntries
      title={title}
      noun="Link"
      items={value}
      change={change}
      limit={12}
      add={() => ({ label: "", href: "#booking" })}
      render={(link, replace) => <LinkFields value={link} change={replace} />}
    />
  );
}

type Option = { slug: string; title: string; cover?: string };
export function LookPicker({
  value,
  onChange,
  kind,
  label,
}: {
  value: string;
  onChange: (slug: string) => void;
  kind: "hero" | "comparison";
  label: string;
}) {
  const [query, setQuery] = useState(""),
    [options, setOptions] = useState<Option[]>([]),
    [current, setCurrent] = useState<Option>();
  const [error, setError] = useState(""),
    [retry, refresh] = useState(0);
  const id = useId();
  useEffect(() => {
    const controller = new AbortController();
    const fetchOptions = async () => {
      try {
        const endpoint = "/api/admin/choices?kind=" + kind;
        const args = { signal: controller.signal, cache: "no-store" as const };
        const [choices, selected] = await Promise.all([
          requestJSON(endpoint + "&q=" + encodeURIComponent(query), args),
          value
            ? requestJSON(endpoint + "&slug=" + encodeURIComponent(value), args)
            : Promise.resolve({ items: [] }),
        ]);
        if (!controller.signal.aborted) {
          setOptions(choices.items);
          setCurrent(selected.items[0]);
          setError("");
        }
      } catch (e) {
        if (!controller.signal.aborted)
          setError(
            e instanceof Error ? e.message : "Could not load the portfolio.",
          );
      }
    };
    const timer = setTimeout(() => void fetchOptions(), 180);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, kind, value, retry]);
  return (
    <div className="studio-look-picker">
      <label htmlFor={id + "-search"}>
        Find a published look
        <input
          id={id + "-search"}
          type="search"
          placeholder="Search by look title"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <label htmlFor={id}>
        {label}
        <select
          id={id}
          aria-label={label}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">
            {kind === "comparison"
              ? "Automatic · first published pair"
              : "Choose a look"}
          </option>
          {value && !options.some((o) => o.slug === value) && (
            <option value={value}>
              {current?.slug === value ? current.title : value}
            </option>
          )}
          {options.map((o) => (
            <option key={o.slug} value={o.slug}>
              {o.title}
            </option>
          ))}
        </select>
      </label>
      {current?.slug === value && current.cover && (
        <img
          className="studio-look-thumbnail"
          width={96}
          height={96}
          src={mediaUrl(current.cover, 192)}
          alt={current.title}
        />
      )}
      {error && (
        <div role="alert" className="studio-error">
          {error}{" "}
          <button
            type="button"
            className="studio-text"
            onClick={() => refresh((n) => n + 1)}
          >
            Retry
          </button>
        </div>
      )}
    </div>
  );
}
