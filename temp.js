import fs from "fs";
const data = JSON.parse(fs.readFileSync("catalog_dump.json", "utf8"));
for (let i = 0; i < 5; i++) {
  const d = data[i];
  console.log(`'${d.brand}' '${d.model}'`);
}
