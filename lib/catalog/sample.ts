import type { Catalog, Look, Package, Tag } from "./types";

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-");
function look(
  index: number,
  title: string,
  caption: string,
  occasion: string,
  technique: string,
  tone: string,
  mins: number,
  lighting: string,
  products: Look["products"],
): Look {
  return {
    id: "65aa0000000000000000010" + index,
    slug: slugify(title),
    title,
    caption,
    media: { coverImageId: "/images/look-" + index + ".webp" },
    isFeatured: index <= 3,
    displayOrder: index,
    tags: (
      [
        ["occasion", occasion],
        ["technique", technique],
        ["skin_tone", tone],
      ] as [Tag["category"], string][]
    ).map(([category, name]) => ({ category, name, slug: slugify(name) })),
    products,
    stylingMins: mins,
    lightingType: lighting,
  };
}
const face = (
  brand: string,
  productName: string,
  shadeOrNotes: string,
  category: string,
) => ({ brand, productName, shadeOrNotes, category });
const looks = [
  look(
    1,
    "The Vermilion Bride",
    "Burnished copper on the eyes and a soft matte lip, paired with antique gold and vermilion silk.",
    "Bridal",
    "HD",
    "Wheatish",
    150,
    "Warm studio light",
    [
      face(
        "NARS",
        "Light Reflecting Foundation",
        "Thin, luminous layers",
        "Complexion",
      ),
      face(
        "M·A·C",
        "Connect In Colour Eye Shadow Palette",
        "Copper through the crease",
        "Eyes",
      ),
      face("Charlotte Tilbury", "Matte Revolution", "Walk of No Shame", "Lips"),
    ],
  ),
  look(
    2,
    "Rose After Hours",
    "A wash of rose across lids and cheeks with a glossy nude lip and softly undone waves.",
    "Party",
    "Soft Glam",
    "Medium",
    75,
    "Diffused daylight",
    [
      face(
        "Armani Beauty",
        "Luminous Silk Foundation",
        "Sheer satin finish",
        "Complexion",
      ),
      face("Rare Beauty", "Soft Pinch Liquid Blush", "Hope", "Cheeks"),
      face("Fenty Beauty", "Gloss Bomb", "Fenty Glow", "Lips"),
    ],
  ),
  look(
    3,
    "Bronze Muse",
    "A sculptural eye in bronze, brushed brows and polished skin against a warm ochre backdrop.",
    "Editorial",
    "HD",
    "Deep",
    90,
    "Directional studio light",
    [
      face(
        "Danessa Myricks Beauty",
        "Yummy Skin Serum Foundation",
        "Luminous base",
        "Complexion",
      ),
      face(
        "Pat McGrath Labs",
        "Skin Fetish: Divine Bronzer",
        "Soft contour",
        "Cheeks",
      ),
      face("M·A·C", "Eye Kohl", "Teddy", "Eyes"),
    ],
  ),
  look(
    4,
    "The Garden Ceremony",
    "Peach, sage and a veil of gold for an open-air engagement ceremony.",
    "Engagement",
    "Airbrush",
    "Fair",
    110,
    "Late afternoon daylight",
    [
      face(
        "Temptu",
        "Airbrush Foundation",
        "Light, even coverage",
        "Complexion",
      ),
      face("NARS", "Powder Blush", "Peach flush", "Cheeks"),
    ],
  ),
  look(
    5,
    "Velvet Hour",
    "A rich berry lip in focus, with velvet skin and a soft brown eye.",
    "Party",
    "HD",
    "Deep",
    70,
    "Softbox with bounce",
    [
      face("M·A·C", "Powder Kiss Lipstick", "Berry stain", "Lips"),
      face("Danessa Myricks Beauty", "Vision Flush", "Plum wash", "Cheeks"),
    ],
  ),
  look(
    6,
    "Ivory & Jasmine",
    "A satin complexion and softly smoked lash line for an ivory bridal ensemble.",
    "Bridal",
    "Soft Glam",
    "Medium",
    135,
    "Window light",
    [
      face(
        "Armani Beauty",
        "Luminous Silk Foundation",
        "Satin finish",
        "Complexion",
      ),
      face(
        "Bobbi Brown",
        "Long-Wear Cream Shadow Stick",
        "Golden Bronze",
        "Eyes",
      ),
    ],
  ),
  look(
    7,
    "Skin in Focus",
    "A close-up study of how warm blush, softly defined lashes and a sheer lip change the finish of a look.",
    "Editorial",
    "Soft Glam",
    "Wheatish",
    65,
    "Soft natural light",
    [
      face(
        "NARS",
        "Light Reflecting Foundation",
        "Sheer coverage",
        "Complexion",
      ),
      face("Charlotte Tilbury", "Lip Cheat", "Pillow Talk Medium", "Lips"),
    ],
  ),
];
looks[1].media.videoReelId = "/films/rose-study.mp4";
looks[6].media = {
  coverImageId: "/images/after.webp",
  beforeImageId: "/images/before.webp",
  afterImageId: "/images/after.webp",
};

