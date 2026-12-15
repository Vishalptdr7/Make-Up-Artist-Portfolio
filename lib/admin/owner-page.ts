import { redirect } from "next/navigation";
import { adminSession } from "./http";

// Guard the protected page before any owner data is read. Login and setup
// remain public. API routes independently require the same verified owner.
export async function requireOwnerPage() {
  const session = await adminSession();
  if (!session) redirect("/admin/login");
  return session;
}
