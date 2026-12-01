import { cpSync, mkdirSync } from "node:fs";
import path from "node:path";

const destination = path.resolve("public/assets");
mkdirSync(destination, { recursive: true });
cpSync("node_modules/govuk-frontend/dist/govuk/assets", destination, {
  recursive: true,
});
cpSync(
  "node_modules/@ministryofjustice/frontend/moj/assets/images",
  path.join(destination, "images"),
  { recursive: true },
);
