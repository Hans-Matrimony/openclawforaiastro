# Development interpretation retrieval

## Current corpus and retrieval, 1 December 2026

The dev corpus now contains **29 original editorial passages**, expanded from 14. There are four passages each for supportive evidence, pressure, weak-house support, adverse natal conditions, inactive periods, mixed evidence and no selected timing window, plus one missing-data explanation. These are authored interpretation examples, not a comprehensive astrology textbook, classical quotations or independently validated predictive rules.

The additions cover direct positive and difficult wording, emotion-sensitive explanations, house versus planet strength, natal versus period/transit evidence, distinct adverse conditions, dasha boundaries versus event windows, topic/person separation, ordinary follow-up continuity and partial answers when no interval was selected. Natural uncertainty stays in the main sentence instead of repetitive guarantee warnings. Emotional support follows the user's stated feeling and requested tone; examples do not establish other people's choices or legal outcomes.

An audit found that a mixed six-condition calculation retrieved only support and pressure: equal cosine scores and the old four-candidate limit hid the other applicable conditions. The lookup now fetches at most 32 candidates per existing feature signature and selects at most eight passages, including each available condition before a second example of one condition. The 1.8-second shared deadline, original calculation facts, no-personal-data queries, dev-only filter and no-extra-model-call design are preserved. The seeder caps this collection at 32 examples and verifies exact payloads and unique IDs after ingestion. Updating knowledge remains an explicit operation; ordinary chat never seeds the corpus.

The missing-data passage is stored guidance; failed or absent calculations do not automatically trigger successful-chart enrichment. Corpus entries cannot add missing dates, positions, a person or a new calculation capability. Unknown questions still depend on the engine's available tools.

Technical background for calculation settings is the [Swiss Ephemeris programming manual](https://www.astro.com/swisseph/swephprg.pdf). This source documents astronomical interfaces and settings, not the truth of event predictions. Retrieval isolation uses [Qdrant payload filters](https://qdrant.tech/documentation/search/filtering/). No external book text was copied into the collection.

The notes below describe earlier implementation and verification stages. For the current deployment and verification receipt, see the dev release record for this update.

The development calculation adapter now uses the main open-calculation flow from f58da52da. It runs the existing Swiss Ephemeris calculation first, retrieves matching explanatory examples from Qdrant, then passes both to the same answer writer and factual review used by main. Ordinary conversation remains on its existing path. Production cannot enable this integration: it requires `VEDASTRO_DIRECT_ENVIRONMENT=development` and an explicitly named `dev_` collection.

Configuration:

- `ASTROFRIEND_DEV_INTERPRETATION_RAG=1`
- `ASTROFRIEND_DEV_INTERPRETATION_COLLECTION=dev_interpretation_examples_v1`
- Existing development `QDRANT_URL` and `QDRANT_API_KEY`
- Run `node scripts/seed-dev-interpretation-knowledge.mjs` once with the verified dev configuration for idempotent seeding and readback. Normal requests and startup do not write knowledge.

The initial corpus contains 12 original editorial examples, including adverse natal conditions, weak support, period inactivity, emotional support and mixed evidence. They are explicitly **authored examples**, not quotations from classical texts or independently validated predictive rules. Sources and version tags remain attached to retrieved passages. No fabricated classical attribution is added.

This small corpus uses eight deterministic feature dimensions, derived only from calculated signals, rather than sending user text to a paid embedding API. Qdrant cosine search is constrained by exact condition, version and environment filters. It is a calculated-feature retrieval experiment, not general semantic search over astrology books. Repeated feature signatures share one request; all requests share a 1.8-second deadline. No user identity, birth data or history is included in retrieval queries or stored in the corpus.

Calculation facts and timing outputs remain authoritative. Examples cannot supply a new date, planet, identity or verdict. Positive and adverse factors remain attached to their original topic. A missing window is not a negative prediction. Missing calculations are not adverse chart conditions. A Qdrant outage returns the successful chart with an unavailable knowledge status, rather than converting it into a calculation failure.

The answer model remains unchanged for this experiment. Live answer-quality comparison and any Qwen 235B model switch are separate verification steps. The existing dev branch has different runtime and calculation behavior from main; this change does not claim feature parity with production or replace its independent changes.

The older dev rewrite experiment failed its live quality gate. The active integration now lives in `open-calculation-adapter.mjs`: natal-factor and event-timing results carry `interpretation_knowledge` into the main writer and its existing factual review. The extra interpretation rewrite is not called by this flow. Enable `ASTROFRIEND_OPEN_CALCULATION_FLOW=1` with the dev retrieval flags only after live verification. Existing memory, subject binding, authentication, tool budgets and bubble handling remain in the main flow. The main deployment and its follow-up instructions are unchanged.

Offline integration checks verify retrieval before writing, evidence reaching factual review, no extra model call, and successful calculation preservation during retrieval failure. Main-flow tests were imported with their fixtures. Dev Docker packaging and the dev-only failover configuration remain intact. Live replies for this new composition have not yet been evaluated; the earlier live results belong to the retired dev flow.

Research references:

- [Qdrant filtering](https://qdrant.tech/documentation/search/filtering/): payload restrictions and indexes; indexes are created before ingestion.
- [Qdrant points](https://qdrant.tech/documentation/manage-data/points/): stable point identifiers and idempotent updates.
- [Swiss Ephemeris programmer documentation](https://www.astro.com/swisseph-download/doc/swephprg.pdf): astronomical calculation interface; interpretive examples do not alter ephemeris calculations.

Run `node --test tests/test_interpretation_knowledge.mjs` for isolation, payload, outage, seed/readback and actual adapter integration checks. Run the remaining direct-answer tests for flow regressions. A passing offline suite does not establish live model answer quality.

## Initial live gate, 30 November 2026

Twelve authorized synthetic conversations used real calculations, real dev Qdrant retrieval and the current Qwen3 Next 80B model. Memory writes were blocked and no WhatsApp messages were sent. Retrieval succeeded, but answer quality did not pass: unsupported future improvement, unwanted numerical scores, inconsistent wording and mid-sentence truncation were observed. The final presentation change preserves complete wording in separate bubbles, with an offline regression. It has not received an additional live model check. Keep `ASTROFRIEND_DEV_INTERPRETATION_RAG` unset or `0` until these answer-quality failures pass a fresh live gate. Do not promote this experiment to production on the basis of retrieval success.

## Model parity requirement

The first main-code dev checks forced Qwen3 Next 80B as both writer and reviewer. A read-only production configuration audit found that main actually selects `openai/gpt-6-luna` for both roles, with Qwen retained as the older direct-model setting. Those Qwen results therefore do not establish quality parity with production. Record the selected writer and reviewer in each new test receipt. Compare the production model configuration with the candidate before drawing a rollout conclusion. No production model setting is changed by this experiment.

The dev candidate includes explicit checks for the observed missing-calculation and unsupported period-to-event claims. These checks can reject an answer despite model review approval, but are narrow regression protections, not a complete factual verifier. The rollout gate remains live answer quality plus app-route verification.
