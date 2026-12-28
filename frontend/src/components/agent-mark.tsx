import type { AgentRole, AgentStatus } from "@/api";
import { cn } from "@/lib/utils";

/** A component footprint. The outline tells the role, the colour tells the state. */
export function AgentMark({ name, role, status, size = 32, className }: { name: string; role: AgentRole; status?: AgentStatus; size?: number; className?: string }) {
  const tone =
    status === "quarantined" ? "text-fault"
    : status === "working" || status === "verifying" ? "text-trace"
    : status === "offline" ? "text-line"
    : "text-muted-foreground";
  return (
    <svg aria-hidden viewBox="0 0 32 32" width={size} height={size} className={cn("shrink-0 transition-colors duration-300", tone, className)}>
      <g fill="var(--muted)" stroke="currentColor" strokeWidth="1.5">
        {role === "requester" && <rect x="4" y="4" width="24" height="24" rx="2" />}
        {role === "worker" && (
          <>
            <path d="M1 10h5M1 16h5M1 22h5M26 10h5M26 16h5M26 22h5" strokeLinecap="round" />
            <rect x="6" y="4" width="20" height="24" rx="3" />
          </>
        )}
        {role === "verifier" && <><circle cx="16" cy="16" r="14" /><circle cx="16" cy="16" r="11" strokeWidth="0.75" /></>}
        {role === "sentinel" && <path d="M10 3h12l7 7v12l-7 7H10l-7-7V10z" strokeLinejoin="round" />}
      </g>
      <text x="16" y="20" textAnchor="middle" fontSize="11" fontWeight="650" fill="var(--foreground)">{name.slice(0, 2)}</text>
    </svg>
  );
}
