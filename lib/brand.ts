export const brand = {
  name: process.env.NEXT_PUBLIC_ARTIST_NAME || "Anaya Rao",
  city: process.env.NEXT_PUBLIC_CITY || "Mumbai",
  country: process.env.NEXT_PUBLIC_COUNTRY || "India",
  whatsapp: (process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || "").replace(/\D/g, ""),
  instagram: process.env.NEXT_PUBLIC_INSTAGRAM_USERNAME || "",
  timezone: process.env.STUDIO_TIMEZONE || "Asia/Kolkata",
};
