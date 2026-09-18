import { execFileSync } from "node:child_process";
import crypto from "node:crypto";

const appId = "6804392168";
const versionString = "1.0.2";
const buildId = "2bc6abbf-9118-4da6-a9da-23e9cf478a42";

const convexEnv = (name) =>
  execFileSync("npx", ["convex", "env", "get", name, "--prod"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();

const issuerId = convexEnv("APPLE_IAP_ISSUER_ID");
const keyId = convexEnv("APPLE_IAP_KEY_ID");
const privateKey = convexEnv("APPLE_IAP_PRIVATE_KEY").replaceAll("\\n", "\n");
const encode = (value) =>
  Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");
const now = Math.floor(Date.now() / 1000);
const unsigned = `${encode({ alg: "ES256", kid: keyId, typ: "JWT" })}.${encode({
  iss: issuerId,
  iat: now,
  exp: now + 19 * 60,
  aud: "appstoreconnect-v1",
})}`;
const signature = crypto.sign("sha256", Buffer.from(unsigned), {
  key: privateKey,
  dsaEncoding: "ieee-p1363",
});
const token = `${unsigned}.${signature.toString("base64url")}`;

const api = async (pathname, init = {}) => {
  const response = await fetch(`https://api.appstoreconnect.apple.com${pathname}`, {
    ...init,
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      ...init.headers,
    },
  });
  const body = await response.text();
  if (!response.ok) {
    throw new Error(`${init.method ?? "GET"} ${pathname} failed (${response.status}): ${body}`);
  }
  return body ? JSON.parse(body) : null;
};

const query = new URLSearchParams({
  "filter[versionString]": versionString,
  "filter[platform]": "IOS",
  limit: "10",
});
const versions = await api(`/v1/apps/${appId}/appStoreVersions?${query}`);
const version = versions.data.find((item) => item.attributes.versionString === versionString);
if (!version) throw new Error(`App Store version ${versionString} not found`);

await api(`/v1/appStoreVersions/${version.id}/relationships/build`, {
  method: "PATCH",
  body: JSON.stringify({ data: { type: "builds", id: buildId } }),
});

console.log(`Attached iOS build 42 to App Store version ${versionString} (${version.id}).`);
