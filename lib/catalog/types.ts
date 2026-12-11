export type Tag = {
  slug: string;
  name: string;
  category: "occasion" | "technique" | "skin_tone";
};
export type Product = {
  brand: string;
  productName: string;
  shadeOrNotes?: string;
  category: string;
};
export type Look = {
  id: string;
  slug: string;
  title: string;
  caption: string;
  media: {
    coverImageId: string;
    beforeImageId?: string;
    afterImageId?: string;
    videoReelId?: string;
  };
  tags: Tag[];
  products: Product[];
  stylingMins: number;
  lightingType: string;
  isFeatured: boolean;
  displayOrder: number;
};
export type Package = {
  id: string;
  slug: string;
  name: string;
  category: "bridal" | "sider" | "party" | "editorial" | "trial";
  description: string;
  basePriceMinor: number;
  depositPercent: number;
  durationMins: number;
  inclusions: string[];
  displayOrder: number;
};
export type Rules = {
  extraGuestMinor: number;
  travelPerKmMinor: number;
  includedKm: number;
  earlyBefore: string;
  earlyFeeMinor: number;
};
export type Review = {
  id: string;
  portfolioItemId: string;
  clientName: string;
  eventLabel: string;
  rating: number;
  reviewText: string;
  isVerified: boolean;
};
export type StudioCredential = {
  id: string;
  title: string;
  kind: "certificate" | "diploma" | "artist_photo" | "achievement";
  organization: string;
  year: string;
  caption: string;
  imageId: string;
  alt: string;
  displayOrder: number;
  isDemo: boolean;
};
export type Catalog = {
  credentials: StudioCredential[];
  looks: Look[];
  packages: Package[];
  rules: Rules;
  faqs: { question: string; answer: string }[];
  brands: string[];
  hygiene: string[];
  prep: { when: string; title: string; steps: string[] }[];
  reviews: Review[];
  instagram: {
    igMediaId: string;
    mediaType: string;
    mediaUrl: string;
    permalink: string;
    caption: string;
  }[];
  demo: boolean;
};
