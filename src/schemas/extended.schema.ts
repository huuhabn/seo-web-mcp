import { z } from "zod";
import { CategoryEnum, SeverityEnum } from "./audit.schema.js";

export const CompareAuditsInputSchema = z.object({
  baselineAuditId: z
    .string()
    .min(1)
    .describe("Baseline auditId (before fix or competitor URL)."),
  targetAuditId: z
    .string()
    .min(1)
    .describe("Target auditId (after fix or your URL)."),
  maxItemsPerBucket: z.number().int().min(1).max(30).default(10),
});

const DiffIssueItemSchema = z.object({
  issueId: z.string(),
  category: CategoryEnum,
  title: z.string(),
  baselineSeverity: SeverityEnum.nullable(),
  targetSeverity: SeverityEnum.nullable(),
  baselineCount: z.number().int().min(0),
  targetCount: z.number().int().min(0),
  countDelta: z.number().int(),
});

export const CompareAuditsOutputSchema = z.object({
  baselineAuditId: z.string(),
  targetAuditId: z.string(),
  urls: z.object({
    baseline: z.string(),
    target: z.string(),
    samePage: z.boolean(),
  }),
  verdict: z.enum(["improved", "regressed", "mixed", "unchanged"]),
  scoreDeltas: z.record(
    CategoryEnum,
    z.object({
      baseline: z.number().int().nullable(),
      target: z.number().int().nullable(),
      delta: z.number().int().nullable(),
    })
  ),
  summary: z.object({
    fixedCount: z.number().int().min(0),
    regressedCount: z.number().int().min(0),
    improvedCount: z.number().int().min(0),
    worsenedCount: z.number().int().min(0),
    unchangedCount: z.number().int().min(0),
  }),
  regressed: z.array(DiffIssueItemSchema),
  fixed: z.array(DiffIssueItemSchema),
  changed: z.array(DiffIssueItemSchema),
});

export type CompareAuditsInput = z.input<typeof CompareAuditsInputSchema>;
export type CompareAuditsOutput = z.infer<typeof CompareAuditsOutputSchema>;

export const CwvTraceInputSchema = z.object({
  url: z.string().url(),
  device: z.enum(["mobile", "desktop"]).default("mobile"),
  networkThrottle: z
    .enum(["none", "fast-4g", "slow-4g"])
    .default("slow-4g")
    .describe("CDP network throttling preset."),
  cpuSlowdown: z
    .number()
    .min(1)
    .max(6)
    .default(4)
    .describe("CPU slowdown multiplier (4x approximates mid-tier mobile)."),
  measureInp: z
    .boolean()
    .default(false)
    .describe(
      "Run safe synthetic interactions (non-navigating buttons/tabs/inputs) to measure Lab INP via Event Timing API."
    ),
  includeCrux: z
    .boolean()
    .default(false)
    .describe("Fetch Google CrUX p75 field data (requires CRUX_API_KEY env var)."),
  saveTrace: z
    .boolean()
    .default(false)
    .describe("Save raw CDP trace JSON for Chrome DevTools Performance panel."),
  outputDir: z.string().optional(),
});

export const CwvRatingEnum = z.enum(["good", "needs-improvement", "poor", "unknown"]);

export const CwvTraceOutputSchema = z.object({
  url: z.string(),
  device: z.enum(["mobile", "desktop"]),
  throttling: z.object({
    network: z.enum(["none", "fast-4g", "slow-4g"]),
    cpuSlowdown: z.number(),
  }),
  labMetrics: z.object({
    ttfbMs: z.number().nullable(),
    fcpMs: z.number().nullable(),
    lcpMs: z.number().nullable(),
    cls: z.number(),
    inpMs: z.number().nullable().optional(),
    longTasksCount: z.number().int().min(0),
    tbtApproxMs: z.number().min(0),
    ratings: z.object({
      ttfb: CwvRatingEnum,
      lcp: CwvRatingEnum,
      cls: CwvRatingEnum,
      inp: CwvRatingEnum.optional(),
    }),
  }),
  lcpBreakdown: z
    .object({
      element: z.object({
        tag: z.string(),
        selector: z.string(),
        snippet: z.string().max(180).optional(),
        semanticClasses: z.array(z.string()).optional(),
        resourceUrl: z.string().optional(),
        loadingAttr: z.string().nullable(),
        fetchPriorityAttr: z.string().nullable(),
      }),
      subpartsMs: z.object({
        ttfb: z.number(),
        loadDelay: z.number(),
        loadDuration: z.number(),
        renderDelay: z.number(),
      }),
      bottleneckPhase: z.enum([
        "ttfb",
        "load-delay",
        "load-duration",
        "render-delay",
      ]),
      fixHint: z.string(),
    })
    .nullable(),
  inpBreakdown: z
    .object({
      interactionsTested: z.number().int().min(0),
      worstInteraction: z
        .object({
          eventName: z.string(),
          selector: z.string(),
          durationMs: z.number(),
          subpartsMs: z.object({
            inputDelay: z.number(),
            processingDuration: z.number(),
            presentationDelay: z.number(),
          }),
          bottleneckPhase: z.enum([
            "input-delay",
            "processing-duration",
            "presentation-delay",
          ]),
          fixHint: z.string(),
        })
        .nullable(),
    })
    .nullable()
    .optional(),
  clsCulprits: z.array(
    z.object({
      scoreContribution: z.number(),
      startTimeMs: z.number(),
      shiftedNodes: z.array(
        z.object({
          selector: z.string(),
          snippet: z.string().max(160).optional(),
          semanticClasses: z.array(z.string()).optional(),
          shiftDeltaPx: z.object({ dx: z.number(), dy: z.number() }),
        })
      ),
    })
  ),
  renderBlockingResources: z.array(
    z.object({
      url: z.string(),
      initiatorType: z.string(),
      durationMs: z.number(),
      transferSizeKb: z.number(),
    })
  ),
  cruxFieldData: z
    .object({
      scope: z.enum(["url", "origin"]),
      formFactor: z.enum(["PHONE", "DESKTOP"]),
      p75: z.object({
        lcpMs: z.number().nullable(),
        cls: z.number().nullable(),
        inpMs: z.number().nullable(),
        ttfbMs: z.number().nullable(),
      }),
    })
    .nullable()
    .optional(),
  traceArtifactPath: z.string().optional(),
});

export type CwvTraceInput = z.input<typeof CwvTraceInputSchema>;
export type CwvTraceOutput = z.infer<typeof CwvTraceOutputSchema>;
