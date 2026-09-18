import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";

const [inAppPurchaseId, imagePath] = process.argv.slice(2);
if (!inAppPurchaseId || !imagePath) {
  throw new Error("Usage: node scripts/upload-apple-iap-review-screenshot.mjs <iap-id> <image-path>");
}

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
  if (!response.ok) throw new Error(`${init.method ?? "GET"} ${pathname} failed (${response.status}): ${body}`);
  return body ? JSON.parse(body) : null;
};

const bytes = await readFile(imagePath);
const fileSize = (await stat(imagePath)).size;
const fileName = path.basename(imagePath);
const reservation = await api("/v1/inAppPurchaseAppStoreReviewScreenshots", {
  method: "POST",
  body: JSON.stringify({
    data: {
      type: "inAppPurchaseAppStoreReviewScreenshots",
      attributes: { fileName, fileSize },
      relationships: {
        inAppPurchaseV2: {
          data: { type: "inAppPurchases", id: inAppPurchaseId },
        },
      },
    },
  }),
});

for (const operation of reservation.data.attributes.uploadOperations ?? []) {
  const headers = Object.fromEntries(operation.requestHeaders.map(({ name, value }) => [name, value]));
  const response = await fetch(operation.url, {
    method: operation.method,
    headers,
    body: bytes.subarray(operation.offset, operation.offset + operation.length),
  });
  if (!response.ok) throw new Error(`Apple asset upload failed (${response.status}): ${await response.text()}`);
}

const screenshotId = reservation.data.id;
const checksum = crypto.createHash("md5").update(bytes).digest("hex");
await api(`/v1/inAppPurchaseAppStoreReviewScreenshots/${screenshotId}`, {
  method: "PATCH",
  body: JSON.stringify({
    data: {
      type: "inAppPurchaseAppStoreReviewScreenshots",
      id: screenshotId,
      attributes: { uploaded: true, sourceFileChecksum: checksum },
    },
  }),
});

let state = "UPLOAD_COMPLETE";
for (let attempt = 0; attempt < 12; attempt += 1) {
  const current = await api(`/v1/inAppPurchaseAppStoreReviewScreenshots/${screenshotId}`);
  state = current.data.attributes.assetDeliveryState?.state ?? state;
  if (state === "COMPLETE") break;
  if (state === "FAILED") {
    throw new Error(`Apple screenshot processing failed: ${JSON.stringify(current.data.attributes.assetDeliveryState)}`);
  }
  await new Promise((resolve) => setTimeout(resolve, 2500));
}

console.log(`${inAppPurchaseId}: review screenshot ${state}`);
