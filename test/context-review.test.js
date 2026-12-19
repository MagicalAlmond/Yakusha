import test from "node:test";
import assert from "node:assert/strict";
import { reviewContext } from "../src/pipeline/context-review.js";

test("context review groups untranslated and glossary drift offline", () => {
  const result = reviewContext({
    "アリス": { text:"莉娜", contexts:["Actors.json:name"] },
    "アリスが来た": { text:"アリスが来た", contexts:["Map001:2"] },
  }, [{source:"アリス", target:"莉娜"}]);
  assert.ok(result.counts.untranslated >= 1);
  assert.ok(result.counts.glossaryMissing >= 1);
});
