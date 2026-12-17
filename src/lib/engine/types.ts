export const TASK_TYPES = [
  "chat",
  "classification",
  "summarisation",
  "code",
  "rag",
  "agentic",
] as const;
export type TaskType = (typeof TASK_TYPES)[number];

export const QUALITY_REQUIREMENTS = ["frontier", "good_enough", "cheapest"] as const;
export type QualityRequirement = (typeof QUALITY_REQUIREMENTS)[number];

/** 3 = frontier, 2 = mid-tier, 1 = small. Set per task type, not per model. */
export type Tier = 1 | 2 | 3;

/** All prices are USD per 1M tokens, taken from the provider's own pricing page. */
export interface ModelPricing {
  input: number;
  output: number;
  /** Leave out when the provider has no prompt caching for this model. */
  cache?: {
    read: number;
    write: number;
    /** Prefixes shorter than this are not cached by the provider. */
    minPrefixTokens: number;
  };
  /** Leave out when the provider has no batch API for this model. */
  batch?: {
    /** Price multiplier, e.g. 0.5 for "50% off". */
    multiplier: number;
    /** Whether the batch discount also applies to cached tokens. */
    stacksWithCache: boolean;
  };
}

export interface Model {
  id: string;
  name: string;
  provider: string;
  contextWindow: number;
  tiers: Record<TaskType, Tier>;
  pricing: ModelPricing;
}

export interface WorkloadLine {
  modelId: string;
  requestsPerMonth: number;
  /** Average tokens per request, including the repeated prefix. */
  inputTokens: number;
  outputTokens: number;
  task: TaskType;
  quality: QualityRequirement;
  /** 0 to 1: share of input tokens that is the same on every request. */
  repeatedPrefixShare: number;
  /** 0 to 1: share of requests that can wait up to 24 hours. */
  batchableShare: number;
}

export type Lever = "downgrade" | "routing" | "caching" | "batch";

export interface LineResult {
  currentCost: number;
  optimisedCost: number;
  recommendedModel: Model;
  /** Set when a share of easy requests should go to a smaller model. */
  routing: { model: Model; share: number } | null;
  /** Each lever is measured on what the levers before it left, so these add up exactly. */
  savings: Record<Lever, number>;
  /** Extra saving from Meterline's discount. Not part of optimisedCost. */
  committedCapacitySaving: number;
  /** The current model is already rated below the quality the user asked for. */
  currentBelowRequirement: boolean;
}
