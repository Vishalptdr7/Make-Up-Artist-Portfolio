import { requireOwnerPage } from "@/lib/admin/owner-page";
import { getWebsite } from "@/lib/catalog/read";
import { Workspace } from "@/components/admin/workspace";
import { privateStorageEnabled } from "@/lib/integrations/r2";
export const dynamic = "force-dynamic";
export default async function AdminPage() {
  const session = await requireOwnerPage();
  const { brand } = await getWebsite();
  return (
    <Workspace
      logo={{ name: brand.name, descriptor: brand.descriptor, logoImageId: brand.logoImageId, logoHeight: brand.logoHeight }}
      admin={session.user.email}
      privateStorage={privateStorageEnabled()}
    />
  );
}
