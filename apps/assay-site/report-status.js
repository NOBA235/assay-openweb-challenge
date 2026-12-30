// Public information only. A draft plan never establishes a report or a verdict.
export const reportStatus = {
  name: "get_report_status",
  description: "Read whether Assay has published a report. An unavailable report establishes no verdict or freshness.",
  effect: "read",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
  execute: () => ({ ok: true, available: false, reason: "No report has been published." }),
};
