/** Every backend path the frontend calls. Change them here to match your routes. */
const id = encodeURIComponent;

export const endpoints = {
  agents: () => "/api/agents",
  reputation: (agentId: string) => `/api/agents/${id(agentId)}/reputation`,
  links: () => "/api/links",
  events: (limit: number) => `/api/events?limit=${limit}`,
  eventStream: () => "/api/events/stream",
  discovery: () => "/api/discovery",
  assign: (discoveryId: string) => `/api/discovery/${id(discoveryId)}/assign`,
  attacks: () => "/api/attacks",
  launchAttack: (attackId: string) => `/api/attacks/${id(attackId)}/run`,
  runs: () => "/api/runs",
  run: (runId: string) => `/api/runs/${id(runId)}`,
  reports: () => "/api/reports",
  controls: () => "/api/controls",
} as const;
