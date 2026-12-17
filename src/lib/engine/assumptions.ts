import type { QualityRequirement, TaskType, Tier } from "./types";

/** The lowest tier that satisfies each answer to "how good must it be?" */
export const MIN_TIER: Record<QualityRequirement, Tier> = {
  frontier: 3,
  good_enough: 2,
  cheapest: 1,
};

/**
 * Share of requests assumed easy enough for a model one tier down.
 * This is our judgement, not a measured figure, so it is kept low.
 * Agentic work is 0: one weak step can break every step after it.
 */
export const EASY_SHARE: Record<TaskType, number> = {
  chat: 0.3,
  classification: 0.3,
  summarisation: 0.3,
  code: 0.2,
  rag: 0.3,
  agentic: 0,
};

/**
 * Share of requests that find the prefix still in the cache. The rest pay the
 * cache write price. Assumes steady traffic; low-volume workloads will do worse.
 */
export const CACHE_HIT_RATE = 0.9;

/** Meterline's committed-use discount, as stated in the assignment brief. */
export const COMMITTED_DISCOUNT = 0.2;
