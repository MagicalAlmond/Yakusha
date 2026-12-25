import { parentPort, workerData } from "node:worker_threads";
import { createChineseCopy, previewMigration, applyMigration } from "../src/engines/migration.js";

const {action,source,target,exe,token,paths} = workerData;
switch (action) {
  case "create": parentPort.postMessage(createChineseCopy(source,target,exe)); break;
  case "preview": parentPort.postMessage(previewMigration(source,target)); break;
  case "apply": parentPort.postMessage(applyMigration(source,target,token,paths)); break;
  default: throw new Error("Unknown migration action.");
}
