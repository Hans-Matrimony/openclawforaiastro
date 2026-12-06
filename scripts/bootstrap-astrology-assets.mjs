import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { migrateAstrologyInstructions } from "./migrate-astrology-instructions.mjs";

// This asset list copies release-managed code and guides, never memories,
// sessions, caches, credentials or persona files. The separate migration below
// updates only explicitly reviewed persona revisions, preserving customized files.
export const ASTROLOGY_ASSETS = [
  ...["workspace-provider-selector", "workspace-provider-renderer"].flatMap((workspace) => [
    `${workspace}/AGENTS.md`,
    `${workspace}/.pi/extensions/astrofriend-budget.ts`,
  ]),
  ...[
    "calculate.py",
    "reading.py",
    "prediction_assessment.py",
    "period_rules.py",
    "period_rules.json",
    "outcome_language.py",
    "topic_wording.py",
    "render_outcome_reading.py",
    "reading_provider.py",
    "timing_context.py",
    "period_ratings.json",
    "reading_language.py",
    "render_reading.py",
    "advanced_facts.py",
    "natal_cache.py",
    "vimshottari.py",
    "draw_kundli_traditional.py",
    "cities_india.json",
    "SKILL.md",
    "VEDASTRO-MIT.txt",
  ].map((name) => `skills/kundli/${name}`),
  ...[
    "vedastro_client.py",
    "natal_client.py",
    "engine_profile.py",
    "summary_client.py",
    "SKILL.md",
  ].map((name) => `skills/vedastro/${name}`),
  ...[
    "calculate.py",
    "daily_provider.py",
    "daily_wording.py",
    "daily_localization.py",
    "vedha_geometry.py",
    "scheduler.py",
    "vedic_rules.json",
    "SKILL.md",
  ].map((name) => `skills/horoscope/${name}`),
  "skills/qdrant/qdrant_client.py",
  ...["logger_client.py", "fetch_history.py", "service_auth.py"].map(
    (name) => `skills/mongo_logger/${name}`,
  ),
  ...["KUNDLI_RESPONSE.md", "WORKFLOW.md", "GUARDRAILS.md", "TOOLS.md", "TOOL_REFERENCE.md"].map(
    (name) => `workspace-astrologer/${name}`,
  ),
  ".pi/prompts/astrologer.md",
  ...["transport.mjs", "runtime.mjs", "pi-extension.mjs", "provider-envelope.mjs"].map(
    (name) => `runtime/inference-budget/${name}`,
  ),
  ...["workspace-astrologer", "workspace-reply-repair", "workspace-astrologer-preview"].map(
    (workspace) => `${workspace}/.pi/extensions/astrofriend-budget.ts`,
  ),
];

export function bootstrapAstrologyAssets(appDir, stateDir) {
  const sourceRoot = path.join(appDir, "bootstrap");
  // Validate all inputs before replacing any file. A partial image is an error.
  for (const relative of ASTROLOGY_ASSETS) {
    if (!fs.statSync(path.join(sourceRoot, relative)).isFile()) {
      throw new Error(`Missing bundled astrology asset: ${relative}`);
    }
  }
  for (const relative of ASTROLOGY_ASSETS) {
    const source = path.join(sourceRoot, relative);
    const target = path.join(stateDir, relative);
    // Compose can mount checked-out skills read-only. Matching release code
    // needs no write; stale or missing assets must still fail closed on EROFS.
    if (fs.existsSync(target) && fs.readFileSync(source).equals(fs.readFileSync(target))) {
      continue;
    }
    fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
    const temporary = `${target}.release-${process.pid}`;
    try {
      fs.copyFileSync(source, temporary);
      fs.chmodSync(temporary, 0o600);
      fs.renameSync(temporary, target);
    } finally {
      if (fs.existsSync(temporary)) {
        fs.unlinkSync(temporary);
      }
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const appDir = process.env.OPENCLAW_APP_DIR || "/app";
  const stateDir = process.env.OPENCLAW_STATE_DIR || "/app/.openclaw";
  bootstrapAstrologyAssets(appDir, stateDir);
  const migrations = migrateAstrologyInstructions(appDir, stateDir);
  console.log(`[astrology-instruction-migration] ${JSON.stringify(migrations)}`);
}
