import type { Agent, Candidate } from "@/api/schemas";

/** Discovery weights. Shown in the UI and used by the demo. */
export const WEIGHTS = { skill: 0.4, reputation: 0.35, availability: 0.15, cost: 0.1 } as const;

export const MAX_COST = 20;

export function totalScore(p: Pick<Candidate, keyof typeof WEIGHTS>): number {
  return Math.round(
    100 * (p.skill * WEIGHTS.skill + p.reputation * WEIGHTS.reputation + p.availability * WEIGHTS.availability + p.cost * WEIGHTS.cost),
  );
}

export function scoreAgent(agent: Agent, capability: string, minReputation: number): Candidate {
  const index = agent.capabilities.indexOf(capability);
  const parts = {
    skill: index === 0 ? 0.95 : index > 0 ? 0.75 : 0.2,
    reputation: agent.reputation / 100,
    availability: Math.round((1 - agent.load) * 100) / 100,
    cost: Math.round((1 - Math.min(agent.cost, MAX_COST) / MAX_COST) * 100) / 100,
  };
  const reason =
    agent.status === "quarantined" ? "Isolated, so it can't be hired"
    : agent.status === "offline" ? "Offline"
    : agent.reputation < minReputation ? `Reputation is below ${minReputation}`
    : null;
  return {
    agentId: agent.id,
    ...parts,
    score: totalScore(parts),
    eligible: reason === null,
    note: reason ?? (index === 0 ? "This is its main skill" : "This is a secondary skill"),
  };
}
