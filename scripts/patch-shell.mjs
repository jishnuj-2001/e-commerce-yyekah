import fs from "fs";
import path from "path";

const root = path.resolve(".");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const write = (rel, content) => {
  fs.writeFileSync(path.join(root, rel), content);
  console.log("wrote", rel);
};

// --- Rewrite console-shell NAV + alerts + environment ---
{
  const rel = "console-ui/src/components/console-shell.tsx";
  let t = read(rel);

  t = t.replace(
    `import { StaffRole, canAccess } from "@/lib/auth";`,
    `import { StaffRole, canAccess, canPermission } from "@/lib/auth";`,
  );
  if (!t.includes('useToast')) {
    t = t.replace(
      `import { Tooltip } from "@/components/tooltip";`,
      `import { Tooltip } from "@/components/tooltip";\nimport { useToast } from "@/components/toast";`,
    );
  }

  // Replace NAV_GROUPS block
  const navStart = t.indexOf("const NAV_GROUPS: NavGroup[] = [");
  const navEnd = t.indexOf("];", navStart) + 2;
  if (navStart < 0) throw new Error("NAV_GROUPS missing");

  const newNav = `const NAV_GROUPS: NavGroup[] = [
  {
    id: "overview",
    label: "Overview",
    items: [
      {
        href: "/",
        label: "Dashboard",
        roles: "staff",
        permission: "dashboard",
        icon: IconDashboard,
      },
    ],
  },
  {
    id: "fulfilment",
    label: "Fulfilment",
    items: [
      {
        href: "/orders",
        label: "Orders",
        roles: ["OWNER", "ADMIN", "OPS", "VIEWER"],
        permission: "orders.read",
        icon: IconOrders,
      },
      {
        href: "/pick-pack",
        label: "Pick & Pack",
        roles: ["OWNER", "ADMIN", "OPS"],
        permission: "pick_pack",
        icon: IconPickPack,
      },
      {
        href: "/warehouses",
        label: "Warehouses",
        roles: ["OWNER", "ADMIN", "OPS"],
        permission: "warehouses",
        icon: IconWarehouse,
      },
      {
        href: "/inventory",
        label: "Inventory",
        roles: ["OWNER", "ADMIN", "OPS"],
        permission: "inventory",
        icon: IconInventory,
      },
      {
        href: "/customers",
        label: "Customers",
        roles: ["OWNER", "ADMIN", "OPS", "VIEWER"],
        permission: "customers",
        icon: IconCustomers,
      },
      {
        href: "/support",
        label: "Support",
        roles: ["OWNER", "ADMIN", "OPS", "VIEWER"],
        permission: "support",
        icon: IconSupport,
      },
    ],
  },
  {
    id: "catalog",
    label: "Catalog",
    items: [
      {
        href: "/catalog",
        label: "Products",
        roles: ["OWNER", "ADMIN"],
        permission: "catalog",
        icon: IconCatalog,
      },
      {
        href: "/media",
        label: "Media",
        roles: ["OWNER", "ADMIN"],
        permission: "media",
        icon: IconMedia,
      },
      {
        href: "/master-data",
        label: "Master data",
        roles: ["OWNER", "ADMIN"],
        permission: "master_data",
        icon: IconMasterData,
      },
      {
        href: "/reviews",
        label: "Reviews",
        roles: ["OWNER", "ADMIN", "OPS", "VIEWER"],
        permission: "reviews",
        icon: IconReviews,
      },
    ],
  },
  {
    id: "storefront",
    label: "Storefront",
    items: [
      {
        href: "/content",
        label: "Content",
        roles: ["OWNER", "ADMIN"],
        permission: "content",
        icon: IconContent,
      },
      {
        href: "/announcements",
        label: "Announcements",
        roles: ["OWNER", "ADMIN"],
        permission: "announcements",
        icon: IconAnnounce,
      },
      {
        href: "/promotions",
        label: "Promotions",
        roles: ["OWNER", "ADMIN"],
        permission: "promotions",
        icon: IconPromos,
      },
    ],
  },
  {
    id: "money",
    label: "Money",
    items: [
      {
        href: "/finance",
        label: "Finance",
        roles: ["OWNER", "ADMIN"],
        permission: "finance",
        icon: IconFinance,
      },
    ],
  },
  {
    id: "admin",
    label: "Admin",
    items: [
      {
        href: "/access",
        label: "Access",
        roles: ["OWNER", "ADMIN"],
        permission: "iam",
        icon: IconSettings,
      },
      {
        href: "/audit",
        label: "Audit",
        roles: ["OWNER", "ADMIN"],
        permission: "audit",
        icon: IconBusiness,
      },
      {
        href: "/settings",
        label: "Settings",
        roles: ["OWNER", "ADMIN"],
        permission: "settings.store",
        icon: IconSettings,
      },
      {
        href: "/profile",
        label: "Profile",
        roles: "staff",
        icon: IconProfile,
      },
    ],
  },
];`;

  t = t.slice(0, navStart) + newNav + t.slice(navEnd);

  // Add IconBusiness import if missing
  if (!t.includes("IconBusiness")) {
    t = t.replace(
      "IconBell,",
      "IconBell,\n  IconBusiness,",
    );
  }

  // Extend NavItem type with optional permission
  t = t.replace(
    `type NavItem = {
  href: string;
  label: string;
  roles: StaffRole[] | "staff";
  icon: React.ComponentType<{ className?: string }>;
};`,
    `type NavItem = {
  href: string;
  label: string;
  roles: StaffRole[] | "staff";
  permission?: string;
  icon: React.ComponentType<{ className?: string }>;
};`,
  );

  // visibleGroups filter with canPermission
  t = t.replace(
    `items: group.items.filter((item) => canAccess(user.role, item.roles)),`,
    `items: group.items.filter(
        (item) =>
          canAccess(user.role, item.roles) &&
          (!item.permission || canPermission(user, item.permission)),
      ),`,
  );

  // Alerts state + poll
  t = t.replace(
    `  const [alerts, setAlerts] = useState<
    { href: string; label: string; detail: string }[]
  >([]);`,
    `  const toast = useToast();
  const [alerts, setAlerts] = useState<
    {
      id: string;
      href: string;
      label: string;
      detail: string;
      readAt?: string | null;
    }[]
  >([]);
  const seenAlertIds = useRef<Set<string>>(new Set());`,
  );

  // Replace alerts effect
  const effectStart = t.indexOf("  useEffect(() => {\n    if (!user) return;\n    let cancelled = false;\n    Promise.all([\n      consoleApi.dashboard()");
  if (effectStart < 0) throw new Error("alerts effect missing");
  const effectEnd = t.indexOf("  }, [user]);", effectStart) + "  }, [user]);".length;

  const newEffect = `  useEffect(() => {
    if (!user) return;
    let cancelled = false;

    async function refreshAlerts() {
      try {
        const [dash, counts, feed] = await Promise.all([
          consoleApi.dashboard().catch(() => null),
          consoleApi.orderCounts().catch(() => null),
          consoleApi.listAlerts().catch(() => null),
        ]);
        if (cancelled) return;
        const next: {
          id: string;
          href: string;
          label: string;
          detail: string;
          readAt?: string | null;
        }[] = [];
        if (dash?.toPack) {
          next.push({
            id: "live-to-pack",
            href: "/pick-pack",
            label: \`\${dash.toPack} orders to pack\`,
            detail: "Paid + confirmed waiting on the desk",
          });
        }
        if (dash?.lowStock) {
          next.push({
            id: "live-low-stock",
            href: "/inventory",
            label: \`\${dash.lowStock} low SKUs\`,
            detail: "On-hand at or below threshold",
          });
        }
        if (typeof dash?.openReturns === "number" && dash.openReturns > 0) {
          next.push({
            id: "live-returns",
            href: "/support",
            label: \`\${dash.openReturns} open returns\`,
            detail: "Support queue needs action",
          });
        }
        if (
          counts &&
          typeof counts.pendingStuck === "number" &&
          counts.pendingStuck > 0
        ) {
          next.push({
            id: "live-stuck",
            href: "/orders?status=PENDING_PAYMENT",
            label: \`\${counts.pendingStuck} stuck payments\`,
            detail: "PENDING_PAYMENT longer than 30 minutes",
          });
        }
        for (const a of feed?.items || []) {
          next.push({
            id: a.id,
            href: a.href || "/",
            label: a.title,
            detail: a.type,
            readAt: a.readAt,
          });
          if (!a.readAt && !seenAlertIds.current.has(a.id)) {
            seenAlertIds.current.add(a.id);
            toast.info(a.title);
          }
        }
        setAlerts(next);
      } catch {
        /* ignore poll errors */
      }
    }

    void refreshAlerts();
    const timer = window.setInterval(() => void refreshAlerts(), 30000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [user, toast]);`;

  t = t.slice(0, effectStart) + newEffect + t.slice(effectEnd);

  // Environment badge
  t = t.replace(
    `{authMode === "cognito" ? "Cognito" : "Dev"}`,
    `{authMode === "cognito" ? "Production" : "Development"}`,
  );

  // Notify dropdown keys
  t = t.replace(
    `alerts.map((a) => (
                      <Link
                        key={a.href}
                        href={a.href}`,
    `alerts.map((a) => (
                      <Link
                        key={a.id}
                        href={a.href}`,
  );

  // Unread dot: unread ops alerts or any live items
  t = t.replace(
    `{alerts.length > 0 ? (`,
    `{alerts.some((a) => !a.id.startsWith("live-") ? !a.readAt : true) ? (`,
  );

  write(rel, t);
}

