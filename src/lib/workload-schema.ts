import { z } from "zod";
import { QUALITY_REQUIREMENTS, TASK_TYPES } from "./engine/types";

const share = z.number().min(0).max(1);

/** One workload line. Checks both the manual form and what the LLM returns. */
export const workloadLineSchema = z.strictObject({
  modelId: z.string().min(1),
  requestsPerMonth: z.number().int().positive().max(10_000_000_000),
  inputTokens: z.number().int().positive().max(10_000_000),
  outputTokens: z.number().int().nonnegative().max(1_000_000),
  task: z.enum(TASK_TYPES),
  quality: z.enum(QUALITY_REQUIREMENTS),
  repeatedPrefixShare: share,
  batchableShare: share,
});

export const workloadSchema = z.array(workloadLineSchema).min(1).max(10);
