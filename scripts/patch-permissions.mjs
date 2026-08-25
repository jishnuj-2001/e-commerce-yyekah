import fs from "fs";
import path from "path";

const root = path.resolve(".");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const write = (rel, content) => {
  fs.writeFileSync(path.join(root, rel), content);
  console.log("wrote", rel);
};

function addImportAndClassPermission(rel, permission) {
  let t = read(rel);
  if (t.includes(`@RequirePermission('${permission}')`)) {
    console.log("skip existing", rel, permission);
    return;
  }
  if (!t.includes("require-permission.decorator")) {
    if (t.includes("from '../../common/auth/roles.guard';")) {
      t = t.replace(
        "from '../../common/auth/roles.guard';",
        "from '../../common/auth/roles.guard';\nimport { RequirePermission } from '../../common/auth/require-permission.decorator';",
      );
    } else if (t.includes('from "../../common/auth/roles.guard";')) {
      t = t.replace(
        'from "../../common/auth/roles.guard";',
        'from "../../common/auth/roles.guard";\nimport { RequirePermission } from "../../common/auth/require-permission.decorator";',
      );
    } else {
      throw new Error(`No roles.guard import in ${rel}`);
    }
  }

  // Insert class-level permission immediately before `export class`
  if (!t.includes(`@RequirePermission('${permission}')\nexport class`)) {
    t = t.replace(
      /export class (\w+)/,
      `@RequirePermission('${permission}')\nexport class $1`,
    );
  }
  write(rel, t);
}

function addMethodPermission(rel, methodNeedle, permission) {
  let t = read(rel);
  if (t.includes(methodNeedle) && t.includes(`@RequirePermission('${permission}')`)) {
    // may already be present nearby — still try targeted insert
  }
  const marker = methodNeedle;
  const idx = t.indexOf(marker);
  if (idx < 0) {
    console.warn("method marker missing", rel, marker);
    return;
  }
  // Find preceding decorator block start (look back for @Get/@Patch/@Post)
  const before = t.slice(0, idx);
  const lastAt = Math.max(
    before.lastIndexOf("\n  @Get"),
    before.lastIndexOf("\n  @Patch"),
    before.lastIndexOf("\n  @Post"),
    before.lastIndexOf("\n  @Put"),
    before.lastIndexOf("\n  @Delete"),
  );
  if (lastAt < 0) {
    console.warn("no method decorator before", marker);
    return;
  }
  const insertPos = lastAt + 1; // after newline
  const slice = t.slice(insertPos, insertPos + 80);
  if (slice.includes(`@RequirePermission('${permission}')`)) {
    console.log("method already has permission", marker);
    return;
  }
  t =
    t.slice(0, insertPos) +
    `  @RequirePermission('${permission}')\n` +
    t.slice(insertPos);
  write(rel, t);
}

// Class-level permissions
addImportAndClassPermission(
  "backend/src/modules/inventory/admin-inventory.controller.ts",
  "inventory",
);
addImportAndClassPermission(
  "backend/src/modules/warehouses/admin-warehouses.controller.ts",
  "warehouses",
);
addImportAndClassPermission(
  "backend/src/modules/customers/admin-customers.controller.ts",
  "customers",
);
addImportAndClassPermission(
  "backend/src/modules/media/admin-media.controller.ts",
  "media",
);
addImportAndClassPermission(
  "backend/src/modules/announcements/admin-announcements.controller.ts",
  "announcements",
);
addImportAndClassPermission(
  "backend/src/modules/promotions/admin-promotions.controller.ts",
  "promotions",
);
addImportAndClassPermission(
  "backend/src/modules/shipping/admin-shipping.controller.ts",
  "pick_pack",
);

// Support: no single class Roles — add import + decorate each staff route group
{
  const rel = "backend/src/modules/support/admin-support.controller.ts";
  let t = read(rel);
  if (!t.includes("require-permission.decorator")) {
    t = t.replace(
      "from '../../common/auth/roles.guard';",
      "from '../../common/auth/roles.guard';\nimport { RequirePermission } from '../../common/auth/require-permission.decorator';",
    );
  }
  if (!t.includes("@RequirePermission('support')")) {
    t = t.replace(
      /@Roles\(StaffRole\.OWNER, StaffRole\.ADMIN, StaffRole\.OPS(?:, StaffRole\.VIEWER)?\)/g,
      (m) => `${m}\n  @RequirePermission('support')`,
    );
  }
  write(rel, t);
}

// Content admin routes
{
  const rel = "backend/src/modules/content/content.controller.ts";
  let t = read(rel);
  if (!t.includes("require-permission.decorator")) {
    t = t.replace(
      "from '../../common/auth/roles.guard';",
      "from '../../common/auth/roles.guard';\nimport { RequirePermission } from '../../common/auth/require-permission.decorator';",
    );
  }
  if (!t.includes("@RequirePermission('content')")) {
    t = t.replace(
      /@Roles\(StaffRole\.OWNER, StaffRole\.ADMIN\)/g,
      `@Roles(StaffRole.OWNER, StaffRole.ADMIN)\n  @RequirePermission('content')`,
    );
  }
  write(rel, t);
}

// Settings admin routes
{
  const rel = "backend/src/modules/settings/settings.controller.ts";
  let t = read(rel);
  if (!t.includes("require-permission.decorator")) {
    t = t.replace(
      "from '../../common/auth/roles.guard';",
      "from '../../common/auth/roles.guard';\nimport { RequirePermission } from '../../common/auth/require-permission.decorator';",
    );
  }
  if (!t.includes("@RequirePermission('settings.store')")) {
    t = t.replace(
      /@Roles\(StaffRole\.OWNER, StaffRole\.ADMIN\)/g,
      `@Roles(StaffRole.OWNER, StaffRole.ADMIN)\n  @RequirePermission('settings.store')`,
    );
  }
  write(rel, t);
}

// Orders write on PATCH
{
  const rel = "backend/src/modules/orders/admin-orders.controller.ts";
  let t = read(rel);
  if (!t.includes("@RequirePermission('orders.write')")) {
    t = t.replace(
      `  @Patch(':id')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS)
  update(`,
      `  @Patch(':id')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS)
  @RequirePermission('orders.write')
  update(`,
    );
    t = t.replace(
      `  @Patch(':id/warehouse')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS)
  assignWarehouse(`,
      `  @Patch(':id/warehouse')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS)
  @RequirePermission('orders.write')
  assignWarehouse(`,
    );
    write(rel, t);
  }
}

// Catalog master_data on option/attribute/measurement/size-chart routes
{
  const rel = "backend/src/modules/catalog/admin-catalog.controller.ts";
  let t = read(rel);
  if (!t.includes("@RequirePermission('master_data')")) {
    for (const route of [
      "options",
      "attribute-defs",
      "attributes",
      "measurement-fields",
      "size-charts",
    ]) {
      const re = new RegExp(`(@(Get|Post|Patch|Delete)\\('${route}[^']*'\\))`, "g");
      t = t.replace(re, `@RequirePermission('master_data')\n  $1`);
    }
    write(rel, t);
  }
}

// Jwt mock role-specific identity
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
  if (t.includes(old)) write(rel, t.replace(old, neu));
  else console.log("jwt block not matched");
}

console.log("done backend");
