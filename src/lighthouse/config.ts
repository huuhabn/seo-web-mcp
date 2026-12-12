import { desktopConfig, type Config } from "lighthouse";
import type { z } from "zod";
import type { CategoryEnum } from "../schemas/audit.schema.js";

type SeoCategory = z.infer<typeof CategoryEnum>;

const NATIVE_LH_CATEGORY_MAP: Partial<Record<SeoCategory, string>> = {
  seo: "seo",
  a11y: "accessibility",
  "best-practices": "best-practices",
};

export function getNativeLighthouseCategories(categories: SeoCategory[]): string[] {
  const native = categories
    .map((cat) => NATIVE_LH_CATEGORY_MAP[cat])
    .filter((id): id is string => Boolean(id));
  return Array.from(new Set(native));
}

export function buildLighthouseConfig(
  device: "mobile" | "desktop",
  categories: SeoCategory[]
): Config {
  const nativeCategories = getNativeLighthouseCategories(categories);
  // Lighthouse yêu cầu ít nhất 1 category; nếu user chỉ chọn custom categories vẫn chạy nhẹ "seo"
  const onlyCategories = nativeCategories.length > 0 ? nativeCategories : ["seo"];

  const baseSettings =
    device === "desktop"
      ? {
          ...desktopConfig.settings,
          formFactor: "desktop" as const,
        }
      : {
          formFactor: "mobile" as const,
        };

  return {
    extends: "lighthouse:default",
    settings: {
      ...baseSettings,
      onlyCategories,
      throttlingMethod: "provided",
      disableFullPageScreenshot: true,
    },
  };
}
