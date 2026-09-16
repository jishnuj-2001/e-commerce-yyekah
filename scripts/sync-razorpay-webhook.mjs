#!/usr/bin/env node
/**
 * Point the Razorpay webhook at the public API (custom domain, not CloudFront).
 *
 *   node scripts/sync-razorpay-webhook.mjs https://api.dev.yyekah.com/api/webhooks/razorpay
 *
 * Keys: RAZORPAY_KEY_ID + RAZORPAY_KEY_SECRET, or Secrets Manager yyekah/{ENV_NAME}/razorpay.
 */
import { execFileSync } from "node:child_process";

const EVENTS = {
  "payment.captured": true,
  "order.paid": true,
  "payment.failed": true,
  "payment_link.paid": true,
  "payment_link.partially_paid": true,
};

function isPlaceholder(value) {
  const v = (value || "").trim();
  return !v || v.toLowerCase().includes("replace-me");
}

function loadKeys() {
  let kid = (process.env.RAZORPAY_KEY_ID || "").trim();
  let secret = (process.env.RAZORPAY_KEY_SECRET || "").trim();
  let webhookSecret = (process.env.RAZORPAY_WEBHOOK_SECRET || "").trim();
  if (!isPlaceholder(kid) && !isPlaceholder(secret)) {
    return { kid, secret, webhookSecret };
  }

  const envName = (process.env.ENV_NAME || "dev").trim();
  const region = (process.env.AWS_REGION || "ap-south-1").trim();
  let raw;
  try {
    raw = execFileSync(
      "aws",
      [
        "secretsmanager",
        "get-secret-value",
        "--secret-id",
        `yyekah/${envName}/razorpay`,
        "--query",
        "SecretString",
        "--output",
        "text",
        "--region",
        region,
      ],
      { encoding: "utf8" },
    ).trim();
  } catch (err) {
    throw new Error(
      `Razorpay keys missing in env and Secrets Manager (${err.message})`,
    );
  }
  const data = JSON.parse(raw);
  kid = String(data.RAZORPAY_KEY_ID || "").trim();
  secret = String(data.RAZORPAY_KEY_SECRET || "").trim();
  webhookSecret = String(data.RAZORPAY_WEBHOOK_SECRET || "").trim();
  if (isPlaceholder(kid) || isPlaceholder(secret)) {
    throw new Error(
      "Razorpay secret in AWS still has placeholder keys — skip webhook sync",
    );
  }
  return { kid, secret, webhookSecret };
}

async function razorpay(method, path, kid, secret, body) {
  const auth = Buffer.from(`${kid}:${secret}`).toString("base64");
  const res = await fetch(`https://api.razorpay.com/v1${path}`, {
    method,
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/json",
    },
    body: body == null ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Razorpay ${method} ${path} failed: ${res.status} ${text}`);
  }
  return text ? JSON.parse(text) : {};
}

function isOurs(url) {
  const u = (url || "").replace(/\/+$/, "");
  return (
    u.endsWith("/api/webhooks/razorpay") ||
    u.includes("d1psra62r9sci0.cloudfront.net")
  );
}

async function main() {
  const target = (process.argv[2] || "").trim().replace(/\/+$/, "");
  if (!target) {
    throw new Error(
      "Usage: node scripts/sync-razorpay-webhook.mjs <https://api…/api/webhooks/razorpay>",
    );
  }
  if (
    !target.startsWith("https://") ||
    !target.endsWith("/api/webhooks/razorpay")
  ) {
    throw new Error(
      `Refusing webhook URL (expected https://…/api/webhooks/razorpay): ${target}`,
    );
  }

  const { kid, secret, webhookSecret } = loadKeys();
  const payload = await razorpay("GET", "/webhooks?count=100", kid, secret);
  const items = Array.isArray(payload.items)
    ? payload.items
    : Array.isArray(payload)
      ? payload
      : [];
  let match = items.find((w) => isOurs(String(w.url || "")));
  if (!match && items.length) match = items[0];

  if (match && String(match.url || "").replace(/\/+$/, "") === target) {
    console.log(`Razorpay webhook already ${target} (${match.id})`);
    return;
  }

  const body = { url: target, events: EVENTS, active: true };
  if (match) {
    await razorpay("PUT", `/webhooks/${match.id}`, kid, secret, body);
    console.log(`Updated Razorpay webhook ${match.id} → ${target}`);
    return;
  }

  if (isPlaceholder(webhookSecret)) {
    throw new Error(
      `No existing Razorpay webhook and RAZORPAY_WEBHOOK_SECRET is missing — create one in the dashboard at ${target}`,
    );
  }
  const created = await razorpay("POST", "/webhooks", kid, secret, {
    ...body,
    secret: webhookSecret,
  });
  console.log(`Created Razorpay webhook ${created.id} → ${target}`);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
