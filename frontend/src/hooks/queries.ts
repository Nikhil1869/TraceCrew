import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { api, type Agent, type ControlCommand, type ControlState, type DiscoveryRequest, type LiveStatus, type NetworkEvent } from "@/api";

export const keys = {
  agents: ["agents"], links: ["links"], events: ["events"], runs: ["runs"],
  attacks: ["attacks"], reports: ["reports"], controls: ["controls"],
  run: (id: string) => ["runs", id],
  reputation: (id: string) => ["reputation", id],
} as const;

const EVENT_LIMIT = 200;

export const useAgents = () => useQuery({ queryKey: keys.agents, queryFn: () => api.getAgents() });
export const useLinks = () => useQuery({ queryKey: keys.links, queryFn: () => api.getLinks() });
export const useEvents = () => useQuery({ queryKey: keys.events, queryFn: () => api.getEvents(EVENT_LIMIT) });
export const useRuns = () => useQuery({ queryKey: keys.runs, queryFn: () => api.getRuns() });
export const useAttacks = () => useQuery({ queryKey: keys.attacks, queryFn: () => api.getAttacks(), staleTime: Infinity });
export const useReports = () => useQuery({ queryKey: keys.reports, queryFn: () => api.getReports() });
export const useControls = () => useQuery({ queryKey: keys.controls, queryFn: () => api.getControls() });
export const useReputation = (agentId: string | undefined) =>
  useQuery({ queryKey: keys.reputation(agentId ?? ""), queryFn: () => api.getReputation(agentId!), enabled: Boolean(agentId) });

export const useRun = (runId: string | undefined) =>
  useQuery({
    queryKey: keys.run(runId ?? ""),
    queryFn: () => api.getRun(runId!),
    enabled: Boolean(runId),
    // Events refresh a live run. This covers a dropped stream.
    refetchInterval: (query) => (query.state.data?.status === "running" ? 1500 : false),
  });

/** Looks agents up by id, with a readable fallback for ids that are not in the list. */
export function useAgentLookup() {
  const { data } = useAgents();
  return useMemo(() => {
    const map = new Map(data?.map((a) => [a.id, a]));
    return {
      get: (id: string | null | undefined): Agent | undefined => (id ? map.get(id) : undefined),
      name: (id: string | null | undefined) => (id === "operator" ? "Operator" : (map.get(id ?? "")?.name ?? id ?? "")),
    };
  }, [data]);
}

const fail = (error: Error) => toast.error(error.message);

export const useDiscover = () => useMutation({ mutationFn: (request: DiscoveryRequest) => api.discover(request) });

export function useAssign() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (v: { discoveryId: string; agentId: string }) => api.assign(v.discoveryId, v.agentId),
    onSuccess: () => { for (const key of [keys.agents, keys.links, keys.controls]) void client.invalidateQueries({ queryKey: key }); },
    onError: fail,
  });
}

export function useLaunchAttack() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (attackId: string) => api.launchAttack(attackId),
    onSuccess: (run) => { client.setQueryData(keys.run(run.id), run); void client.invalidateQueries({ queryKey: keys.runs, exact: true }); },
    onError: fail,
  });
}

export function useControl() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (command: ControlCommand) => api.sendControl(command),
    onSuccess: (state: ControlState) => {
      client.setQueryData(keys.controls, state);
      void client.invalidateQueries({ queryKey: keys.agents });
      void client.invalidateQueries({ queryKey: keys.links });
    },
    onError: fail,
  });
}

/** One subscription for the whole app. New events update the cache that every page reads. */
export function useLiveUpdates(): LiveStatus {
  const client = useQueryClient();
  const [status, setStatus] = useState<LiveStatus>("connecting");
  useEffect(() => {
    const stale = new Set<string>();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const flush = () => {
      timer = undefined;
      for (const key of stale) void client.invalidateQueries({ queryKey: [key] });
      stale.clear();
    };
    const onEvent = (event: NetworkEvent) => {
      client.setQueryData<NetworkEvent[]>(keys.events, (old) =>
        !old || old.some((e) => e.id === event.id) ? old : [event, ...old].slice(0, EVENT_LIMIT));
      stale.add("agents");
      if (["hire", "submit", "vouch", "quarantine", "control"].includes(event.kind)) stale.add("links");
      if (event.delta !== null) stale.add("reputation");
      if (event.kind === "control") stale.add("controls");
      if (event.runId) { stale.add("runs"); if (event.kind === "recover") stale.add("reports"); }
      timer ??= setTimeout(flush, 120);
    };
    const stop = api.subscribe(onEvent, setStatus);
    return () => { stop(); clearTimeout(timer); };
  }, [client]);
  return status;
}
