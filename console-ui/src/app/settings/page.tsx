"use client";

import { useEffect, useState } from "react";
import { RequireRole } from "@/components/require-role";
import {
  Button,
  FieldLabel,
  PageHeader,
  Panel,
  PanelHeader,
  FormSkeleton,
} from "@/components/ui-kit";
import { ListSelect } from "@/components/list-controls";
import { useToast } from "@/components/toast";
import { useConfirm } from "@/components/confirm-dialog";
import { consoleApi } from "@/lib/api";
import { useAuth } from "@/components/auth-provider";

type StaffRow = {
  id: string;
  email: string | null;
  name: string | null;
  role: string;
  cognitoSub: string | null;
  createdAt: string;
  updatedAt: string;
};

const STAFF_ROLES = ["OWNER", "ADMIN", "OPS", "VIEWER"] as const;

export default function SettingsPage() {
  const toast = useToast();
  const confirm = useConfirm();
  const { user } = useAuth();
  const [form, setForm] = useState({
    supportEmail: "",
    supportPhone: "",
    gstin: "",
    announcement: "",
    defaultCourier: "Delhivery",
    freeShippingMinPaise: "100000",
    flatShippingPaise: "9900",
    returnWindowDays: "7",
    returnShipBackDays: "7",
    legalEntityName: "",
    registeredAddress: "",
    pan: "",
    grievanceOfficerName: "",
    grievanceOfficerDesignation: "",
    grievanceOfficerEmail: "",
    grievanceOfficerPhone: "",
    paymentMethods: "UPI,Cards,Netbanking,Wallets",
  });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [staffBusy, setStaffBusy] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      consoleApi.getSettings(),
      consoleApi.listStaff().catch(() => [] as StaffRow[]),
    ])
      .then(([s, staffRows]) => {
        setForm({
          supportEmail: s.supportEmail || "",
          supportPhone: s.supportPhone || "",
          gstin: s.gstin || "",
          announcement: s.announcement || "",
          defaultCourier: s.defaultCourier || "Delhivery",
          freeShippingMinPaise: String(s.freeShippingMinPaise),
          flatShippingPaise: String(s.flatShippingPaise),
          returnWindowDays: String(s.returnWindowDays ?? 7),
          returnShipBackDays: String(s.returnShipBackDays ?? 7),
          legalEntityName: s.legalEntityName || "",
          registeredAddress: s.registeredAddress || "",
          pan: s.pan || "",
          grievanceOfficerName: s.grievanceOfficerName || "",
          grievanceOfficerDesignation: s.grievanceOfficerDesignation || "",
          grievanceOfficerEmail: s.grievanceOfficerEmail || "",
          grievanceOfficerPhone: s.grievanceOfficerPhone || "",
          paymentMethods:
            s.paymentMethods || "UPI,Cards,Netbanking,Wallets",
        });
        setStaff(staffRows);
      })
      .catch((e) => toast.error((e as Error).message))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function save() {
    setBusy(true);
    try {
      await consoleApi.updateSettings({
        supportEmail: form.supportEmail || null,
        supportPhone: form.supportPhone || null,
        gstin: form.gstin || null,
        announcement: form.announcement || null,
        defaultCourier: form.defaultCourier,
        freeShippingMinPaise: Number(form.freeShippingMinPaise),
        flatShippingPaise: Number(form.flatShippingPaise),
        returnWindowDays: Number(form.returnWindowDays),
        returnShipBackDays: Number(form.returnShipBackDays),
        legalEntityName: form.legalEntityName || null,
        registeredAddress: form.registeredAddress || null,
        pan: form.pan || null,
        grievanceOfficerName: form.grievanceOfficerName || null,
        grievanceOfficerDesignation: form.grievanceOfficerDesignation || null,
        grievanceOfficerEmail: form.grievanceOfficerEmail || null,
        grievanceOfficerPhone: form.grievanceOfficerPhone || null,
        paymentMethods: form.paymentMethods.trim() || "UPI,Cards,Netbanking,Wallets",
      });
      toast.success("Settings saved");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function set<K extends keyof typeof form>(key: K, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function changeRole(id: string, role: string) {
    const row = staff.find((r) => r.id === id);
    const ok = await confirm({
      title: "Change staff role?",
      description: `Set ${row?.email || row?.name || id} to ${role}.`,
      confirmLabel: "Update role",
      tone: "danger",
    });
    if (!ok) return;
    setStaffBusy(id);
    try {
      const updated = await consoleApi.updateStaffRole(id, role);
      setStaff((rows) =>
        rows.map((r) => (r.id === id ? { ...r, ...updated } : r)),
      );
      toast.success("Role updated");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setStaffBusy(null);
    }
  }

  return (
    <RequireRole roles={["OWNER", "ADMIN"]}>
      <PageHeader
        title="Settings"
        description="Store ops — shipping, returns window, announcement, GSTIN, and staff roles. Your personal account is under Profile."
      />

      {loading ? (
        <FormSkeleton rows={6} />
      ) : (
        <div className="max-w-3xl space-y-4">
          <Panel>
            <PanelHeader
              title="Storefront"
              description="Shown across the shop without a deploy."
            />
            <label className="block">
              <FieldLabel info="Shown on the storefront header. Leave blank to hide.">
                Announcement bar
              </FieldLabel>
              <input
                value={form.announcement}
                onChange={(e) => set("announcement", e.target.value)}
                className="field"
                placeholder="Free shipping over ₹1,000 · New Selects this week"
              />
            </label>
          </Panel>

          <Panel>
            <PanelHeader
              title="Support & tax"
              description="Shown on order emails and invoices where applicable."
            />
            <div className="grid gap-4 md:grid-cols-2">
              <label className="block">
                <FieldLabel info="Used on order emails and invoices.">
                  Support email
                </FieldLabel>
                <input
                  value={form.supportEmail}
                  onChange={(e) => set("supportEmail", e.target.value)}
                  className="field"
                  type="email"
                />
              </label>
              <label className="block">
                <FieldLabel>Support phone</FieldLabel>
                <input
                  value={form.supportPhone}
                  onChange={(e) => set("supportPhone", e.target.value)}
                  className="field"
                />
              </label>
              <label className="block md:col-span-2">
                <FieldLabel info="GST identification number printed on invoices.">
                  GSTIN
                </FieldLabel>
                <input
                  value={form.gstin}
                  onChange={(e) => set("gstin", e.target.value)}
                  className="field"
                />
              </label>
            </div>
          </Panel>

          <Panel>
            <PanelHeader
              title="Payment methods (storefront)"
              description="Shown on product pages and checkout. Comma-separated labels — must match what Razorpay actually accepts for your account."
            />
            <label className="block">
              <FieldLabel info="Example: UPI,Cards,Netbanking,Wallets. Leave blank to use the default set.">
                Supported methods
              </FieldLabel>
              <input
                value={form.paymentMethods}
                onChange={(e) => set("paymentMethods", e.target.value)}
                className="field"
                placeholder="UPI,Cards,Netbanking,Wallets"
              />
            </label>
          </Panel>

          <Panel>
            <PanelHeader
              title="Legal entity"
              description="Shown on invoices and the storefront Legal footer."
            />
            <div className="grid gap-4 md:grid-cols-2">
              <label className="block md:col-span-2">
                <FieldLabel>Legal entity name</FieldLabel>
                <input
                  value={form.legalEntityName}
                  onChange={(e) => set("legalEntityName", e.target.value)}
                  className="field"
                />
              </label>
              <label className="block md:col-span-2">
                <FieldLabel>Registered address</FieldLabel>
                <textarea
                  value={form.registeredAddress}
                  onChange={(e) => set("registeredAddress", e.target.value)}
                  className="field field-textarea"
                  rows={2}
                />
              </label>
              <label className="block">
                <FieldLabel>PAN</FieldLabel>
                <input
                  value={form.pan}
                  onChange={(e) => set("pan", e.target.value)}
                  className="field"
                />
              </label>
            </div>
          </Panel>

          <Panel>
            <PanelHeader
              title="Grievance officer"
              description="Required under Consumer Protection (E-Commerce) Rules."
            />
            <div className="grid gap-4 md:grid-cols-2">
              <label className="block">
                <FieldLabel>Name</FieldLabel>
                <input
                  value={form.grievanceOfficerName}
                  onChange={(e) => set("grievanceOfficerName", e.target.value)}
                  className="field"
                />
              </label>
              <label className="block">
                <FieldLabel>Designation</FieldLabel>
                <input
                  value={form.grievanceOfficerDesignation}
                  onChange={(e) =>
                    set("grievanceOfficerDesignation", e.target.value)
                  }
                  className="field"
                />
              </label>
              <label className="block">
                <FieldLabel>Email</FieldLabel>
                <input
                  value={form.grievanceOfficerEmail}
                  onChange={(e) => set("grievanceOfficerEmail", e.target.value)}
                  className="field"
                  type="email"
                />
              </label>
              <label className="block">
                <FieldLabel>Phone</FieldLabel>
                <input
                  value={form.grievanceOfficerPhone}
                  onChange={(e) => set("grievanceOfficerPhone", e.target.value)}
                  className="field"
                />
              </label>
            </div>
          </Panel>

          <Panel>
            <PanelHeader
              title="Returns"
              description="Return window is days after delivery to raise a request. Ship-back is days after RMA approval."
            />
            <div className="grid gap-4 md:grid-cols-2">
              <label className="block">
                <FieldLabel info="Days after delivery a customer can raise a return.">
                  Return request window (days)
                </FieldLabel>
                <input
                  value={form.returnWindowDays}
                  onChange={(e) => set("returnWindowDays", e.target.value)}
                  className="field"
                  inputMode="numeric"
                />
              </label>
              <label className="block">
                <FieldLabel info="Days the customer has to ship the item back after RMA approval.">
                  Ship-back after approval (days)
                </FieldLabel>
                <input
                  value={form.returnShipBackDays}
                  onChange={(e) => set("returnShipBackDays", e.target.value)}
                  className="field"
                  inputMode="numeric"
                />
              </label>
            </div>
          </Panel>

          <Panel>
            <PanelHeader
              title="Shipping"
              description="Amounts in paise (₹1 = 100). Used at checkout."
            />
            <div className="grid gap-4 md:grid-cols-2">
              <label className="block">
                <FieldLabel>Default courier</FieldLabel>
                <input
                  value={form.defaultCourier}
                  onChange={(e) => set("defaultCourier", e.target.value)}
                  className="field"
                />
              </label>
              <label className="block">
                <FieldLabel info="Order subtotal (paise) at or above which shipping is free.">
                  Free shipping min (paise)
                </FieldLabel>
                <input
                  value={form.freeShippingMinPaise}
                  onChange={(e) =>
                    set("freeShippingMinPaise", e.target.value)
                  }
                  className="field"
                  inputMode="numeric"
                />
              </label>
              <label className="block">
                <FieldLabel info="Flat checkout shipping when below the free-shipping minimum.">
                  Flat shipping (paise)
                </FieldLabel>
                <input
                  value={form.flatShippingPaise}
                  onChange={(e) => set("flatShippingPaise", e.target.value)}
                  className="field"
                  inputMode="numeric"
                />
              </label>
            </div>
          </Panel>

          <Panel>
            <PanelHeader
              title="Staff & roles"
              description="Refund and expense approvals require OWNER or ADMIN. Staff appear after they sign into the console."
            />
            {staff.length === 0 ? (
              <p className="text-sm text-muted">
                No staff users in the database yet. Sign in once with Cognito /
                mock role to create a row, then assign roles here.
              </p>
            ) : (
              <ul className="divide-y divide-line">
                {staff.map((row) => {
                  const locked =
                    row.role === "OWNER" && user?.role !== "OWNER";
                  return (
                    <li
                      key={row.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3"
                    >
                      <div>
                        <p className="text-sm font-medium text-ink">
                          {row.name || row.email || row.id}
                        </p>
                        <p className="text-xs text-muted">{row.email}</p>
                      </div>
                      <ListSelect
                        className="w-auto min-w-[120px]"
                        value={row.role}
                        onChange={(v) => {
                          if (locked || staffBusy === row.id) return;
                          void changeRole(row.id, v);
                        }}
                        options={(locked
                          ? ([row.role] as string[])
                          : STAFF_ROLES.filter(
                              (r) =>
                                !(
                                  user?.role === "ADMIN" &&
                                  (r === "OWNER" || r === "ADMIN")
                                ) || r === row.role,
                            )
                        ).map((r) => ({ value: r, label: r }))}
                      />
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>

          <div className="sticky-save">
            <Button loading={busy} onClick={save}>
              Save settings
            </Button>
          </div>
        </div>
      )}
    </RequireRole>
  );
}
