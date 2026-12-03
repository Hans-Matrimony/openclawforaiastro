import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import manifest from "./india-settlement-shards/manifest.json" with { type: "json" };

// Read one small shard only after the curated lookup cannot resolve the place.
// Bounded LRU storage avoids eagerly loading half a million settlement records.
const cache = new Map();
const maxBuckets = 8;
export function settlementRows(alias) {
  if (!alias || alias.length > 200) return [];
  const bucket = createHash("sha256").update(alias).digest("hex").slice(0, 2);
  const proof = manifest.buckets[bucket];
  if (!proof || proof.expanded_bytes > 512 * 1024) return [];
  let entries = cache.get(bucket);
  if (entries) {
    cache.delete(bucket);
    cache.set(bucket, entries);
  } else {
    try {
      const packed = readFileSync(new URL(`./india-settlement-shards/${bucket}.json.gz`, import.meta.url));
      if (packed.length !== proof.bytes || createHash("sha256").update(packed).digest("hex") !== proof.sha256) return [];
      const data = gunzipSync(packed, { maxOutputLength: 512 * 1024 });
      if (data.length !== proof.expanded_bytes) return [];
      entries = JSON.parse(data);
      cache.set(bucket, entries);
      if (cache.size > maxBuckets) cache.delete(cache.keys().next().value);
    } catch {
      // Missing/corrupt geography must remain unresolved, never a guessed city.
      return [];
    }
  }
  return Object.hasOwn(entries, alias) ? entries[alias] : [];
}
