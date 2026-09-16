"use client";

import { useEffect, useMemo, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { AuditPanel } from "@/components/panels/audit-panel";
import { RequireRole } from "@/components/require-role";
import { ListSelect } from "@/components/list-controls";
import {
  Button,
  PageHeader,
  Panel,
  SoftBadge,
  Tabs,
  TableSkeleton,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { useAuth } from "@/components/auth-provider";
import { consoleApi } from "@/lib/api";

type RoleRow = {
  id: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  permissions: unknown;
  _count?: { users: number };
};

type UserRow = {
  id: string;
  email: string | null;
  name: string | null;
  role: string;
  staffStatus: string;
  consoleRoleId: string | null;
  consoleRole: { id: string; name: string } | null;
};

function asPerms(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : [];
}

function AccessPageInner() {
  const toast = useToast();
  const { user: me, authMode } = useAuth();
  const params = useSearchParams();
  const actorIsOwner = me?.role === "OWNER";
  const [tab, setTab] = useState(() => {
    const v = params.get("view") || params.get("tab");
    if (v === "audit" || v === "roles") return v;
    return "users";
  });
  const [loading, setLoading] = useState(true);
  const [catalog, setCatalog] = useState<{ key: string; label: string; group: string }[]>([]);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [draftName, setDraftName] = useState("");
  const [draftDesc, setDraftDesc] = useState("");
  const [draftPerms, setDraftPerms] = useState<string[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRoleId, setInviteRoleId] = useState("");
  const [inviteBusy, setInviteBusy] = useState(false);
  const [statusBusyId, setStatusBusyId] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    try {
      const [p, r, u] = await Promise.all([
        consoleApi.iamPermissions(),
        consoleApi.iamRoles(),
        consoleApi.iamUsers(),
      ]);
      setCatalog(p);
      setRoles(r);
      setUsers(u);
      setInviteRoleId((prev) => {
        if (prev && r.some((row) => row.id === prev)) return prev;
        const ops = r.find((row) => row.name === "Ops");
        return ops?.id || r[0]?.id || "";
      });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const groups = useMemo(() => {
    const map = new Map<string, typeof catalog>();
    for (const row of catalog) {
      const list = map.get(row.group) || [];
      list.push(row);
      map.set(row.group, list);
    }
    return [...map.entries()];
  }, [catalog]);

  const roleOptions = roles.map((r) => ({ value: r.id, label: r.name }));
  const activeOwners = users.filter(
    (u) => u.role === "OWNER" && u.staffStatus === "ACTIVE",
  ).length;

  async function saveRole() {
    if (!draftName.trim()) {
      toast.error("Name is required");
      return;
    }
    setBusy(true);
    try {
      if (editingId) {
        await consoleApi.updateIamRole(editingId, {
          name: draftName,
          description: draftDesc,
          permissions: draftPerms,
        });
      } else {
        await consoleApi.createIamRole({
          name: draftName,
          description: draftDesc,
          permissions: draftPerms,
        });
      }
      toast.success("Role saved");
      setDraftName("");
      setDraftDesc("");
      setDraftPerms([]);
      setEditingId(null);
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function deleteRole(id: string) {
    setDeletingId(id);
    try {
      await consoleApi.deleteIamRole(id);
      toast.success("Role deleted");
      if (editingId === id) {
        setEditingId(null);
        setDraftName("");
        setDraftDesc("");
        setDraftPerms([]);
      }
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <RequireRole permission="iam">
      <div className="animate-fade-up">
      <PageHeader
        eyebrow="Settings"
        title="Users and permissions"
        description="Staff accounts, roles, and audit log."
      />
      <Tabs
        className="mb-4 px-0"
        value={tab}
        onChange={setTab}
        options={[
          { value: "users", label: "Users" },
          { value: "roles", label: "Roles" },
          { value: "audit", label: "Audit log" },
        ]}
      />
      {loading ? (
        <TableSkeleton />
      ) : tab === "audit" ? (
        <AuditPanel />
      ) : tab === "users" ? (
        <>
          <Panel className="mb-4">
            <h2 className="text-sm font-semibold">Invite staff</h2>
            <p className="mt-1 text-xs text-muted">
              {authMode === "cognito"
                ? "Invite sends a Cognito email with a temporary password. They set a permanent password on first sign-in. Owner is not invited here."
                : "Adds a console staff row for this email. Mock login does not send mail. Owner is not invited here."}
            </p>
            <div className="mt-3 flex flex-wrap items-end gap-2">
              <label className="block text-xs">
                Email
                <input
                  className="field mt-1 w-64"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="packer@yyekah.com"
                />
              </label>
              <ListSelect
                label="Role"
                value={inviteRoleId}
                onChange={setInviteRoleId}
                options={roleOptions}
              />
              <Button
                loading={inviteBusy}
                disabled={!inviteEmail.trim() || !inviteRoleId}
                onClick={() => {
                  setInviteBusy(true);
                  void consoleApi
                    .inviteIamUser({
                      email: inviteEmail.trim(),
                      consoleRoleId: inviteRoleId,
                    })
                    .then((created) => {
                      toast.success(
                        created.cognitoInvited
                          ? "Invite sent — they set a password from the email."
                          : authMode === "cognito"
                            ? "Staff added. They can sign in with their existing Cognito password."
                            : "Staff added",
                      );
                      setInviteEmail("");
                      return load();
                    })
                    .catch((e) => toast.error((e as Error).message))
                    .finally(() => setInviteBusy(false));
                }}
              >
                Invite
              </Button>
            </div>
          </Panel>
          <Panel flush>
          <table className="console-table">
            <thead>
              <tr>
                <th>Staff</th>
                <th>Role</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const isOwner = u.role === "OWNER";
                const lastOwner =
                  isOwner && u.staffStatus === "ACTIVE" && activeOwners <= 1;
                return (
                <tr key={u.id}>
                  <td>
                    <p className="font-medium">{u.name || "—"}</p>
                    <p className="text-[11px] text-muted">{u.email}</p>
                  </td>
                  <td>
                    {isOwner ? (
                      <SoftBadge tone="terracotta">Owner</SoftBadge>
                    ) : (
                      <ListSelect
                        value={u.consoleRoleId || ""}
                        onChange={(v) => {
                          if (!v) return;
                          void consoleApi
                            .updateIamUser(u.id, { consoleRoleId: v })
                            .then(() => load())
                            .catch((e) => toast.error((e as Error).message));
                        }}
                        options={roleOptions}
                      />
                    )}
                  </td>
                  <td>
                    {isOwner && !actorIsOwner ? (
                      <span className="text-xs text-muted">{u.staffStatus}</span>
                    ) : (
                      <Button
                        size="sm"
                        variant={u.staffStatus === "SUSPENDED" ? "secondary" : "danger"}
                        disabled={lastOwner}
                        loading={statusBusyId === u.id}
                        title={
                          lastOwner
                            ? "Cannot suspend the last owner"
                            : undefined
                        }
                        onClick={() => {
                          setStatusBusyId(u.id);
                          void consoleApi
                            .updateIamUser(u.id, {
                              staffStatus:
                                u.staffStatus === "SUSPENDED" ? "ACTIVE" : "SUSPENDED",
                            })
                            .then(() => load())
                            .catch((e) => toast.error((e as Error).message))
                            .finally(() => setStatusBusyId(null));
                        }}
                      >
                        {u.staffStatus === "SUSPENDED" ? "Restore" : "Suspend"}
                      </Button>
                    )}
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </Panel>
        </>
      ) : (
        <div className="grid gap-4 lg:grid-cols-5">
          <Panel className="lg:col-span-2">
            <h2 className="text-sm font-semibold">
              {editingId ? "Edit role" : "New role"}
            </h2>
            <label className="mt-3 block text-xs font-medium text-muted">
              Name
              <input
                className="field mt-1"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
              />
            </label>
            <label className="mt-3 block text-xs font-medium text-muted">
              Description
              <input
                className="field mt-1"
                value={draftDesc}
                onChange={(e) => setDraftDesc(e.target.value)}
              />
            </label>
            <div className="mt-3 max-h-80 space-y-3 overflow-y-auto">
              {groups.map(([group, items]) => (
                <div key={group}>
                  <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
                    {group}
                  </p>
                  <div className="mt-1 space-y-1">
                    {items.map((p) => (
                      <label key={p.key} className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={draftPerms.includes(p.key)}
                          onChange={(e) => {
                            setDraftPerms((prev) =>
                              e.target.checked
                                ? [...prev, p.key]
                                : prev.filter((x) => x !== p.key),
                            );
                          }}
                        />
                        {p.label}
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-4 flex gap-2">
              <Button size="sm" loading={busy} onClick={() => void saveRole()}>
                Save role
              </Button>
              {editingId ? (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setEditingId(null);
                    setDraftName("");
                    setDraftDesc("");
                    setDraftPerms([]);
                  }}
                >
                  Cancel
                </Button>
              ) : null}
            </div>
          </Panel>
          <Panel flush className="lg:col-span-3">
            <table className="console-table">
              <thead>
                <tr>
                  <th>Role</th>
                  <th>Features</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {roles.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <p className="font-medium">{r.name}</p>
                      <p className="text-[11px] text-muted">
                        {r.isSystem ? "System" : "Custom"} · {r._count?.users ?? 0} users
                      </p>
                    </td>
                    <td className="text-xs text-muted">
                      {asPerms(r.permissions).length} permissions
                    </td>
                    <td className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setEditingId(r.id);
                            setDraftName(r.name);
                            setDraftDesc(r.description || "");
                            setDraftPerms(asPerms(r.permissions));
                            setTab("roles");
                          }}
                        >
                          Edit
                        </Button>
                        {!r.isSystem ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            loading={deletingId === r.id}
                            disabled={(r._count?.users ?? 0) > 0}
                            title={
                              (r._count?.users ?? 0) > 0
                                ? "Reassign users before deleting"
                                : undefined
                            }
                            onClick={() => void deleteRole(r.id)}
                          >
                            Delete
                          </Button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        </div>
      )}
      </div>
    </RequireRole>
  );
}

export default function AccessPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={6} />}>
      <AccessPageInner />
    </Suspense>
  );
}
