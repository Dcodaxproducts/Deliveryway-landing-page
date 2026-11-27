import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";

import { resolveLocalizedApiError, withLocaleHeaders } from "../src/lib/localized-api.ts";
test("sets the selected German locale on API requests", () => {
  const headers = withLocaleHeaders("de", { "Content-Type": "application/json" });
  assert.equal(headers.get("Accept-Language"), "de");
  assert.equal(headers.get("Content-Type"), "application/json");
});

test("prefers stable localized API codes and never exposes raw English", () => {
  const localized = resolveLocalizedApiError(
    { error: { code: "PACKAGE_LIMIT_REACHED", message: "Package limit reached", params: { limit: 3 } } },
    "Das Paket konnte nicht geladen werden.",
    { PACKAGE_LIMIT_REACHED: (params) => "Sie können höchstens " + String(params.limit) + " Pakete auswählen." },
  );
  const fallback = resolveLocalizedApiError(
    { message: "Unable to load package plans" },
    "Die Pakete konnten nicht geladen werden.",
  );
  assert.equal(localized, "Sie können höchstens 3 Pakete auswählen.");
  assert.equal(fallback, "Die Pakete konnten nicht geladen werden.");
});

test("AST scanner rejects non-toast state and error fallbacks", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "landing-i18n-scanner-"));
  const fixture = path.join(directory, "fixture.tsx");
  try {
    await writeFile(
      fixture,
      'setPackagePlansError("Unable to load package plans");\nthrow new Error("English API fallback");\n',
      "utf8",
    );
    const result = spawnSync(process.execPath, ["scripts/check-i18n-messages.mjs"], {
      cwd: process.cwd(),
      encoding: "utf8",
      env: { ...process.env, I18N_SCAN_EXTRA_FILE: fixture },
    });
    const output = String(result.stdout) + "\n" + String(result.stderr);
    assert.notEqual(result.status, 0);
    assert.match(output, /Unable to load package plans/);
    assert.match(output, /English API fallback/);
  } finally {
    await rm(directory, { force: true, recursive: true });
  }
});
