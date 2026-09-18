import { execFileSync } from "node:child_process";
import crypto from "node:crypto";

const products = [
  { id: "6804392123", productId: "com.sariaraba.app.coins75k", target: 19.9 },
  { id: "6804392456", productId: "com.sariaraba.app.coins160k", target: 39.9 },
  { id: "6804392221", productId: "com.sariaraba.app.coins425k", target: 99.9 },
  { id: "6804392512", productId: "com.sariaraba.app.coins900k", target: 199.9 },
];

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

for (const product of products) {
  const query = new URLSearchParams({
    "filter[territory]": "TUR",
    "fields[inAppPurchasePricePoints]": "customerPrice,proceeds,territory",
    limit: "8000",
  });
  const response = await api(`/v2/inAppPurchases/${product.id}/pricePoints?${query}`);
  const pricePoint = response.data.reduce((best, candidate) => {
    const candidateDelta = Math.abs(Number(candidate.attributes.customerPrice) - product.target);
    const bestDelta = Math.abs(Number(best.attributes.customerPrice) - product.target);
    return candidateDelta < bestDelta ? candidate : best;
  });
  const priceId = `\${price-${product.id}-${Date.now()}}`;
  await api("/v1/inAppPurchasePriceSchedules", {
    method: "POST",
    body: JSON.stringify({
      data: {
        type: "inAppPurchasePriceSchedules",
        relationships: {
          inAppPurchase: {
            data: { type: "inAppPurchases", id: product.id },
          },
          baseTerritory: {
            data: { type: "territories", id: "TUR" },
          },
          manualPrices: {
            data: [{ type: "inAppPurchasePrices", id: priceId }],
          },
        },
      },
      included: [
        {
          type: "inAppPurchasePrices",
          id: priceId,
          attributes: { startDate: null },
          relationships: {
            inAppPurchaseV2: {
              data: { type: "inAppPurchases", id: product.id },
            },
            inAppPurchasePricePoint: {
              data: { type: "inAppPurchasePricePoints", id: pricePoint.id },
            },
          },
        },
      ],
    }),
  });
  console.log(`${product.productId}: TRY ${pricePoint.attributes.customerPrice}`);
}
