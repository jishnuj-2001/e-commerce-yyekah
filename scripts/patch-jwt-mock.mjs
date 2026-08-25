import fs from "fs";

const rel = "backend/src/common/auth/jwt-auth.guard.ts";
let t = fs.readFileSync(rel, "utf8");

if (t.includes("local-mock-${role}") || t.includes("local-mock-\\${role}")) {
  console.log("jwt already role-scoped");
  process.exit(0);
}

const patterns = [
  [
    `sub: 'local-mock',\n        email: 'dev@yyekah.local',`,
    "sub: `local-mock-${role}`,\n        email: `${String(role).toLowerCase()}@yyekah.local`,",
  ],
  [
    `sub: "local-mock",\n        email: "dev@yyekah.local",`,
    'sub: `local-mock-${role}`,\n        email: `${String(role).toLowerCase()}@yyekah.local`,',
  ],
];

let changed = false;
for (const [from, to] of patterns) {
  if (t.includes(from)) {
    t = t.replace(from, to);
    changed = true;
    break;
  }
}

if (!changed) {
  // Fallback: replace only the email assignment near AUTH_DISABLED mock user
  if (t.includes("email: 'dev@yyekah.local'")) {
    t = t.replace(
      "email: 'dev@yyekah.local'",
      "email: `${String(role).toLowerCase()}@yyekah.local`",
    );
    t = t.replace("sub: 'local-mock'", "sub: `local-mock-${role}`");
    changed = true;
  }
}

if (!changed) {
  console.error("Could not update jwt mock identity");
  process.exit(1);
}

fs.writeFileSync(rel, t);
console.log("updated jwt mock identity");
