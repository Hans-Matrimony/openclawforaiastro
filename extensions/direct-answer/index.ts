import type { OpenClawPluginApi } from "openclaw/plugin-sdk";
import { createDirectHandler } from "../reviewed-reading/direct-route.mjs";
import { createProactiveHandler } from "../reviewed-reading/proactive-route.mjs";
import { createProfileExtractionHandler } from "../reviewed-reading/profile-extraction.mjs";
import { createReplyLanguageRepairHandler } from "../reviewed-reading/reply-language-repair.mjs";
export default {
  id: "direct-answer",
  register(api: OpenClawPluginApi) {
    api.registerHttpRoute({
      path: "/astrofriend/proactive-followup",
      auth: "gateway",
      match: "exact",
      handler: createProactiveHandler(),
    });
    api.registerHttpRoute({
      path: "/astrofriend/reply-language-repair",
      auth: "gateway",
      match: "exact",
      handler: createReplyLanguageRepairHandler(),
    });
    api.registerHttpRoute({
      path: "/astrofriend/direct-answer",
      auth: "gateway",
      match: "exact",
      handler: createDirectHandler(),
    });
    api.registerHttpRoute({
      path: "/astrofriend/profile-extract",
      auth: "gateway",
      match: "exact",
      handler: createProfileExtractionHandler(),
    });
  },
};
