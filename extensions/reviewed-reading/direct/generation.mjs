import { directReleaseEnabled } from "./release.mjs";
import { SOURCE_CONFIG } from "./source-contract.mjs";

export function generationSettings(env = process.env) {
  const pilotQwen =
    ["pilot", "production"].includes(env.ASTROFRIEND_DIRECT_MODE) &&
    directReleaseEnabled(env) &&
    (env.VEDASTRO_DIRECT_MODEL || SOURCE_CONFIG.model) === SOURCE_CONFIG.model;
  const pilotProviders = {
    order: ["parasail/fp8", "deepinfra/fp8"],
    only: ["parasail", "deepinfra"],
    allow_fallbacks: true,
    max_price: {
      prompt: 0.15,
      completion:
        (env.VEDASTRO_DIRECT_MODEL || SOURCE_CONFIG.model) === "qwen/qwen3-next-80b-a3b-instruct"
          ? 1.1
          : 1.5,
    },
  };
  const mode = env.VEDASTRO_DIRECT_GENERATION_MODE || "stable";
  if (mode === "direct-failover") {
    if (env.ASTROFRIEND_DEV_MODEL_FAILOVER !== "1" || env.VEDASTRO_DIRECT_ENVIRONMENT !== "development") {
      throw new Error("Direct failover generation is development-only");
    }
    return { temperature: 0, top_p: 1 };
  }
  if (mode === "source") {
    // Keep the source sampling settings. Pinning is opt-in so both comparison
    // runners can use the same endpoint without changing companion routing.
    const endpoint = env.VEDASTRO_DIRECT_SOURCE_PROVIDER || "";
    if (endpoint && !/^[a-z0-9][a-z0-9_/-]*$/.test(endpoint)) {
      throw new Error("Invalid source provider endpoint");
    }
    return {
      temperature: 0.7,
      provider: {
        require_parameters: true,
        ...(endpoint
          ? {
              only: [endpoint],
              order: [endpoint],
              allow_fallbacks: false,
              max_price: {
                prompt: 0.15,
                completion:
                  (env.VEDASTRO_DIRECT_MODEL || SOURCE_CONFIG.model) ===
                  "qwen/qwen3-next-80b-a3b-instruct"
                    ? 1.1
                    : 1.5,
              },
            }
          : pilotQwen
            ? pilotProviders
            : {}),
      },
    };
  }
  if (mode !== "stable") {
    throw new Error("Unknown direct generation mode");
  }
  const model = env.VEDASTRO_DIRECT_MODEL || SOURCE_CONFIG.model;
  const endpoint =
    env.VEDASTRO_DIRECT_PROVIDER || (model === SOURCE_CONFIG.model ? "parasail/fp8" : "");
  const fallback = env.VEDASTRO_DIRECT_FALLBACK_PROVIDER || "";
  const seed = Number(env.VEDASTRO_DIRECT_SEED ?? 42);
  if (
    !endpoint ||
    !/^[a-z0-9][a-z0-9_/-]*$/.test(endpoint) ||
    (fallback && (!/^[a-z0-9][a-z0-9_/-]*$/.test(fallback) || fallback === endpoint)) ||
    !Number.isSafeInteger(seed) ||
    seed < 0 ||
    seed > 2147483647
  ) {
    throw new Error("Stable generation requires a seed-capable endpoint and valid seed");
  }
  return {
    temperature: 0,
    top_k: 1,
    top_p: 1,
    seed,
    provider: {
      require_parameters: true,
      order: fallback ? [endpoint, fallback] : [endpoint],
      only: fallback ? [endpoint, fallback] : [endpoint],
      allow_fallbacks: Boolean(fallback),
      // A configured backup must not silently increase the dev comparison price ceiling.
      ...(fallback
        ? {
            max_price: {
              prompt: 0.15,
              completion:
                (env.VEDASTRO_DIRECT_MODEL || SOURCE_CONFIG.model) ===
                "qwen/qwen3-next-80b-a3b-instruct"
                  ? 1.1
                  : 1.5,
            },
          }
        : {}),
      ...(pilotQwen && !env.VEDASTRO_DIRECT_PROVIDER && !fallback ? pilotProviders : {}),
    },
  };
}
