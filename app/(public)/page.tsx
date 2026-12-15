import { onNetlify, studioOrigins } from "@/lib/runtime/hosting";
import { brandName } from "@/components/brand/art";
import { StudioUnavailable } from "@/components/connection-notice";
import { readPageData } from "@/lib/db/page-read";
import { Fragment } from "react";
import { Masthead, Footer } from "@/components/masthead";
import { CoverStory } from "@/components/cover-story";
import { Lookbook, Comparison } from "@/components/lookbook";
import { Credentials } from "@/components/credentials";
import { galleryPage } from "@/lib/catalog/gallery";
import { Transformations } from "@/components/transformations";
import { BeautyMenus } from "@/components/beauty-menus";
import BookingStudio from "@/components/booking-studio";
import ClientGuide from "@/components/client-guide";
import { getCatalog, getWebsite } from "@/lib/catalog/read";
import { getPublicBeautyMenus } from "@/lib/catalog/read-beauty-menus";
import { buildBeautyBookingOptions } from "@/lib/catalog/beauty-booking";
import { getActiveBookingOffer } from "@/lib/catalog/offers";
import type { Metadata } from "next";
import {
  PublicTheme,
  showLink,
  studioText,
} from "@/components/site-presentation";
import { brand } from "@/lib/brand";
import { getPaymentMode } from "@/lib/booking/payment-config";
import { canonicalOrigin, studioMode } from "@/lib/runtime/config";
import { inquiryDeliveryMode } from "@/lib/booking/inquiry-messaging";
import { privateStorageEnabled } from "@/lib/integrations/r2";
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const website = await readPageData(getWebsite());
  if (!website) return { robots: { index: false } };
  const { brand: identity, seo } = website;
  const title = seo.title === "{name} | Bridal & Editorial Makeup Atelier"
    ? brandName + " | Bridal & Editorial Makeup Atelier by " + identity.name
    : studioText(seo.title, identity) || brandName;
  const description = studioText(seo.description, identity) || identity.bio;
  const origin = canonicalOrigin(studioOrigins().app, true);
  return {
    ...(onNetlify() && studioMode() === "preview" && { robots: { index: false, follow: false } }),
    title: { absolute: title },
    description,
    ...(origin && { alternates: { canonical: origin + "/" } }),
    openGraph: { title, description, siteName: brandName, type: "website", url: origin },
  };
}

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const data = await readPageData(Promise.all([
    getCatalog(), getWebsite(), getActiveBookingOffer(), getPublicBeautyMenus(), searchParams, galleryPage(1),
  ]));
  if (!data) return <StudioUnavailable />;
  const [catalog, website, activeOffer, beautyMenus, query, gallery] = data;
  const sections = website.sections;
  const beautyOptions = buildBeautyBookingOptions(beautyMenus);
  const pairs = catalog.looks.filter(
    (look) => look.media.beforeImageId && look.media.afterImageId,
  );
  const comparison =
    pairs.find((look) => look.slug === website.comparisonLookSlug) || pairs[0];
  const available: Record<string, boolean> = {
    "#portfolio": sections.portfolio.visible && catalog.looks.length > 0,
    "#comparison": sections.comparison.visible && !!comparison,
    "#transformations": sections.transformations.visible && gallery.total > 0,
    "#beauty-services": sections.beautyMenus.visible && beautyMenus.length > 0,
    "#makeup": sections.beautyMenus.visible && beautyMenus.some(menu => menu.key === "makeup"),
    "#skin": sections.beautyMenus.visible && beautyMenus.some(menu => menu.key === "skin"),
    "#hair": sections.beautyMenus.visible && beautyMenus.some(menu => menu.key === "hair"),
    "#credentials":
      sections.credentials.visible && catalog.credentials.length > 0,
    "#services": sections.services.visible && catalog.packages.length > 0,
    "#booking": sections.booking.visible,
    "#seasonal-offer": sections.booking.visible && !!activeOffer && (catalog.packages.length > 0 || beautyOptions.length > 0),
    "#payments":
      sections.booking.visible &&
      sections.payments.visible &&
      catalog.packages.length > 0,
    "#kit":
      sections.kit.visible &&
      catalog.brands.length + catalog.hygiene.length > 0,
    "#faq": sections.faq.visible && catalog.faqs.length > 0,
    "#skin-prep": sections.prep.visible && catalog.prep.length > 0,
    "#reviews": sections.reviews.visible,
    "#instagram":
      sections.instagram.visible &&
      (!!website.brand.instagram || catalog.instagram.length > 0),
  };
  available["#client-guide"] = [
    "#kit",
    "#faq",
    "#skin-prep",
    "#reviews",
    "#instagram",
  ].some((anchor) => available[anchor]);
  const hiddenAnchors = Object.keys(available).filter(
    (anchor) => !available[anchor],
  );
  const showGallery = available["#portfolio"];
  const slug = Array.isArray(query.look) ? query.look[0] : query.look;
  const linkedLook = slug ? catalog.looks.find((look) => look.slug === slug) : undefined;
  const galleryLooks = showGallery ? catalog.looks : linkedLook ? [linkedLook] : [];
  const blocks = {
    portfolio: galleryLooks.length > 0 && (
      <Lookbook looks={galleryLooks} showGallery={showGallery} initialSlug={linkedLook?.slug}
        copy={sections.portfolio}
        bookingLink={showLink(website.navigation.booking.href, hiddenAnchors)
          ? website.navigation.booking : { label: "", href: "#booking" }} />
    ),
    comparison: available["#comparison"] && <Comparison look={comparison} copy={sections.comparison} />,
    beautyMenus: available["#beauty-services"] && <BeautyMenus menus={beautyMenus} copy={sections.beautyMenus} />,
    credentials: available["#credentials"] && <Credentials items={catalog.credentials} copy={sections.credentials} />,
    booking: <BookingStudio
      beautyOptions={beautyOptions}
      initialOffer={activeOffer}
      catalog={catalog}
      timezone={brand.timezone}
      paymentMode={getPaymentMode()}
      inquiryMessaging={inquiryDeliveryMode()}
      allowMoodboards={privateStorageEnabled()}
      allowLocalPaymentPreview={studioMode() === "development"}
      website={website}
    />,
    transformations: available["#transformations"] && <Transformations initial={gallery} copy={sections.transformations} />,
    guide: available["#client-guide"] && <ClientGuide catalog={catalog} website={website} />,
  };
  return (
    <>
      {canonicalOrigin(studioOrigins().app, true) && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "BeautySalon",
          name: brandName,
          url: canonicalOrigin(studioOrigins().app, true),
          description: website.brand.bio || studioText(website.seo.description, website.brand),
          ...(website.brand.city && { areaServed: website.brand.city }),
          ...(website.brand.instagram && { sameAs: ["https://www.instagram.com/" + website.brand.instagram + "/"] }),
        }).replace(/</g, "\\u003c") }} />
      )}
      <PublicTheme palette={website.palette} fonts={website.fonts} />
      <a
        href={showGallery ? "#portfolio" : "#main-content"}
        className="skip-link"
      >
        {showGallery ? "Skip to portfolio" : "Skip to main content"}
      </a>
      <Masthead website={website} hiddenAnchors={hiddenAnchors} />
      <main id="main-content" tabIndex={-1}>
        <CoverStory
          looks={catalog.looks}
          website={website}
          demo={catalog.demo}
          hiddenAnchors={hiddenAnchors}
        />
        {website.sectionOrder.map(key => <Fragment key={key}>{blocks[key]}</Fragment>)}
      </main>
      <Footer
        website={website}
        hiddenAnchors={hiddenAnchors}
      />
    </>
  );
}