// RequirePermission helper on RequireRole
{
  const rel = "console-ui/src/components/require-role.tsx";
  write(
    rel,
    `"use client";

import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth-provider";
import { StaffRole, canAccess, canPermission } from "@/lib/auth";

export function RequireRole({
  roles,
  permission,
  children,
}: {
  roles: StaffRole[] | "staff";
  permission?: string;
  children: React.ReactNode;
}) {
  const { user, ready } = useAuth();
  const router = useRouter();

  if (!ready) return null;
  if (!user) {
    router.replace("/login");
    return null;
  }
  if (!canAccess(user.role, roles) || (permission && !canPermission(user, permission))) {
    return (
      <div className="animate-fade-up rounded-sm border border-terracotta/25 bg-terracotta/5 p-6">
        <p className="text-lg font-semibold text-ink">Access limited</p>
        <p className="mt-2 text-sm text-muted">
          Your role ({user.role}) cannot open this section.
        </p>
      </div>
    );
  }
  return <>{children}</>;
}

export function RequirePermission({
  permission,
  children,
}: {
  permission: string;
  children: React.ReactNode;
}) {
  return (
    <RequireRole roles="staff" permission={permission}>
      {children}
    </RequireRole>
  );
}
`,
  );
}

console.log("shell + require-role done");
