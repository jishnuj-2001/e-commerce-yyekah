import fs from "fs";
import path from "path";

const root = path.resolve(".");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const write = (rel, content) => {
  fs.writeFileSync(path.join(root, rel), content);
  console.log("wrote", rel);
};

function insertAfterImport(source, importLine, afterNeedle) {
  if (source.includes(importLine)) return source;
  const i = source.indexOf(afterNeedle);
  if (i < 0) throw new Error(`import anchor missing: ${afterNeedle}`);
  const end = source.indexOf("\n", i);
  return source.slice(0, end + 1) + importLine + "\n" + source.slice(end + 1);
}

function ensureRequirePermission(rel, permission, rolesLineNeedle) {
  let t = read(rel);
  if (t.includes("@RequirePermission(")) {
    console.log("already has RequirePermission:", rel);
    return;
  }
  if (!t.includes("RequirePermission")) {
    t = insertAfterImport(
      t,
      "import { RequirePermission } from '../../common/auth/require-permission.decorator';",
      "import { RolesGuard }",
    );
    // fallback if RolesGuard import path differs
    if (!t.includes("require-permission.decorator")) {
      t = insertAfterImport(
        t,
        "import { RequirePermission } from '../../common/auth/require-permission.decorator';",
        "from '../../common/auth/roles.guard';",
      );
    }
  }
  // Insert after first @Roles(...) class decorator that precedes export class
  const classIdx = t.indexOf("export class");
  if (classIdx < 0) throw new Error(`no export class in ${rel}`);
  const before = t.slice(0, classIdx);
  const rolesMatch = before.match(/@Roles\([\s\S]*?\)\s*$/);
  if (!rolesMatch) {
    // try inserting before export class
    t =
      t.slice(0, classIdx) +
      `@RequirePermission('${permission}')\n` +
      t.slice(classIdx);
  } else {
    const insertAt = before.lastIndexOf(rolesMatch[0]) + rolesMatch[0].length;
    t =
      t.slice(0, insertAt) +
      `\n@RequirePermission('${permission}')` +
      t.slice(insertAt);
  }
  write(rel, t);
}

// --- RequirePermission on remaining admin controllers ---
const permissionMap = [
  ["backend/src/modules/inventory/admin-inventory.controller.ts", "inventory"],
  ["backend/src/modules/warehouses/admin-warehouses.controller.ts", "warehouses"],
  ["backend/src/modules/customers/admin-customers.controller.ts", "customers"],
  ["backend/src/modules/support/admin-support.controller.ts", "support"],
  ["backend/src/modules/media/admin-media.controller.ts", "media"],
  ["backend/src/modules/announcements/admin-announcements.controller.ts", "announcements"],
  ["backend/src/modules/promotions/admin-promotions.controller.ts", "promotions"],
  ["backend/src/modules/content/content.controller.ts", "content"],
  ["backend/src/modules/settings/settings.controller.ts", "settings.store"],
  ["backend/src/modules/shipping/admin-shipping.controller.ts", "pick_pack"],
];

for (const [rel, perm] of permissionMap) {
  try {
    ensureRequirePermission(rel, perm);
  } catch (e) {
    console.warn("skip", rel, e.message);
  }
}

// orders.write on mutation methods in admin-orders
{
  const rel = "backend/src/modules/orders/admin-orders.controller.ts";
  let t = read(rel);
  if (!t.includes("@RequirePermission('orders.write')")) {
    // After class-level orders.read, decorate write endpoints
    t = t.replace(
      /(@Roles\([\s\S]*?StaffRole\.OPS\)[\s\S]*?\n\s*)@(Patch|Post|Put|Delete)\(/g,
      (m, prefix, method) => {
        if (m.includes("orders.write")) return m;
        return `${prefix}@RequirePermission('orders.write')\n  @${method}(`;
      },
    );
    // Also pick-pack style routes that use OPS only
    write(rel, t);
  } else {
    console.log("orders.write already present");
  }
}

// pick_pack permission for pick-pack specific routes if separate — admin-orders handles pack
// Add master_data permission on catalog master-data endpoints
{
  const rel = "backend/src/modules/catalog/admin-catalog.controller.ts";
  let t = read(rel);
  if (!t.includes("@RequirePermission('master_data')")) {
    const masterNeedles = [
      "listOptions",
      "createOption",
      "updateOption",
      "listAttributeDefs",
      "createAttributeDef",
      "updateAttributeDef",
      "listMeasurementFields",
      "createMeasurementField",
      "updateMeasurementField",
      "listSizeCharts",
      "createSizeChart",
      "updateSizeChart",
    ];
    // Decorate handlers that call master data by matching route path strings
    for (const route of [
      "options",
      "attribute-defs",
      "measurement-fields",
      "size-charts",
    ]) {
      const re = new RegExp(
        `(@(Get|Post|Patch|Delete)\\('${route}[^']*'\\))`,
        "g",
      );
      t = t.replace(re, `@RequirePermission('master_data')\n  $1`);
    }
    write(rel, t);
  }
}

// Jwt mock: role-specific email so StaffStatusGuard can suspend per mock role
{
  const rel = "backend/src/common/auth/jwt-auth.guard.ts";
  let t = read(rel);
  const old = `      req.user = {
        sub: 'local-mock',
        email: 'dev@yyekah.local',
        role,
        groups: [role],
      };`;
  const neu = `      req.user = {
        sub: \`local-mock-\${role}\`,
        email: \`\${String(role).toLowerCase()}@yyekah.local\`,
        role,
        groups: [role],
      };`;
  if (t.includes(old)) {
    write(rel, t.replace(old, neu));
  } else {
    console.log("jwt mock user block not exact; skipping");
  }
}

// StaffStatusGuard: also match mock role email pattern already works via email lookup

console.log("backend permissions phase done");
