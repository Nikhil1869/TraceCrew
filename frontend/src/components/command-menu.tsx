import { FileSearch, Moon, RotateCcw, Sun, Swords } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAgents, useAttacks, useLaunchAttack, useReports } from "@/hooks/queries";
import { AgentMark } from "./agent-mark";
import { NAV } from "./nav";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "./ui/command";
import { Dialog, DialogContent, DialogTitle } from "./ui/dialog";

interface Props { open: boolean; onOpenChange: (open: boolean) => void; theme: "dark" | "light"; onToggleTheme: () => void; onReset?: (() => void) | undefined }

export function CommandMenu({ open, onOpenChange, theme, onToggleTheme, onReset }: Props) {
  const navigate = useNavigate();
  const { data: agents } = useAgents();
  const { data: attacks } = useAttacks();
  const { data: reports } = useReports();
  const launch = useLaunchAttack();
  const run = (action: () => void) => () => { onOpenChange(false); action(); };
  const go = (to: string) => run(() => void navigate(to));
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl p-0" aria-describedby={undefined}>
        <DialogTitle className="sr-only">Search and commands</DialogTitle>
        <Command>
          <CommandInput placeholder="Search agents, attacks, reports and actions" />
          <CommandList>
            <CommandEmpty>Nothing matches. Try an agent's name.</CommandEmpty>
            <CommandGroup heading="Go to">
              {NAV.map((n) => <CommandItem key={n.to} value={`go ${n.label}`} onSelect={go(n.to)}><n.icon />{n.label}<span className="num ml-auto text-xs text-muted-foreground">{n.key}</span></CommandItem>)}
            </CommandGroup>
            <CommandGroup heading="Launch an attack">
              {attacks?.map((a) => <CommandItem key={a.id} value={`attack ${a.name}`} onSelect={run(() => launch.mutate(a.id, { onSuccess: (r) => void navigate(`/recovery/${r.id}`) }))}><Swords />{a.name}</CommandItem>)}
            </CommandGroup>
            <CommandGroup heading="Agents">
              {agents?.map((a) => <CommandItem key={a.id} value={`agent ${a.name} ${a.capabilities.join(" ")}`} onSelect={go(`/reputation/${a.id}`)}><AgentMark name={a.name} role={a.role} status={a.status} size={22} className="size-auto!" />{a.name}<span className="ml-auto truncate text-xs text-muted-foreground">{a.capabilities.join(", ")}</span></CommandItem>)}
            </CommandGroup>
            <CommandGroup heading="Reports">
              {reports?.map((r) => <CommandItem key={r.id} value={`report ${r.title} ${r.id}`} onSelect={go(`/reports/${r.id}`)}><FileSearch />{r.title}</CommandItem>)}
            </CommandGroup>
            <CommandGroup heading="Settings">
              <CommandItem value="theme light dark" onSelect={run(onToggleTheme)}>{theme === "dark" ? <Sun /> : <Moon />}Switch to {theme === "dark" ? "light" : "dark"} theme</CommandItem>
              {onReset && <CommandItem value="reset demo data" onSelect={run(onReset)}><RotateCcw />Reset the demo data</CommandItem>}
            </CommandGroup>
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
