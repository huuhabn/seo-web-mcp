import { z } from "zod";

export const DoctorCheckStatusEnum = z.enum(["ok", "warn", "fail"]);

export const DoctorOutputSchema = z.object({
  ready: z.boolean(),
  version: z.string(),
  nodeVersion: z.string(),
  dataDir: z.string(),
  checks: z.array(
    z.object({
      name: z.string(),
      status: DoctorCheckStatusEnum,
      detail: z.string(),
    })
  ),
});

export type DoctorOutput = z.infer<typeof DoctorOutputSchema>;
