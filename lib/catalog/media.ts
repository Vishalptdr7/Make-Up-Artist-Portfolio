export function mediaUrl(id: string, width = 900, video = false) {
  if (id.startsWith("/images/") || id.startsWith("/films/") || /^\/studio-assets\/[a-f\d]{32}\.(webp|mp4|webm)$/.test(id)) return id;
  const resource = video ? "video" : "image";
  return `https://res.cloudinary.com/${process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || ""}/${resource}/upload/f_auto,q_auto,w_${width}/${id.split("/").map(encodeURIComponent).join("/")}`;
}
