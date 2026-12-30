import { plan, checks, downloadPlan } from "./plan.js";
import { reportStatus } from "./report-status.js";

const expectedVersion = {
  type: "integer", minimum: 0,
  description: "Current version from the most recent plan read or change in this turn.",
};

function schema(properties) {
  return { type: "object", properties, required: Object.keys(properties), additionalProperties: false };
}

export function registerActions(actions) {
  actions.register({
    name: "get_plan",
    description: "Read all available checks, selections, peer links, current version and run status. Read again before changing or exporting a plan.",
    effect: "read",
    inputSchema: schema({}),
    execute: () => ({
      ...plan.read(),
      peers: {
        bakery: "http://127.0.0.1:8081/",
        clinic: "http://127.0.0.1:8082/",
        hostile: "http://127.0.0.1:8083/",
      },
    }),
  });
  actions.register(reportStatus);
  actions.register({
    name: "set_check",
    description: "Enable or disable one check in the local plan when requested. Read website_get_plan first. This is reversible and runs no tests.",
    effect: "write",
    inputSchema: schema({
      id: { type: "string", enum: checks.map(check => check.id) },
      enabled: { type: "boolean" },
      expectedVersion,
    }),
    execute: args => plan.setCheck(args),
  });
  actions.register({
    name: "export_plan",
    description: "Download the current unsigned plan as assay-plan.json after visitor approval. First read website_get_plan in this turn. Never publishes or signs a report.",
    effect: "irreversible",
    inputSchema: schema({ expectedVersion }),
    execute: args => plan.exportPlan(args, downloadPlan),
  });
}
