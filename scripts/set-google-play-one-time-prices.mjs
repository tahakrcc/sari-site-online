import { execFileSync } from "node:child_process";
import crypto from "node:crypto";

const packageName = "com.sariaraba.app";
const desiredTryPrices = new Map([
  ["com.sariaraba.app.coins75k", 19.9],
  ["com.sariaraba.app.coins160k", 39.9],
  ["com.sariaraba.app.coins425k", 99.9],
  ["com.sariaraba.app.coins900k", 199.9],
  ["com.sariaraba.app.coins2m", 399.9],
]);

const serviceAccount = JSON.parse(
  execFileSync("npx", ["convex", "env", "get", "GOOGLE_PLAY_SERVICE_ACCOUNT_JSON", "--prod"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim(),
);

const encode = (value) =>
  Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");
const now = Math.floor(Date.now() / 1000);
const unsigned = `${encode({ alg: "RS256", typ: "JWT" })}.${encode({
  iss: serviceAccount.client_email,
  scope: "https://www.googleapis.com/auth/androidpublisher",
  aud: serviceAccount.token_uri,
  iat: now,
  exp: now + 3600,
})}`;
const signature = crypto.sign("RSA-SHA256", Buffer.from(unsigned), serviceAccount.private_key);

const tokenResponse = await fetch(serviceAccount.token_uri, {
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
    assertion: `${unsigned}.${signature.toString("base64url")}`,
  }),
});
if (!tokenResponse.ok) throw new Error(`OAuth failed (${tokenResponse.status})`);
const { access_token: accessToken } = await tokenResponse.json();

const api = async (path, init = {}) => {
  const response = await fetch(`https://androidpublisher.googleapis.com${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${accessToken}`,
      "content-type": "application/json",
      ...init.headers,
    },
  });
  if (!response.ok) throw new Error(`${init.method ?? "GET"} ${path} failed (${response.status}): ${await response.text()}`);
  return response.json();
};

const money = (currencyCode, amount) => {
  const nanosTotal = Math.round(amount * 1_000_000_000);
  const units = Math.trunc(nanosTotal / 1_000_000_000);
  const nanos = nanosTotal - units * 1_000_000_000;
  return {
    currencyCode,
    ...(units !== 0 ? { units: String(units) } : {}),
    ...(nanos !== 0 ? { nanos } : {}),
  };
};

const moneyValue = (value) => Number(value?.units ?? 0) + Number(value?.nanos ?? 0) / 1_000_000_000;
const productsResponse = await api(
  `/androidpublisher/v3/applications/${packageName}/oneTimeProducts?pageSize=1000`,
);
const products = productsResponse.oneTimeProducts ?? [];
const requests = [];

for (const [productId, desiredTryPrice] of desiredTryPrices) {
  const product = products.find((item) => item.productId === productId);
  if (!product) throw new Error(`Missing Google Play product: ${productId}`);
  const option = product.purchaseOptions?.find((item) => item.purchaseOptionId === "standard");
  if (!option) throw new Error(`Missing standard purchase option: ${productId}`);
  const currentTry = option.regionalPricingAndAvailabilityConfigs?.find((item) => item.regionCode === "TR")?.price;
  if (Math.abs(moneyValue(currentTry) - desiredTryPrice) < 0.001) {
    console.log(`${productId}: already TRY ${desiredTryPrice.toFixed(2)}`);
    continue;
  }

  // Google expects the source price before Turkish VAT; regional results are tax-inclusive.
  const converted = await api(
    `/androidpublisher/v3/applications/${packageName}/pricing:convertRegionPrices`,
    {
      method: "POST",
      body: JSON.stringify({ price: money("TRY", desiredTryPrice / 1.2) }),
    },
  );
  const regionalPricingAndAvailabilityConfigs = Object.values(converted.convertedRegionPrices).map(
    ({ regionCode, price }) => ({ regionCode, price, availability: "AVAILABLE" }),
  );
  const tr = regionalPricingAndAvailabilityConfigs.find((item) => item.regionCode === "TR");
  if (!tr) throw new Error("Google conversion did not return Turkey pricing");
  tr.price = money("TRY", desiredTryPrice);

  const { state: _state, ...writableOption } = option;
  requests.push({
    oneTimeProduct: {
      packageName,
      productId,
      purchaseOptions: [
        {
          ...writableOption,
          regionalPricingAndAvailabilityConfigs,
          newRegionsConfig: {
            usdPrice: converted.convertedOtherRegionsPrice.usdPrice,
            eurPrice: converted.convertedOtherRegionsPrice.eurPrice,
            availability: "AVAILABLE",
          },
        },
      ],
    },
    updateMask: "purchaseOptions",
    regionsVersion: converted.regionVersion,
  });
}

if (requests.length > 0) {
  const result = await api(
    `/androidpublisher/v3/applications/${packageName}/oneTimeProducts:batchUpdate`,
    { method: "POST", body: JSON.stringify({ requests }) },
  );
  for (const product of result.oneTimeProducts ?? []) {
    const option = product.purchaseOptions?.find((item) => item.purchaseOptionId === "standard");
    const tr = option?.regionalPricingAndAvailabilityConfigs?.find((item) => item.regionCode === "TR");
    console.log(`${product.productId}: updated to TRY ${moneyValue(tr?.price).toFixed(2)}`);
  }
}
