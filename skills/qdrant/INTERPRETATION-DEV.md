# Development interpretation retrieval

The development calculation adapter runs the existing Swiss Ephemeris calculation first, retrieves matching explanatory examples from Qdrant, then passes both to the existing answer model. Ordinary conversation remains on its existing path. Production cannot enable this integration: it requires `VEDASTRO_DIRECT_ENVIRONMENT=development` and an explicitly named `dev_` collection.

Configuration:

- `ASTROFRIEND_DEV_INTERPRETATION_RAG=1`
- `ASTROFRIEND_DEV_INTERPRETATION_COLLECTION=dev_interpretation_examples_v1`
- Existing development `QDRANT_URL` and `QDRANT_API_KEY`
- Run `node scripts/seed-dev-interpretation-knowledge.mjs` once with the verified dev configuration for idempotent seeding and readback. Normal requests and startup do not write knowledge.

The initial corpus contains 12 original editorial examples, including adverse natal conditions, weak support, period inactivity, emotional support and mixed evidence. They are explicitly **authored examples**, not quotations from classical texts or independently validated predictive rules. Sources and version tags remain attached to retrieved passages. No fabricated classical attribution is added.

This small corpus uses eight deterministic feature dimensions, derived only from calculated signals, rather than sending user text to a paid embedding API. Qdrant cosine search is constrained by exact condition, version and environment filters. It is a calculated-feature retrieval experiment, not general semantic search over astrology books. Repeated feature signatures share one request; all requests share a 1.8-second deadline. No user identity, birth data or history is included in retrieval queries or stored in the corpus.

Calculation facts and timing outputs remain authoritative. Examples cannot supply a new date, planet, identity or verdict. Positive and adverse factors remain attached to their original topic. A missing window is not a negative prediction. Missing calculations are not adverse chart conditions. A Qdrant outage returns the successful chart with an unavailable knowledge status, rather than converting it into a calculation failure.

The answer model remains unchanged for this experiment. Live answer-quality comparison and any Qwen 235B model switch are separate verification steps. The existing dev branch has different runtime and calculation behavior from main; this change does not claim feature parity with production or replace its independent changes.

Live checks found that the legacy engine's prose instructions and an earlier draft could steer the final answer toward unsupported future improvement. The dev integration removes engine-authored answer instructions while retaining calculation fields. A bounded final composition call uses the original question and clean structured facts, without the earlier draft, before the existing companion stage. It uses the current model and existing per-turn call cap. Dev replies bypass destructive word removal that previously left fragments such as "bhi average hain". This extra final call is a provisional quality measure, not evidence of perfect grounding.

Research references:

- [Qdrant filtering](https://qdrant.tech/documentation/search/filtering/): payload restrictions and indexes; indexes are created before ingestion.
- [Qdrant points](https://qdrant.tech/documentation/manage-data/points/): stable point identifiers and idempotent updates.
- [Swiss Ephemeris programmer documentation](https://www.astro.com/swisseph-download/doc/swephprg.pdf): astronomical calculation interface; interpretive examples do not alter ephemeris calculations.

Run `node --test tests/test_interpretation_knowledge.mjs` for isolation, payload, outage, seed/readback and actual adapter integration checks. Run the remaining direct-answer tests for flow regressions. A passing offline suite does not establish live model answer quality.

## Initial live gate, 30 November 2026

Twelve authorized synthetic conversations used real calculations, real dev Qdrant retrieval and the current Qwen3 Next 80B model. Memory writes were blocked and no WhatsApp messages were sent. Retrieval succeeded, but answer quality did not pass: unsupported future improvement, unwanted numerical scores, inconsistent wording and mid-sentence truncation were observed. The final presentation change preserves complete wording in separate bubbles, with an offline regression. It has not received an additional live model check. Keep `ASTROFRIEND_DEV_INTERPRETATION_RAG` unset or `0` until these answer-quality failures pass a fresh live gate. Do not promote this experiment to production on the basis of retrieval success.
