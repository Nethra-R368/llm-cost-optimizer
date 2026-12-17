import { describe, expect, it } from "vitest";
import { monthlyCost } from "./cost";
import { optimiseLine } from "./optimise";
import type { Model, Tier, WorkloadLine } from "./types";

// Made-up models with round prices, so expected values can be checked by hand.
function model(id: string, tier: Tier, input: number, output: number): Model {
  return {
    id,
    name: id,
    provider: "Test",
    contextWindow: 100_000,
    tiers: { chat: tier, classification: tier, summarisation: tier, code: tier, rag: tier, agentic: tier },
    pricing: {
      input,
      output,
      cache: { read: input * 0.1, write: input, minPrefixTokens: 1000 },
      batch: { multiplier: 0.5, stacksWithCache: true },
    },
  };
}

const big = model("big", 3, 10, 50);
const mid = model("mid", 2, 2, 10);
const small = model("small", 1, 0.2, 1);
const models = [big, mid, small];

const line: WorkloadLine = {
  modelId: "big",
  requestsPerMonth: 1000,
  inputTokens: 10_000,
  outputTokens: 1000,
  task: "agentic",
  quality: "frontier",
  repeatedPrefixShare: 0,
  batchableShare: 0,
};

describe("monthlyCost", () => {
  it("multiplies tokens by the per-million price", () => {
    // 1000 requests x (10k x $10/M + 1k x $50/M) = 1000 x $0.15
    expect(monthlyCost(big, line, { caching: false, batch: false })).toBeCloseTo(150);
  });

  it("charges cache reads and writes on the repeated prefix", () => {
    // Prefix 5k at 0.9 x $1 + 0.1 x $10 = $1.90/M, rest at list price
    const cost = monthlyCost(big, { ...line, repeatedPrefixShare: 0.5 }, { caching: true, batch: false });
    expect(cost).toBeCloseTo(1000 * (0.0095 + 0.05 + 0.05));
  });

  it("ignores caching when the prefix is below the provider minimum", () => {
    const short = { ...line, repeatedPrefixShare: 0.05 };
    expect(monthlyCost(big, short, { caching: true, batch: false })).toBeCloseTo(150);
  });

  it("does not stack batch on cache when the provider does not allow it", () => {
    const noStack: Model = {
      ...big,
      pricing: { ...big.pricing, batch: { multiplier: 0.5, stacksWithCache: false } },
    };
    const work = { ...line, repeatedPrefixShare: 0.5, batchableShare: 1 };
    expect(monthlyCost(noStack, work, { caching: true, batch: true })).toBeCloseTo(75);
    expect(monthlyCost(big, work, { caching: true, batch: true })).toBeCloseTo(54.75);
  });
});

describe("optimiseLine", () => {
  it("never replaces the model with a lower tier when the user needs frontier", () => {
    const result = optimiseLine(line, models);
    expect(result.recommendedModel.id).toBe("big");
    expect(result.routing).toBeNull();
    expect(result.optimisedCost).toBeCloseTo(150);
  });

  it("picks the cheapest model that meets the quality tier", () => {
    expect(optimiseLine({ ...line, quality: "good_enough" }, models).recommendedModel.id).toBe("mid");
    expect(optimiseLine({ ...line, quality: "cheapest" }, models).recommendedModel.id).toBe("small");
  });

  it("does not double-count: caching is measured on the new model, not the old one", () => {
    const work: WorkloadLine = {
      ...line,
      quality: "good_enough",
      task: "chat",
      repeatedPrefixShare: 0.5,
      batchableShare: 0.5,
    };
    const result = optimiseLine(work, models);
    const { downgrade, routing, caching, batch } = result.savings;

    expect(downgrade + routing + caching + batch).toBeCloseTo(result.currentCost - result.optimisedCost);

    const cachingOnOldModel =
      monthlyCost(big, work, { caching: false, batch: false }) -
      monthlyCost(big, work, { caching: true, batch: false });
    // 70% of traffic on mid, 30% on small: (0.7 x $2 + 0.3 x $0.2) x 0.81 x 5M tokens
    expect(caching).toBeCloseTo(5.913);
    expect(caching).toBeLessThan(cachingOnOldModel);
  });

  it("routes the easy share of chat to a smaller model", () => {
    const result = optimiseLine({ ...line, task: "chat", quality: "good_enough" }, models);
    expect(result.routing).toEqual({ model: small, share: 0.3 });
    // mid costs $30, small costs $3: 30% of the $27 gap
    expect(result.savings.routing).toBeCloseTo(8.1);
  });

  it("reports no savings for a setup that is already efficient", () => {
    const result = optimiseLine({ ...line, modelId: "small", quality: "cheapest" }, models);
    expect(result.optimisedCost).toBeCloseTo(result.currentCost);
  });

  it("flags a current model below the requested quality instead of hiding it", () => {
    const result = optimiseLine({ ...line, modelId: "small", quality: "frontier" }, models);
    expect(result.currentBelowRequirement).toBe(true);
  });

  it("skips models whose context window is too small", () => {
    const tiny: Model = { ...small, id: "tiny", contextWindow: 5000, pricing: { input: 0.01, output: 0.01 } };
    const result = optimiseLine({ ...line, quality: "cheapest" }, [...models, tiny]);
    expect(result.recommendedModel.id).toBe("small");
  });

  it("applies the 20% committed discount to what is left, outside the optimised cost", () => {
    const result = optimiseLine(line, models);
    expect(result.committedCapacitySaving).toBeCloseTo(30);
    expect(result.optimisedCost).toBeCloseTo(150);
  });
});
