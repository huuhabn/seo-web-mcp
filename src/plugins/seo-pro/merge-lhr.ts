import type { Result as LighthouseResult } from "lighthouse";
import type { CustomCategoryEvaluation } from "./types.js";

/**
 * Tính điểm category (0..1) theo trọng số chuẩn của Lighthouse.
 * Trả về null nếu tất cả audit đều bị error hoặc notApplicable (không bao giờ ép thành 0).
 */
export function computeCategoryScore(
  audits: CustomCategoryEvaluation["audits"]
): number | null {
  let weightedSum = 0;
  let totalWeight = 0;

  for (const a of audits) {
    if (
      a.score === null ||
      a.scoreDisplayMode === "error" ||
      a.scoreDisplayMode === "notApplicable"
    ) {
      continue;
    }
    weightedSum += a.score * a.weight;
    totalWeight += a.weight;
  }

  if (totalWeight === 0) return null;
  return weightedSum / totalWeight;
}

/**
 * Gộp các Custom Categories (ssr-parity, onpage-rich, ai-geo) và audits vào LHR JSON
 * để toàn bộ hệ thống (store, normalizer, inspector, comparator, SARIF/Markdown exporter)
 * vận hành đồng nhất mà không cần nhánh xử lý đặc biệt.
 */
export function mergeCustomEvaluationsIntoLhr(
  lhr: LighthouseResult,
  evaluations: CustomCategoryEvaluation[]
): LighthouseResult {
  const categories = lhr.categories as Record<string, unknown>;
  const audits = lhr.audits as Record<string, unknown>;

  for (const evalCat of evaluations) {
    const score = computeCategoryScore(evalCat.audits);
    categories[evalCat.id] = {
      id: evalCat.id,
      title: evalCat.title,
      score,
      auditRefs: evalCat.audits.map((a) => ({
        id: a.id,
        weight: a.weight,
      })),
    };

    for (const a of evalCat.audits) {
      let details = a.details;
      if (details?.type === "table" && !Array.isArray(details.headings)) {
        details = { ...details, headings: [] };
      }

      audits[a.id] = {
        id: a.id,
        title: a.title,
        description: a.description,
        score: a.score,
        scoreDisplayMode: a.scoreDisplayMode,
        ...(a.displayValue ? { displayValue: a.displayValue } : {}),
        ...(a.errorMessage ? { errorMessage: a.errorMessage } : {}),
        ...(a.renderOrigin ? { renderOrigin: a.renderOrigin } : {}),
        ...(details ? { details } : {}),
      };
    }
  }

  return lhr;
}
