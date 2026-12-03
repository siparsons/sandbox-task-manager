import { WorkspaceApp } from "@/components/workspace/workspace-app";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  accessCookieName,
  hasPreviewAccess,
  previewAccess,
} from "@/server/preview-access";
export const dynamic = "force-dynamic";
export default async function Home() {
  const config = previewAccess();
  if (!hasPreviewAccess((await cookies()).get(accessCookieName)?.value, config))
    redirect("/access");
  return <WorkspaceApp protectedPreview={config.mode === "protected"} />;
}
