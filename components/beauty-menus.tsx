import Image from "next/image";
import { ArrowDown, Check } from "lucide-react";
import type { SectionCopy } from "@/lib/catalog/website";
import { EditorialTitle } from "./site-presentation";
import type {
  BeautyMenuCategory,
  BeautyMenuKey,
} from "@/lib/catalog/beauty-menus";
import { mediaUrl } from "@/lib/catalog/media";
import "./beauty-menus.css";

type PublicMenu = BeautyMenuCategory & { key: BeautyMenuKey };

const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

function PriceRange({ min, max }: { min: number; max: number }) {
  const low = inr.format(min / 100);
  if (min === max) return <span className="beauty-price">{low}</span>;
  return (
    <span className="beauty-price">
      <span>{low}</span>
      <span aria-hidden="true"> – </span>
      <span className="sr-only"> to </span>
      <span>{inr.format(max / 100)}</span>
    </span>
  );
}

export function BeautyMenus({
  menus,
  copy,
}: {
  menus: PublicMenu[];
  copy: SectionCopy;
}) {
  if (!copy.visible || !menus.length) return null;
  const hasTitle = !!(copy.title || copy.accent);
  return (
    <section
      id="beauty-services"
      aria-labelledby={hasTitle ? "beauty-menus-title" : undefined}
      aria-label={hasTitle ? undefined : "Beauty services"}
      className="beauty-menus"
    >
      <div className="frame">
        <div className="beauty-menus-header section-heading">
          {(hasTitle || copy.eyebrow || copy.intro) && (
            <div className="beauty-menus-copy">
              {copy.eyebrow && (
                <span className="eyebrow dark-kicker">
                  <i aria-hidden="true" />
                  {copy.eyebrow}
                </span>
              )}
              {hasTitle && (
                <h2 id="beauty-menus-title">
                  <EditorialTitle copy={copy} />
                </h2>
              )}
              {copy.intro && <p>{copy.intro}</p>}
            </div>
          )}
          <nav aria-label="Beauty service categories" className="beauty-index">
            {menus.map((menu) => (
              <a key={menu.key} href={`#${menu.key}`}>
                {menu.title} <ArrowDown size={15} aria-hidden="true" />
              </a>
            ))}
          </nav>
        </div>
        {menus.map((menu) => (
          <section
            className="beauty-panel"
            key={menu.key}
            id={menu.key}
            aria-labelledby={`beauty-${menu.key}-title`}
          >
            <div className="beauty-intro">
              <h3 id={`beauty-${menu.key}-title`}>{menu.title}</h3>
              {menu.intro && <p>{menu.intro}</p>}
              {menu.imageId && (
                <div className="beauty-cover">
                  <Image
                    src={mediaUrl(menu.imageId, 820)}
                    alt={menu.imageAlt || menu.title}
                    fill
                    sizes="(max-width: 400px) 90vw, (max-width: 800px) 380px, 25vw"
                    loading="lazy"
                  />
                </div>
              )}
            </div>
            <div className="beauty-details">
              {menu.services.length > 0 && (
                <ul
                  className="beauty-services-list"
                  aria-label={`${menu.title} services and prices`}
                >
                  {menu.services.map((service) => (
                    <li
                      key={service.id}
                      className="beauty-service"
                      data-photo={!!service.imageId}
                    >
                      {service.imageId && (
                        <div className="beauty-service-photo">
                          <Image
                            src={mediaUrl(service.imageId, 240)}
                            alt={service.imageAlt || service.name}
                            fill
                            sizes="(max-width: 600px) 56px, 80px"
                            loading="lazy"
                          />
                        </div>
                      )}
                      <div className="beauty-service-copy">
                        <h4>{service.name}</h4>
                        {service.speciality && <p>{service.speciality}</p>}
                      </div>
                      <PriceRange
                        min={service.minPriceMinor}
                        max={service.maxPriceMinor}
                      />
                    </li>
                  ))}
                </ul>
              )}
              {menu.inclusions.length > 0 && (
                <div className="beauty-inclusions">
                  <h4>What’s included</h4>
                  <ul>
                    {menu.inclusions.map((inclusion, index) => (
                      <li key={index}>
                        <Check size={15} aria-hidden="true" />
                        {inclusion}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </section>
        ))}
      </div>
    </section>
  );
}
