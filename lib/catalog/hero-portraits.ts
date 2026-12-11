export const heroPortraits = [
  ["Crimson & Kundan", "Bronze eyes and rose lips with crimson bridal styling"],
  ["Ivory & Gold", "Copper bridal makeup with ivory silk and gold earrings"],
  ["Blush Romance", "Soft pink shimmer and pearl bridal jewellery"],
  ["Emerald Evening", "Smoky kohl and peach lips with emerald embroidery"],
  ["The Wine Edit", "Winged liner and berry lips with a wine sari"],
  ["Champagne Light", "Soft taupe bridal makeup beneath a champagne veil"],
  ["Marigold Glow", "Golden eyeshadow and terracotta lips with saffron silk"],
  ["Lavender Muse", "Mauve engagement makeup and silver earrings"],
  ["Classic Vermilion", "Traditional red bridal styling with defined liner"],
  ["Midnight Sapphire", "Luminous neutral makeup with midnight blue silk"],
].map(([name, description], index) => ({
  id: index + 1,
  image: "/images/hero-" + (index + 1) + ".webp",
  name,
  alt: description + " (AI-generated editorial portrait)",
}));
