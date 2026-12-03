import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { gunzipSync, gzipSync } from "node:zlib";
import {
  geocode,
  get_horoscope_predictions,
} from "../extensions/reviewed-reading/direct/assets/dev-v2/engine.mjs";
import { indiaPlace } from "../extensions/reviewed-reading/direct/assets/dev-v2/india-place-lookup.mjs";
import { settlementRows } from "../extensions/reviewed-reading/direct/assets/dev-v2/india-settlement-fallback.mjs";
const assets = new URL("../extensions/reviewed-reading/direct/assets/dev-v2/", import.meta.url);

void test("missing, damaged and oversized shards stay unresolved without throwing", async () => {
  for (const mode of ["valid", "missing", "damaged", "oversized"]) {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "settlement-loader-test-"));
    try {
      const shards = path.join(directory, "india-settlement-shards");
      fs.mkdirSync(shards);
      const alias = "synthetic village";
      const bucket = createHash("sha256").update(alias).digest("hex").slice(0, 2);
      const row = [1, "Synthetic village", 20, 70, "State", "District", [alias]];
      const data = Buffer.from(JSON.stringify({ [alias]: [row] }));
      const packed = gzipSync(data);
      fs.writeFileSync(
        path.join(shards, "manifest.json"),
        JSON.stringify({
          buckets: {
            [bucket]: {
              bytes: packed.length,
              expanded_bytes: mode === "oversized" ? 1024 * 1024 : data.length,
              sha256: createHash("sha256").update(packed).digest("hex"),
            },
          },
        }),
      );
      if (mode !== "missing") {
        fs.writeFileSync(
          path.join(shards, bucket + ".json.gz"),
          mode === "damaged" ? Buffer.alloc(packed.length) : packed,
        );
      }
      const modulePath = path.join(directory, "loader.mjs");
      fs.copyFileSync(new URL("india-settlement-fallback.mjs", assets), modulePath);
      const loader = await import(pathToFileURL(modulePath));
      assert.deepEqual(loader.settlementRows(alias), mode === "valid" ? [row] : []);
    } finally {
      assert.ok(path.basename(directory).startsWith("settlement-loader-test-"));
      fs.rmSync(directory, { recursive: true, force: true });
    }
  }
});

void test("small settlements use source points and supplied region, not a nearby city", () => {
  for (const [query, latitude, longitude] of [
    ["Kheriya Dausa Rajasthan", 26.95897, 76.94305],
    ["Bargaon Saharsa Bihar", 25.7285, 86.81883],
    ["Ghoti Chhindwara Madhya Pradesh", 21.63792, 78.87883],
    ["Rathipur Betul Madhya Pradesh", 21.94392, 77.96607],
  ]) {
    const point = indiaPlace(query);
    assert.equal(point?.latitude, latitude);
    assert.equal(point?.longitude, longitude);
    assert.equal(point?.tzOffset, "+05:30");
    assert.deepEqual(geocode(query), point);
  }
  assert.equal(indiaPlace("Kheriya Dausa Bihar"), null);
  assert.equal(indiaPlace("Kheriya Dausa Rajasthan Nepal"), null);
  assert.equal(indiaPlace("Fictional Missing Village Dausa Rajasthan"), undefined);
});

void test("a newly covered village completes the actual local chart calculation", () => {
  const chart = get_horoscope_predictions({
    birth_date: "05/06/1995",
    birth_time: "21:15",
    location_name: "Kheriya Dausa Rajasthan",
  });
  assert.ok(chart);
  assert.doesNotMatch(JSON.stringify(chart), /birthplace_unresolved|NaN/);
  assert.equal(geocode("Kheriya Dausa Bihar"), null);
});

void test("same-district namesakes remain unresolved and known cities remain stable", () => {
  assert.equal(indiaPlace("Jogpur Mainpuri Uttar Pradesh"), null);
  assert.equal(indiaPlace("Rampur"), null);
  assert.equal(indiaPlace("Jamshedpur India")?.latitude, 22.80278);
  assert.equal(indiaPlace("Moujpur Delhi")?.latitude, 28.69032);
  assert.equal(indiaPlace("Arai Baglan Nashik")?.latitude, 20.56047);
  assert.deepEqual(settlementRows("__proto__"), []);
  assert.deepEqual(settlementRows("a".repeat(201)), []);
});

void test("every packaged shard has a matching hash and excludes curated identifiers", () => {
  const manifest = JSON.parse(
    fs.readFileSync(new URL("india-settlement-shards/manifest.json", assets)),
  );
  const existing = new Set(
    [
      "india-places.json",
      "india-admin-centre-places.json",
      "india-supplemental-places.json",
    ].flatMap((name) => JSON.parse(fs.readFileSync(new URL(name, assets))).map((row) => row[0])),
  );
  const ids = new Set();
  assert.equal(Object.keys(manifest.buckets).length, 256);
  for (const [bucket, proof] of Object.entries(manifest.buckets)) {
    const packed = fs.readFileSync(new URL(`india-settlement-shards/${bucket}.json.gz`, assets));
    assert.equal(createHash("sha256").update(packed).digest("hex"), proof.sha256);
    assert.equal(packed.length, proof.bytes);
    const data = gunzipSync(packed, { maxOutputLength: 512 * 1024 });
    assert.equal(data.length, proof.expanded_bytes);
    for (const [alias, rows] of Object.entries(JSON.parse(data))) {
      assert.equal(createHash("sha256").update(alias).digest("hex").slice(0, 2), bucket);
      assert.equal(new Set(rows.map((row) => row[0])).size, rows.length);
      for (const row of rows) {
        assert.ok(!existing.has(row[0]));
        assert.ok(Number.isFinite(row[2]) && Number.isFinite(row[3]));
        ids.add(row[0]);
      }
    }
  }
  assert.equal(ids.size, manifest.records);
  assert.equal(manifest.administrative_centroids_used, 0);
});
