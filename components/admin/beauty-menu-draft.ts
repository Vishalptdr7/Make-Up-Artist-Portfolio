import {
  beautyMenusSchema,
  type BeautyMenus,
} from "@/lib/catalog/beauty-menus";

export const categoryNames = {
  makeup: "Makeup",
  skin: "Skin",
  hair: "Hair",
} as const;
export type MenuKey = keyof BeautyMenus;
type Category = BeautyMenus[MenuKey];
type Service = Category["services"][number];
export type DraftService = Omit<Service, "minPriceMinor" | "maxPriceMinor"> & {
  minimum: string;
  maximum: string;
};
export type DraftCategory = Omit<Category, "inclusions" | "services"> & {
  inclusions: string;
  services: DraftService[];
};
type Draft = Record<MenuKey, DraftCategory>;

function mapMenus<T>(read: (key: MenuKey) => T): Record<MenuKey, T> {
  return { makeup: read("makeup"), skin: read("skin"), hair: read("hair") };
}
function rupees(minor: number) {
  const whole = Math.floor(minor / 100),
    fraction = minor % 100;
  return fraction
    ? whole + "." + String(fraction).padStart(2, "0")
    : String(whole);
}
export function editMenus(value: BeautyMenus): Draft {
  return mapMenus((key) => ({
    ...value[key],
    inclusions: value[key].inclusions.join("\n"),
    services: value[key].services.map(
      ({ minPriceMinor, maxPriceMinor, ...rest }) => ({
        ...rest,
        minimum: rupees(minPriceMinor),
        maximum: rupees(maxPriceMinor),
      }),
    ),
  }));
}
export function blankService(): DraftService {
  return {
    id: crypto.randomUUID(),
    name: "",
    speciality: "",
    minimum: "",
    maximum: "",
    imageId: "",
    imageAlt: "",
    isVisible: true,
  };
}

export class MenuInputError extends Error {
  constructor(
    public menu: MenuKey,
    public field: string,
    public serviceId: string | undefined,
    message: string,
  ) {
    super(message);
  }
}
export const inputId = (key: MenuKey, field: string, serviceId?: string) =>
  ["beauty", key, serviceId || "category", field].join("-");

export function parsePrice(value: string): number | undefined {
  const text = value.trim();
  if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(text)) return;
  const [whole, decimal = ""] = text.split(".");
  // Assemble integer paise directly so decimal rupees never round through a float.
  const minor = Number((whole || "0") + decimal.padEnd(2, "0"));
  return Number.isSafeInteger(minor) && minor <= 100_000_000
    ? minor
    : undefined;
}
export function publishableMenus(draft: Draft): BeautyMenus {
  const payload = mapMenus((key) => {
    const category = draft[key];
    const services = category.services.map(
      ({ minimum, maximum, ...service }, index) => {
        const minPriceMinor = parsePrice(minimum),
          maxPriceMinor = parsePrice(maximum);
        const location =
          categoryNames[key] +
          " · " +
          (service.name.trim() || "Service " + (index + 1));
        if (minPriceMinor === undefined || maxPriceMinor === undefined) {
          const field = minPriceMinor === undefined ? "minimum" : "maximum";
          throw new MenuInputError(
            key,
            field,
            service.id,
            location +
              " — Enter a " +
              field +
              " price between ₹0 and ₹10,00,000 with up to two decimal places.",
          );
        }
        if (maxPriceMinor < minPriceMinor)
          throw new MenuInputError(
            key,
            "maximum",
            service.id,
            location + " — Maximum price must be at least the minimum price.",
          );
        return { ...service, minPriceMinor, maxPriceMinor };
      },
    );
    return {
      ...category,
      inclusions: category.inclusions
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean),
      services,
    };
  });
  const result = beautyMenusSchema.safeParse(payload);
  if (result.success) return result.data;
  const issue = result.error.issues[0],
    key = issue.path[0] as MenuKey;
  const row =
    issue.path[1] === "services" && typeof issue.path[2] === "number"
      ? draft[key]?.services[issue.path[2]]
      : undefined;
  const field = row
    ? String(issue.path[3] ?? "name")
    : String(issue.path[1] ?? "title");
  const labels: Record<string, string> = {
    title: "Category title",
    intro: "Introduction",
    inclusions: "Inclusions",
    name: "Service name",
    speciality: "Speciality",
    imageId: "Image",
    imageAlt: "Image description",
    services: "Services",
  };
  const location = [
    categoryNames[key],
    row && (row.name.trim() || "Untitled service"),
    labels[field] || field,
  ]
    .filter(Boolean)
    .join(" · ");
  throw new MenuInputError(
    key,
    field,
    row?.id,
    location + " — " + issue.message,
  );
}
