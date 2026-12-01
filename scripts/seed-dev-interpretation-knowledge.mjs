import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";
import {
  featureVector,
  FEATURES,
  knowledgeConfig,
  KNOWLEDGE_VERSION,
} from "../extensions/reviewed-reading/direct/interpretation-knowledge.mjs";

export async function seedDevKnowledge({ env = process.env, fetchImpl = fetch } = {}) {
  const config = knowledgeConfig(env);
  if (!config) {
    return { status: "disabled" };
  }
  const examples = JSON.parse(
    await readFile(
      new URL("../skills/qdrant/interpretation-examples.json", import.meta.url),
      "utf8",
    ),
  );
  if (
    !Array.isArray(examples) ||
    examples.length === 0 ||
    examples.length > 32 ||
    examples.some(
      (x) => !FEATURES.includes(x.condition) || typeof x.text !== "string" || x.text.length > 1800,
    )
  ) {
    throw new Error("Invalid authored examples");
  }
  const request = async (path, method = "GET", body) => {
    const r = await fetchImpl(`${config.url}/collections/${config.collection}${path}`, {
      method,
      redirect: "error",
      signal: AbortSignal.timeout(5000),
      headers: { "api-key": config.key, "content-type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (r.status === 404 && method === "GET") {
      return null;
    }
    if (!r.ok) {
      throw new Error(`Dev knowledge ${method} failed (${r.status})`);
    }
    return r.json();
  };
  const existing = await request("");
  if (!existing) {
    await request("", "PUT", { vectors: { size: FEATURES.length, distance: "Cosine" } });
  } else if (
    existing.result?.config?.params?.vectors?.size !== FEATURES.length ||
    existing.result?.config?.params?.vectors?.distance !== "Cosine"
  ) {
    throw new Error("Existing dev collection has incompatible vector configuration");
  }
  for (const field of ["version", "environment", "condition"]) {
    await request("/index?wait=true", "PUT", { field_name: field, field_schema: "keyword" });
  }
  const points = examples.map((example, index) => ({
    id: `d831be25-157e-4c66-92d9-${String(index + 1).padStart(12, "0")}`,
    vector: featureVector([example.condition]),
    payload: {
      ...example,
      version: KNOWLEDGE_VERSION,
      environment: "development",
      kind: "authored_interpretation_example",
      source: `AstroFriend authored examples/${KNOWLEDGE_VERSION}/${index + 1}`,
    },
  }));
  await request("/points?wait=true", "PUT", { points });
  const verified = await request("/points", "POST", {
    ids: points.map((x) => x.id),
    with_payload: true,
    with_vector: false,
  });
  if (
    verified.result?.length !== points.length ||
    verified.result.some(
      (x) => !isDeepStrictEqual(x.payload, points.find((point) => point.id === x.id)?.payload),
    ) ||
    new Set(verified.result.map((x) => x.id)).size !== points.length
  ) {
    throw new Error("Dev knowledge readback failed");
  }
  return {
    status: "verified",
    collection: config.collection,
    points: points.length,
    version: KNOWLEDGE_VERSION,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    console.log(JSON.stringify(await seedDevKnowledge()));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
