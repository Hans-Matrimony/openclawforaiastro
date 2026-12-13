import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import manifest from "./india-settlement-shards/manifest.json" with { type: "json" };

// Read one small shard only after the curated lookup cannot resolve the place.
// Bounded LRU storage avoids eagerly loading half a million settlement records.
const maxBuckets = 8;
const settlementCache = new Map();

export function settlementRows(alias) {
  return shardRows(alias, "india-settlement-shards", manifest, settlementCache, 512 * 1024);
}

export function shardRows(alias, directory, proofManifest, cache, expandedLimit) {
  if (!alias || alias.length > 200) return [];
  const bucket = createHash("sha256").update(alias).digest("hex").slice(0, 2);
  const proof = proofManifest.buckets[bucket];
  if (!proof || proof.expanded_bytes > expandedLimit) return [];
  let entries = cache.get(bucket);
  if (entries) {
    cache.delete(bucket);
    cache.set(bucket, entries);
  } else {
    try {
      const packed = readFileSync(new URL(`./${directory}/${bucket}.json.gz`, import.meta.url));
      if (packed.length !== proof.bytes || createHash("sha256").update(packed).digest("hex") !== proof.sha256) return [];
      const data = gunzipSync(packed, { maxOutputLength: expandedLimit });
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
