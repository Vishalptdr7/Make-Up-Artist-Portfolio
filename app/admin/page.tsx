import { redirect } from "next/navigation";
import { adminSession } from "@/lib/admin/http";
import { getWebsite } from "@/lib/catalog/read";
import { Workspace } from "@/components/admin/workspace";
import { privateStorageEnabled } from "@/lib/integrations/r2";
export const dynamic = "force-dynamic";
export default async function AdminPage() {
  const session = await adminSession();
  if (!session) redirect("/admin/login");
  const { brand } = await getWebsite();
  return (
    <Workspace
      logo={{ name: brand.name, descriptor: brand.descriptor, logoImageId: brand.logoImageId, logoHeight: brand.logoHeight }}
      admin={session.user.email}
      privateStorage={privateStorageEnabled()}
    />
  );
}
