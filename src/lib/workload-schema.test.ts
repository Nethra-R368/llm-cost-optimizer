import { describe, expect, it } from "vitest";
import { workloadSchema } from "./workload-schema";

const valid = {
  modelId: "some-model",
  requestsPerMonth: 40_000,
  inputTokens: 2000,
  outputTokens: 300,
  task: "chat",
  quality: "good_enough",
  repeatedPrefixShare: 0.6,
  batchableShare: 0,
};

describe("workloadSchema", () => {
  it("accepts a complete workload line", () => {
    expect(workloadSchema.safeParse([valid]).success).toBe(true);
  });

  it.each([
    ["a share above 1, such as a percentage", { repeatedPrefixShare: 60 }],
    ["a number sent as text", { requestsPerMonth: "40k" }],
    ["an unknown task type", { task: "support bot" }],
    ["an extra field", { monthlyCost: 12 }],
    ["a missing model", { modelId: undefined }],
  ])("rejects %s", (_name, change) => {
    expect(workloadSchema.safeParse([{ ...valid, ...change }]).success).toBe(false);
  });

  it("rejects an empty workload", () => {
    expect(workloadSchema.safeParse([]).success).toBe(false);
  });
});
