import { redirect } from "next/navigation";
import { ROUTES } from "@/lib/routes";

const ALIAS: Record<string, string> = {
  markets: ROUTES.markets,
  locations: ROUTES.warehouses,
  users: ROUTES.access,
  notifications: ROUTES.settingsInfrastructure,
};

export function generateStaticParams() {
  return Object.keys(ALIAS).map((section) => ({ section }));
}

export default async function SettingsAliasPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  redirect(ALIAS[section] || ROUTES.settingsGeneral);
}
