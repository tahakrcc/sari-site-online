import { ConvexHttpClient } from "convex/browser";
const client = new ConvexHttpClient("http://127.0.0.1:3210");
client.query("adminPanel:listCatalogModels").then(console.log).catch(console.error);
