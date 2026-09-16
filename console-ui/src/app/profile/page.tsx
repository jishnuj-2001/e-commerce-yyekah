"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/components/auth-provider";
import { RequireRole } from "@/components/require-role";
import { useConfirm } from "@/components/confirm-dialog";
import { IconProfile } from "@/components/icons";
import { useTheme, type ThemeMode } from "@/components/theme-provider";
import { useToast } from "@/components/toast";
import {
  Button,
  FieldLabel,
  PageHeader,
  Panel,
  PanelHeader,
  SegmentedControl,
  SoftBadge,
} from "@/components/ui-kit";
import { consoleApi } from "@/lib/api";
import {
  canSeeSettings,
  displayStaffRole,
  logoutConsoleSession,
  saveSession,
} from "@/lib/auth";
import { ROUTES } from "@/lib/routes";

export default function ProfilePage() {
  const { user, authMode, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const confirm = useConfirm();
  const toast = useToast();

  const [name, setName] = useState(user?.name ?? "");
  const [nameBusy, setNameBusy] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);

  useEffect(() => {
    if (user?.name) setName(user.name);
  }, [user?.name]);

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

  async function onSaveName(e: FormEvent) {
    e.preventDefault();
    if (!user) return;
    const trimmed = name.trim();
    if (!trimmed) {
      toast.error("Name is required");
      return;
    }
    setNameBusy(true);
    try {
      const res = await consoleApi.updateMe({ name: trimmed });
      saveSession({ ...user, name: res.name });
      toast.success("Display name saved");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save name");
    } finally {
      setNameBusy(false);
    }
  }

  async function onChangePassword(e: FormEvent) {
    e.preventDefault();
    if (!user) return;
    if (newPassword !== confirmPassword) {
      toast.error("New passwords do not match");
      return;
    }
    setPasswordBusy(true);
    try {
      const { cognitoChangePassword } = await import("@/lib/cognito");
      await cognitoChangePassword(user.email, currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast.success("Password updated");
    } catch (err) {
      const { cognitoUserMessage } = await import("@/lib/cognito").catch(
        () => ({ cognitoUserMessage: (_e: unknown, f: string) => f }),
      );
      toast.error(cognitoUserMessage(err, "Could not change password"));
    } finally {
      setPasswordBusy(false);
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
          <PanelHeader
            title="Account"
            description="Display name is cosmetic. Email and role are set by identity and IAM."
          />
          <div className="flex items-start gap-4">
            <div className="avatar-chip h-14 w-14">
              <IconProfile className="!h-7 !w-7" />
            </div>
            <div className="min-w-0 flex-1 space-y-3">
              <form onSubmit={(e) => void onSaveName(e)} className="space-y-2">
                <label className="block">
                  <FieldLabel>Display name</FieldLabel>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="field mt-1"
                  />
                </label>
                <Button
                  type="submit"
                  size="sm"
                  loading={nameBusy}
                  disabled={name.trim() === (user.name ?? "").trim()}
                >
                  Save name
                </Button>
              </form>
              <div>
                <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-muted">
                  Email
                </p>
                <p className="mt-0.5 truncate text-sm text-ink">{user.email}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <SoftBadge tone="terracotta">{displayStaffRole(user)}</SoftBadge>
                <SoftBadge tone={authMode === "cognito" ? "olive" : "gold"}>
                  {authMode === "cognito" ? "Cognito" : "Dev · mock"}
                </SoftBadge>
              </div>
            </div>
          </div>
        </Panel>

        {authMode === "cognito" ? (
          <Panel>
            <PanelHeader
              title="Password"
              description="Change the password for this Cognito staff account. Forgot password is on the login page."
            />
            <form
              onSubmit={(e) => void onChangePassword(e)}
              className="grid max-w-sm gap-3"
            >
              <label className="block">
                <FieldLabel>Current password</FieldLabel>
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="field mt-1"
                />
              </label>
              <label className="block">
                <FieldLabel>New password</FieldLabel>
                <input
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Min 8 chars, upper, lower, digit"
                  className="field mt-1"
                />
              </label>
              <label className="block">
                <FieldLabel>Confirm new password</FieldLabel>
                <input
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="field mt-1"
                />
              </label>
              <div>
                <Button type="submit" size="sm" loading={passwordBusy}>
                  Update password
                </Button>
              </div>
            </form>
          </Panel>
        ) : null}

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
            {canSeeSettings(user) ? (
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
