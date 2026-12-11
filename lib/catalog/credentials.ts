import { connectDB } from "../db/connect";
import { Credential } from "../db/models";
import type { StudioCredential } from "./types";

export async function getPublishedCredentials(): Promise<StudioCredential[]> {
  await connectDB();
  const documents = await Credential.find({ isPublished: true })
    .sort({ displayOrder: 1, _id: 1 })
    .select("title kind organization year caption imageId alt displayOrder isDemo")
    .lean();
  return documents.map(({ _id, ...fields }) => ({ id: String(_id), ...fields }));
}
