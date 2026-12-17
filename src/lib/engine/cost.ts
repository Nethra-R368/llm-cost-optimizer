import { CACHE_HIT_RATE } from "./assumptions";
import type { Model, WorkloadLine } from "./types";

const PER_MILLION = 1_000_000;

interface CostOptions {
  caching: boolean;
  batch: boolean;
}

function requestCost(model: Model, line: WorkloadLine, cached: boolean): number {
  const { input, output, cache } = model.pricing;
  const prefix = line.inputTokens * line.repeatedPrefixShare;
  const outputCost = line.outputTokens * output;
  const uncached = line.inputTokens * input + outputCost;
  if (!cached || !cache || prefix < cache.minPrefixTokens) return uncached / PER_MILLION;

  const prefixPrice = CACHE_HIT_RATE * cache.read + (1 - CACHE_HIT_RATE) * cache.write;
  const withCache = prefix * prefixPrice + (line.inputTokens - prefix) * input + outputCost;
  return Math.min(uncached, withCache) / PER_MILLION;
}

/** Monthly USD cost of running the whole line on one model. */
export function monthlyCost(model: Model, line: WorkloadLine, options: CostOptions): number {
  const realtime = requestCost(model, line, options.caching);
  const { batch } = model.pricing;
  if (!options.batch || !batch) return line.requestsPerMonth * realtime;

  const batchBase = requestCost(model, line, options.caching && batch.stacksWithCache);
  // Without stacking, caching can beat the batch discount. Pay whichever is lower.
  const batched = Math.min(realtime, batchBase * batch.multiplier);
  const blended = (1 - line.batchableShare) * realtime + line.batchableShare * batched;
  return line.requestsPerMonth * blended;
}