function service(
  index: number,
  name: string,
  category: Package["category"],
  description: string,
  rupees: number,
  mins: number,
  depositPercent: number,
  inclusions: string[],
): Package {
  return {
    id: "65aa0000000000000000020" + index,
    slug: slugify(name),
    name,
    category,
    description,
    basePriceMinor: rupees * 100,
    durationMins: mins,
    depositPercent,
    inclusions,
    displayOrder: index,
  };
}
export const sampleCatalog: Catalog = {
  credentials: [
    {
      id: "65aa00000000000000000501", kind: "certificate", title: "Editorial Makeup Techniques",
      organization: "Studio Practice Archive", year: "", caption: "Sample workshop certificate.",
      imageId: "/images/demo-certificate.webp", alt: "Sample certificate for Editorial Makeup Techniques.",
      displayOrder: 10, isDemo: true,
    },
    {
      id: "65aa00000000000000000502", kind: "artist_photo", title: "At the makeup table",
      organization: "", year: "", caption: "An AI-generated illustration of two artists sharing a palette in the studio.",
      imageId: "/images/demo-artist-studio.webp", alt: "Two fictional makeup artists discussing shades at a sunlit studio table.",
      displayOrder: 20, isDemo: true,
    },
    {
      id: "65aa00000000000000000503", kind: "diploma", title: "Diploma in Makeup Artistry",
      organization: "Studio Practice Archive", year: "", caption: "Sample makeup course diploma.",
      imageId: "/images/demo-diploma.webp", alt: "Sample diploma in Makeup Artistry from the fictional Studio Practice Archive.",
      displayOrder: 30, isDemo: true,
    },
  ],
  looks,
  packages: [
    service(
      1,
      "Signature Bridal",
      "bridal",
      "A complete wedding-day look, from skin preparation to the final drape.",
      28000,
      180,
      30,
      [
        "Bridal makeup & lashes",
        "Hairstyling and veil setting",
        "Lens application with your lenses",
        "Outfit draping",
      ],
    ),
    service(
      2,
      "Wedding Guest",
      "sider",
      "Modern, camera-ready beauty for your closest people.",
      8500,
      90,
      30,
      [
        "Guest makeup & lashes",
        "Hairstyling",
        "Sari or dupatta draping",
        "Lens application on request",
      ],
    ),
    service(
      3,
      "Occasion Glam",
      "party",
      "A tailored look for engagements, celebrations and evenings out.",
      6500,
      75,
      25,
      [
        "Occasion makeup & lashes",
        "Simple hair styling",
        "Lip touch-up guidance",
        "Draping and lenses excluded",
      ],
    ),
    service(
      4,
      "Bridal Trial",
      "trial",
      "An unhurried studio session to find your wedding-day finish.",
      4500,
      90,
      25,
      [
        "One complete makeup look",
        "Lash and shade consultation",
        "Photographs in two lighting setups",
        "Hair, lenses and draping excluded",
      ],
    ),
  ],
  rules: {
    extraGuestMinor: 450000,
    travelPerKmMinor: 2000,
    includedKm: 15,
    earlyBefore: "06:00",
    earlyFeeMinor: 200000,
  },
  faqs: [
    {
      question: "Do you travel for destination weddings?",
      answer:
        "Yes. Enter your venue address and travel distance in the quote calculator. The first 15 km are included in the sample package. For overnight or outstation work, the studio confirms travel and accommodation with you before booking.",
    },
    {
      question: "How is an early morning call priced?",
      answer:
        "We subtract the package duration from your ready-by time to estimate the artist’s start time. Starts before the early-call cutoff or on the previous night carry a supplement. Your quote lists that charge separately.",
    },
    {
      question: "What happens at a bridal trial?",
      answer:
        "Bring your outfit swatches and a few reference photographs. The artist creates one complete look and records shades and adjustments for the event day. Trials can be booked as their own package.",
    },
    {
      question: "How does a deposit secure my date?",
      answer:
        "Checkout reserves your selected session for 15 minutes. Your booking is confirmed when the studio receives verified deposit payment. Your confirmation email contains your private client portal.",
    },
    {
      question: "Can I cancel or change my date?",
      answer:
        "Contact the studio with your booking code. A date change depends on availability. Your signed agreement sets out the cancellation and deposit terms for your event.",
    },
  ],
  brands: [
    "NARS",
    "Charlotte Tilbury",
    "M·A·C",
    "Armani Beauty",
    "Danessa Myricks Beauty",
  ],
  hygiene: [
    "Brushes are cleaned between clients and laid out as a fresh set.",
    "Creams are decanted onto a sanitized palette with a clean spatula.",
    "Single-use mascara and lip applicators are used for every client.",
  ],
  prep: [
    {
      when: "30 days out",
      title: "Set your routine",
      steps: [
        "Keep to skincare you already know.",
        "Share allergies, sensitivities and reference images with your artist.",
      ],
    },
    {
      when: "7 days out",
      title: "Confirm the details",
      steps: [
        "Send your final outfit and accessory photos.",
        "Confirm the venue, ready-by time and getting-ready room.",
      ],
    },
    {
      when: "The night before",
      title: "Prepare your space",
      steps: [
        "Lay out your jewellery, veil and blouse.",
        "Cleanse gently and use your usual moisturizer.",
        "Keep your lenses and a button-front shirt ready.",
      ],
    },
  ],
  reviews: [
    {
      id: "65aa00000000000000000301",
      portfolioItemId: looks[0].id,
      clientName: "Meera",
      eventLabel: "Sample bridal review",
      rating: 5,
      reviewText:
        "The copper on my eyes picked up the gold in my sari beautifully. I felt like myself in every photograph.",
      isVerified: false,
    },
    {
      id: "65aa00000000000000000302",
      portfolioItemId: looks[3].id,
      clientName: "Isha",
      eventLabel: "Sample engagement review",
      rating: 5,
      reviewText:
        "We chose the finish together in natural light. That soft peach was exactly what I had in mind.",
      isVerified: false,
    },
  ],
  instagram: [],
  demo: true,
};
