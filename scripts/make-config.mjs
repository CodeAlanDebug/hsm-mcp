// Generates wrangler.jsonc from wrangler.example.jsonc + environment values.
// Used by CI (GitHub Actions secrets) so account-specific ids and addresses
// never live in the repo. Fails loudly on any missing value.
import { readFileSync, writeFileSync } from "node:fs";

const PLACEHOLDERS = {
  "<your-cloudflare-account-id>": "CF_ACCOUNT_ID",
  "<kv-namespace-id>": "KV_NAMESPACE_ID",
  "<alerts@your-domain.tld>": "ALERT_FROM",
  "<your-verified-destination-email>": "ALERT_TO",
  "<mcp-subdomain.your-domain.tld>": "ROUTE_PATTERN",
};

let text = readFileSync("wrangler.example.jsonc", "utf8");
const missing = [];
for (const [placeholder, envName] of Object.entries(PLACEHOLDERS)) {
  const value = process.env[envName];
  if (!value) {
    missing.push(envName);
    continue;
  }
  text = text.replaceAll(placeholder, value);
}
if (missing.length > 0) {
  console.error(`make-config: missing env values: ${missing.join(", ")}`);
  process.exit(1);
}
writeFileSync("wrangler.jsonc", text);
console.log("make-config: wrangler.jsonc generated");
