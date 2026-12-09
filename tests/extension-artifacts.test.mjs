import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { TextEncoder, TextDecoder } from "node:util";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const manifestPath = join(ROOT, "extension", "manifest.json");
const globalBundlePath = join(ROOT, "extension", "lib", "deeplink-global.js");

describe("extension manifest", () => {
  it("content_scripts do not use unsupported type field", () => {
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    for (const entry of manifest.content_scripts ?? []) {
      assert.equal("type" in entry, false);
    }
  });

  it("content_scripts load deeplink-global before content.js", () => {
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    const js = manifest.content_scripts[0].js;
    assert.deepEqual(js, ["lib/deeplink-global.js", "content.js"]);
  });
});

describe("deeplink-global bundle", () => {
  it("exposes TQSDeepLink on globalThis with core API", () => {
    assert.equal(
      existsSync(globalBundlePath),
      true,
      "run npm run build to generate extension/lib/deeplink-global.js",
    );
    const code = readFileSync(globalBundlePath, "utf8");
    const sandbox = { globalThis: {}, TextEncoder, TextDecoder };
    sandbox.globalThis = sandbox;
    vm.runInNewContext(code, sandbox);
    const api = sandbox.globalThis.TQSDeepLink;
    assert.ok(api);
    assert.equal(api.DEFAULT_BOT, "cqbot");
    assert.equal(typeof api.buildSearchLink, "function");
    assert.equal(typeof api.normalizeKeyword, "function");
    const link = api.buildSearchLink("test", {
      emptySource: "gh_ext",
      botUsername: "cqbot",
      useDesktopScheme: false,
    });
    assert.match(link.url, /start=kw_/);
  });
});