"use client";

import Link from "next/link";
import { useAuth } from "@/components/auth-provider";
import { RequireRole } from "@/components/require-role";
import { useConfirm } from "@/components/confirm-dialog";
import { IconProfile } from "@/components/icons";
import { useTheme, type ThemeMode } from "@/components/theme-provider";
import {
  Button,
  PageHeader,
  Panel,
  PanelHeader,
  SegmentedControl,
  SoftBadge,
} from "@/components/ui-kit";
import { canAccess, logoutConsoleSession } from "@/lib/auth";
import { ROUTES } from "@/lib/routes";

export default function ProfilePage() {
  const { user, authMode, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const confirm = useConfirm();

  async function onSignOut() {
    const ok = await confirm({
      title: "Sign out?",
      description: "You’ll need to sign in again to use the console.",
      confirmLabel: "Sign out",
      tone: "danger",
    });
    if (!ok) return;
    try {
      await logoutConsoleSession();
      logout();
    } finally {
      window.location.assign(ROUTES.login);
    }
  }

  if (!user) return null;

  return (
    <RequireRole roles="staff">
      <PageHeader
        title="Profile"
        description="Your staff account and console preferences."
      />

      <div className="grid max-w-2xl gap-4">
        <Panel>
          <PanelHeader title="Account" />
          <div className="flex items-start gap-4">
            <div className="avatar-chip h-14 w-14">
              <IconProfile className="!h-7 !w-7" />
            </div>
            <div className="min-w-0 space-y-3">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-muted">
                  Name
                </p>
                <p className="mt-0.5 text-sm font-medium text-ink">{user.name}</p>
              </div>
              <div>
                <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-muted">
                  Email
                </p>
                <p className="mt-0.5 truncate text-sm text-ink">{user.email}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <SoftBadge tone="terracotta">{user.role}</SoftBadge>
                <SoftBadge tone={authMode === "cognito" ? "olive" : "gold"}>
                  {authMode === "cognito" ? "Cognito" : "Dev · mock"}
                </SoftBadge>
              </div>
            </div>
          </div>
        </Panel>

        <Panel>
          <PanelHeader
            title="Appearance"
            description="Default is light. Dark mode uses the same glass surfaces with inverted ink."
          />
          <SegmentedControl
            value={theme}
            onChange={(v) => setTheme(v as ThemeMode)}
            options={[
              { value: "light", label: "Light" },
              { value: "dark", label: "Dark" },
            ]}
          />
        </Panel>

        <Panel>
          <PanelHeader
            title="Actions"
            description="Store settings are separate from your personal profile."
          />
          <div className="flex flex-wrap gap-2">
            {canAccess(user.role, ["OWNER", "ADMIN"]) ? (
              <Link href={ROUTES.settingsGeneral}>
                <Button variant="secondary" size="sm">
                  Store settings
                </Button>
              </Link>
            ) : null}
            <Button variant="danger" size="sm" onClick={() => void onSignOut()}>
              Sign out
            </Button>
          </div>
        </Panel>
      </div>
    </RequireRole>
  );
}
