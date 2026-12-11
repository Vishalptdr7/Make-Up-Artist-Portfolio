import { cache } from "react";
import { connectDB } from "../db/connect";
import { SiteContent } from "../db/models";
import { studioMode } from "../runtime/config";
import {
  beautyMenusSchema,
  getDefaultBeautyMenus,
} from "./beauty-menus";
import { visibleBeautyCategories } from "./beauty-booking";

export const getPublicBeautyMenus = cache(
  async () => {
    let record;
    if (studioMode() !== "preview") {
      await connectDB();
      record = await SiteContent.findOne({ sectionKey: "beauty_menus" })
        .select("payload")
        .lean();
    }
    const menus = record
      ? beautyMenusSchema.parse(record.payload)
      : getDefaultBeautyMenus();
    return visibleBeautyCategories(menus);
  },
);
