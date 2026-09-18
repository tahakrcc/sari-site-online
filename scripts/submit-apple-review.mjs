import { execFileSync } from "node:child_process";
import crypto from "node:crypto";

const appId = "6804392168";
const appStoreVersionId = "05b7c9d5-9bc7-4e12-9057-69757898bea8";
const productIds = ["6804392123", "6804392456", "6804392221", "6804392512", "6812976219"];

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

const submissions = await api(`/v1/apps/${appId}/reviewSubmissions?limit=20`);
const submitted = submissions.data.find((item) =>
  ["WAITING_FOR_REVIEW", "IN_REVIEW"].includes(item.attributes.state),
);
if (submitted) {
  throw new Error(`Active review submission ${submitted.id} is still ${submitted.attributes.state}.`);
}

let draft = submissions.data.find((item) => item.attributes.state === "READY_FOR_REVIEW");
let createdFresh = false;
if (!draft) {
  const created = await api("/v1/reviewSubmissions", {
    method: "POST",
    body: JSON.stringify({
      data: {
        type: "reviewSubmissions",
        attributes: { platform: "IOS" },
        relationships: { app: { data: { type: "apps", id: appId } } },
      },
    }),
  });
  draft = created.data;
  createdFresh = true;
}
const reviewSubmissionId = draft.id;

const addItem = (relationship, type, id) =>
  api("/v1/reviewSubmissionItems", {
    method: "POST",
    body: JSON.stringify({
      data: {
        type: "reviewSubmissionItems",
        relationships: {
          reviewSubmission: {
            data: { type: "reviewSubmissions", id: reviewSubmissionId },
          },
          [relationship]: { data: { type, id } },
        },
      },
    }),
  });

const existingItems = await api(
  `/v1/reviewSubmissions/${reviewSubmissionId}/items?fields[reviewSubmissionItems]=appStoreVersion,inAppPurchaseVersion,state&limit=200`,
);
if (createdFresh) {
  await addItem("appStoreVersion", "appStoreVersions", appStoreVersionId);
}
for (const productId of productIds) {
  const versions = await api(`/v2/inAppPurchases/${productId}/versions?limit=200`);
  const version = versions.data[0];
  if (!version) throw new Error(`No in-app purchase version found for ${productId}`);
  if (!existingItems.data.some((item) => item.relationships?.inAppPurchaseVersion?.data?.id === version.id)) {
    await addItem("inAppPurchaseVersion", "inAppPurchaseVersions", version.id);
  }
}

await api(`/v1/reviewSubmissions/${reviewSubmissionId}`, {
  method: "PATCH",
  body: JSON.stringify({
    data: {
      type: "reviewSubmissions",
      id: reviewSubmissionId,
      attributes: { submitted: true },
    },
  }),
});

console.log(`Submitted App Store review ${reviewSubmissionId} with 6 items.`);
