import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const path = resolve("dist/server/wrangler.json");
const config = JSON.parse(readFileSync(path, "utf8"));
config.triggers = {
  crons: ["0 12 * * *", "*/5 * * * *"],
};
writeFileSync(path, `${JSON.stringify(config, null, 2)}\n`);
