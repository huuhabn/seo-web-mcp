# SEO Check MCP Rules — URL-Only Auto-Start & Grill-to-Decide

1. **URL-Only Frictionless Start:** Users only need to provide a website address (e.g., `ecocoir.vn`, `https://ecocoir.vn`, `https:ecocoir.vn`, or `localhost:3000`). Automatically normalize bare domains or missing slashes (`https://` for public domains, `http://` for `localhost`/`127.0.0.1`) and start diagnostic tools immediately without asking upfront configuration questions.
2. **Evidence Before Questions (Auto-Discover First):** Always run `seo_lighthouse_audit` (plus `seo_doctor` / stack detection when relevant) first using safe defaults (`device: "mobile"`, `categories: ["seo", "ssr-parity", "onpage-rich", "ai-geo"]`) before asking the user for any decision.
3. **Grill-to-Decide Protocol (When Information or Approval Is Missing):** Never stall, guess blindly, or dump a long questionnaire. Whenever a genuine decision, credential, missing scope, or high-risk write approval is required, pause and **grill** the user with **1–3 crisp, numbered multiple-choice questions (`[A]` recommended default, `[B]`, `[C]`)**, then continue automatically once they reply (e.g., `"A"` or `"1A 2B"`).
4. **Never Read Raw `report.json` Directly:** Always use `seo_inspect_issue` to drill down into cached audits.
5. **Never Patch Runtime Errors:** Never modify source code or WordPress DB to "fix" an audit listed in `runtimeErrors` or a category whose score is `null`.
6. **Verify Zero Regressions:** After applying any code or WordPress fix, always re-run `seo_lighthouse_audit(noCache: true)` and verify with `seo_compare_audits`.
