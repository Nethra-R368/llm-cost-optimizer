import { COMMITTED_DISCOUNT, EASY_SHARE, MIN_TIER } from "./assumptions";
import { monthlyCost } from "./cost";
import type { LineResult, Model, WorkloadLine } from "./types";

const LIST = { caching: false, batch: false };
const CACHED = { caching: true, batch: false };
const FULL = { caching: true, batch: true };

function fitsContext(model: Model, line: WorkloadLine): boolean {
  return line.inputTokens + line.outputTokens <= model.contextWindow;
}

/** Cheapest once caching and batch are counted. Earlier models win ties. */
function cheapest(models: Model[], line: WorkloadLine): Model | undefined {
  return models.reduce<Model | undefined>(
    (best, model) =>
      !best || monthlyCost(model, line, FULL) < monthlyCost(best, line, FULL) ? model : best,
    undefined,
  );
}

/**
 * Applies the levers in a fixed order: downgrade, routing, caching, batch.
 *
 * The model is chosen first because it sets the prices every other lever works
 * on. Caching savings on a model we just replaced are not real savings. Each
 * lever is then measured on the cost the previous one left behind.
 */
export function optimiseLine(line: WorkloadLine, models: Model[]): LineResult {
  const current = models.find((model) => model.id === line.modelId);
  if (!current) throw new Error(`Unknown model: ${line.modelId}`);

  const minTier = MIN_TIER[line.quality];
  const currentCost = monthlyCost(current, line, LIST);

  const alternatives = models.filter(
    (model) =>
      model.id !== current.id &&
      model.tiers[line.task] >= minTier &&
      fitsContext(model, line) &&
      monthlyCost(model, line, LIST) < currentCost,
  );
  const recommended = cheapest([current, ...alternatives], line) ?? current;

  const easyShare = line.quality === "frontier" ? 0 : EASY_SHARE[line.task];
  const smallModel =
    easyShare > 0
      ? cheapest(
          models.filter(
            (model) =>
              model.tiers[line.task] === minTier - 1 &&
              fitsContext(model, line) &&
              monthlyCost(model, line, LIST) < monthlyCost(recommended, line, LIST) &&
              monthlyCost(model, line, FULL) < monthlyCost(recommended, line, FULL),
          ),
          line,
        )
      : undefined;
  const routing = smallModel ? { model: smallModel, share: easyShare } : null;

  const blended = (options: typeof LIST): number => {
    const main = monthlyCost(recommended, line, options);
    if (!routing) return main;
    return (1 - routing.share) * main + routing.share * monthlyCost(routing.model, line, options);
  };

  const afterDowngrade = monthlyCost(recommended, line, LIST);
  const afterRouting = blended(LIST);
  const afterCaching = blended(CACHED);
  const afterBatch = blended(FULL);

  return {
    currentCost,
    optimisedCost: afterBatch,
    recommendedModel: recommended,
    routing,
    savings: {
      downgrade: currentCost - afterDowngrade,
      routing: afterDowngrade - afterRouting,
      caching: afterRouting - afterCaching,
      batch: afterCaching - afterBatch,
    },
    committedCapacitySaving: afterBatch * COMMITTED_DISCOUNT,
    currentBelowRequirement: current.tiers[line.task] < minTier,
  };
}
