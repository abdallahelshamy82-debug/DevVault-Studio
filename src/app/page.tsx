import { isCloudEnvironment } from "@/lib/server/ssrf-guard";
import { DevVaultWorkspace } from "@/components/DevVaultWorkspace";

export const dynamic = "force-dynamic";

export default function HomePage() {
  return <DevVaultWorkspace initialCloudMode={isCloudEnvironment()} />;
}
