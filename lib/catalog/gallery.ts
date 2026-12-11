import { z } from "zod";
import type { ClientSession } from "mongoose";
import { ClientLook, SiteContent } from "../db/models";
import { connectDB } from "../db/connect";
import { studioMode } from "../runtime/config";
import { transaction } from "../booking/locks";
import { transformation } from "./website";

const marker = { sectionKey: "client_gallery_initialized" };
const example = {
  title: "Example bridal look", caption: "Illustrative before and after",
  before: "/images/before.webp", after: ["/images/after.webp"], visible: true,
};

async function previousClients(session?: ClientSession) {
  const record = await SiteContent.findOne({sectionKey:"website"})
    .select("payload.transformations").session(session ?? null).lean();
  return z.array(transformation).parse(record?.payload?.transformations ?? [example]);
}

// Import existing cards once, including hidden ones. An empty gallery stays empty.
export async function migrateGallery() {
  await connectDB();
  if (await SiteContent.exists(marker)) return;
  await ClientLook.init();
  try {
    await transaction(async session => {
      if (await SiteContent.exists(marker).session(session)) return;
      await SiteContent.create([{...marker, payload:true}], {session});
      const clients = await previousClients(session);
      if (clients.length) await ClientLook.insertMany(
        clients.map((item, displayOrder) => ({...item, displayOrder})), {session},
      );
    });
  } catch (error) {
    if (!(await SiteContent.exists(marker))) throw error;
  }
}

export async function galleryPage(page: number) {
  const size = 9;
  const offset = (page - 1) * size;
  const preview = studioMode() === "preview";
  if (!preview) await connectDB();
  if (preview || !(await SiteContent.exists(marker))) {
    const clients = (preview ? [example] : await previousClients()).filter(item => item.visible);
    if (preview || !(await SiteContent.exists(marker))) {
      const items = clients.slice(offset, offset + size).map((item, i) => ({
        id: String(offset+i), title:item.title, caption:item.caption, before:item.before, after:item.after,
      }));
      return {items, total:clients.length, page, size};
    }
  }
  const filter = {visible:true};
  const [records,total] = await Promise.all([
    ClientLook.find(filter).select("title caption before after").sort({displayOrder:1,_id:-1}).skip(offset).limit(size).lean(),
    ClientLook.countDocuments(filter),
  ]);
  const items = records.map(item => ({
    id:String(item._id), title:item.title, caption:item.caption || "", before:item.before, after:item.after,
  }));
  return {items,total,page,size};
}
export type GalleryPage = Awaited<ReturnType<typeof galleryPage>>;
