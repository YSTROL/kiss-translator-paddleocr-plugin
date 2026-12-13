const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const repoRoot = path.join(__dirname, "..");
const manifestPath = path.join(repoRoot, "manifest.json");
const manifestBytes = fs.readFileSync(manifestPath);
const manifest = JSON.parse(manifestBytes.toString("utf8"));

test("manifest uses single-file declarative API 3 format without legacy scripts", () => {
  assert.equal(manifest.id, "paddleocr-ai-studio");
  assert.equal(manifest.apiVersion, 3);
  assert.match(manifest.version, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/);
  assert.ok(manifestBytes.length <= 2 * 1024 * 1024);
  assert.equal(fs.existsSync(path.join(repoRoot, "recognize-text.js")), false);
});

test("inline PNG icon is valid base64 and matches assets/logo.png", () => {
  assert.equal(typeof manifest.icon, "object");
  assert.equal(manifest.icon.mimeType, "image/png");
  assert.match(manifest.icon.data, /^[A-Za-z0-9+/=]+$/);

  const decoded = Buffer.from(manifest.icon.data, "base64");
  assert.deepEqual(
    [...decoded.subarray(0, 8)],
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  );
  const logoBytes = fs.readFileSync(path.join(repoRoot, "assets", "logo.png"));
  assert.deepEqual(decoded, logoBytes);
});

test("permissions declare AI Studio API, BOS storage origins, resultOrigin and originRewrite", () => {
  const { permissions } = manifest;
  assert.ok(permissions.network.includes("https://paddleocr.aistudio-app.com"));
  assert.ok(permissions.network.includes("https://paddleocr-store.bj.bcebos.com"));
  for (let i = 1; i <= 9; i += 1) {
    assert.ok(
      permissions.network.includes(`https://paddleocr-store-${i}.bj.bcebos.com`),
    );
  }
  assert.deepEqual(permissions.endpointFields, ["resultOrigin"]);
  assert.deepEqual(permissions.originRewrite, [
    "https://paddleocr.aistudio-app.com",
  ]);
});

test("paddleocr-v6 service declares built-in paddleocr-async-v2 protocol handler", () => {
  assert.equal(manifest.services.length, 1);
  const [service] = manifest.services;
  assert.equal(service.id, "paddleocr-v6");
  assert.equal(service.implementation.kind, "declarative");
  assert.equal(service.implementation.entry, undefined);

  const handler = service.implementation.rules.handlers.recognizeText;
  assert.equal(service.implementation.rules.format, "protocol");
  assert.equal(handler.protocol, "paddleocr-async-v2");
  assert.equal(handler.task, "recognizeText");
  assert.equal(handler.request.baseUrl, "https://paddleocr.aistudio-app.com");
  assert.deepEqual(handler.request.model, { $ref: "config.model" });
  assert.deepEqual(handler.request.auth, {
    type: "bearer",
    secret: { $secret: "apiKey" },
  });

  assert.deepEqual(service.capabilities.recognizeText, {
    handler: "recognizeText",
    inputModalities: ["image"],
    outputModes: ["complete"],
    coordinates: true,
  });
});

test("settings expose secret apiKey, optional resultOrigin, and PP-OCRv6 model", () => {
  const [service] = manifest.services;
  const byKey = new Map(service.settings.map((item) => [item.key, item]));

  assert.equal(byKey.get("apiKey").type, "password");
  assert.equal(byKey.get("apiKey").isSecret, true);
  assert.equal(byKey.get("apiKey").required, true);
  assert.equal(byKey.get("resultOrigin").type, "text");

  const model = byKey.get("model");
  assert.equal(service.modelField, "model");
  assert.equal(model.defaultValue, "PP-OCRv6");
  assert.equal(model.required, true);
  assert.ok(model.options.some((opt) => opt.value === "PP-OCRv6"));
});
