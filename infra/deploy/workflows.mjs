import { readFileSync } from "node:fs";

const manifest = name => JSON.parse(readFileSync(new URL(`../../workflows/n8n/${name}-manifest.json`, import.meta.url), "utf8"));
const registration = manifest("registration");
const adjustment = manifest("adjustment");
const reporting = manifest("reporting");
const grant = (audience, ...scopes) => ({ audience, scopes });
const bridge = grant("automation-bridge", "automation:claim", "automation:checkpoint", "automation:result", "automation:authorize", "automation:read");

export const groups = [
  { id: "deploy-registration", secret: "WORKER_REGISTRATION_SECRET", records: registration.workflows,
    grants: [bridge, grant("crm", "crm:write"), grant("enrollment", "enrollment:write"), grant("payment", "payment:write"), grant("class-schedule", "classes:enroll")] },
  { id: "deploy-adjustment", secret: "WORKER_ADJUSTMENT_SECRET", records: adjustment.workflows,
    grants: [bridge, grant("class-schedule", "classes:change", "classes:adjust"), grant("enrollment", "enrollment:adjust"), grant("payment", "payment:refund"), grant("notification", "notification:deliver")] },
  { id: "deploy-reporting", secret: "WORKER_REPORTING_SECRET", records: [reporting],
    grants: [grant("automation-bridge", "automation:claim", "automation:result"), grant("reporting", "reporting:project")] },
  { id: "deploy-incidents", secret: "WORKER_INCIDENT_SECRET", records: [manifest("incident")],
    grants: [grant("automation-bridge", "automation:incidents")] },
  { id: "deploy-erasure", secret: "WORKER_ERASURE_SECRET", records: [manifest("erasure")],
    grants: [grant("crm", "erasure:process")] },
];

export const bindings = [
  ...registration.bindings,
  ...[...adjustment.workflows, reporting].map(({ eventType, workflowId, workflowVersion, inputSchemaVersion }) => ({ eventType, workflowId, workflowVersion, inputSchemaVersion })),
];
export const eventPatterns = [...new Set([...bindings.map(binding => binding.eventType), "payment.adjustment_authorized", "enrollment.class_change_resolution"])];
export const subjects = Object.fromEntries(groups.filter(group => group.id !== "deploy-erasure")
  .map(group => [group.id, group.records.map(record => record.workflowId)]));
