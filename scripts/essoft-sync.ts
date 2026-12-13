import { storeRoster } from "./essoft-store";
import { sync } from "../src/lib/essoft";

sync(process.env, storeRoster).then(result => console.info(result)).catch(() => {
  console.error("ESSoft DC-05 sync stopped. Check approvals, source snapshot and database.");
  process.exitCode = 1;
});
