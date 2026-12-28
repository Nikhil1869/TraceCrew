import { useQueryClient } from "@tanstack/react-query";
import { Menu, Moon, OctagonPause, Play, RotateCcw, Search, Sun } from "lucide-react";
import { Suspense, useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { Toaster, toast } from "sonner";
import { API_BASE_URL, api, type LiveStatus } from "@/api";
import { useControl, useControls, useLiveUpdates } from "@/hooks/queries";
import { useTheme } from "@/hooks/use-theme";
import { cn } from "@/lib/utils";
import { CommandMenu } from "./command-menu";
import { ConfirmDialog } from "./confirm-dialog";
import { ErrorBoundary } from "./error-boundary";
import { Logo } from "./logo";
import { NAV } from "./nav";
import { Button } from "./ui/button";
import { Dialog, DialogTrigger, SheetContent } from "./ui/dialog";
import { Skeleton } from "./ui/skeleton";
import { Hint } from "./ui/tooltip";

export function AppShell() {
  const status = useLiveUpdates();
  const { theme, toggle } = useTheme();
  const [menu, setMenu] = useState(false);
  const [command, setCommand] = useState(false);
  const [confirmStop, setConfirmStop] = useState(false);
  const { data: controls } = useControls();
  const control = useControl();
  const navigate = useNavigate();
  const location = useLocation();
  const client = useQueryClient();
  const halted = controls?.autonomy === "halted";
  const waiting = controls?.approvals.length ?? 0;
  const section = NAV.find((n) => location.pathname.startsWith(n.to));

  useEffect(() => { document.title = section ? `${section.label} · TraceCrew` : "TraceCrew"; }, [section]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") { event.preventDefault(); setCommand((v) => !v); return; }
      const el = event.target as HTMLElement;
      if (event.metaKey || event.ctrlKey || event.altKey || el.closest("input, textarea, [role=dialog], [role=listbox], [role=combobox]")) return;
      const item = NAV.find((n) => n.key === event.key);
      if (item) void navigate(item.to);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navigate]);

  const reset = api.reset
    ? async () => {
        await api.reset!();
        await client.resetQueries();
        void navigate("/recovery");
        toast.success("Demo data is back to the start");
      }
    : undefined;

  const resume = () => control.mutate({ type: "set_autonomy", autonomy: "autonomous", reason: "Resumed from the header" }, { onSuccess: () => toast.success("The network is running again") });

  const nav = (
    <nav aria-label="Main" className="flex flex-col gap-0.5">
      {NAV.map((item) => (
        <NavLink key={item.to} to={item.to} onClick={() => setMenu(false)}
          className={({ isActive }) => cn("group relative flex h-9 items-center gap-2.5 rounded-md px-2.5 transition-colors [&_svg]:size-4", isActive ? "bg-muted font-medium text-foreground [&_svg]:text-trace" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground")}>
          <item.icon />{item.label}
          {item.to === "/controls" && waiting > 0 && <span className="num ml-auto rounded-full bg-trace-fill px-1.5 text-xs font-semibold text-black">{waiting}<span className="sr-only"> waiting for approval</span></span>}
        </NavLink>
      ))}
    </nav>
  );

  return (
    <div className="min-h-dvh lg:pl-52">
      <a href="#main" className="sr-only z-50 rounded-md bg-raised px-3 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2">Skip to content</a>
      <aside data-print="hide" className="fixed inset-y-0 left-0 hidden w-52 flex-col border-r bg-card p-3 lg:flex">
        <NavLink to="/recovery" className="mb-5 rounded-md px-1.5 py-1"><Logo /></NavLink>
        {nav}
        <div className="mt-auto space-y-2 px-1.5 text-[13px] text-muted-foreground">
          {api.mode === "demo"
            ? <><p>Demo mode, using sample data.</p>{reset && <Button variant="ghost" size="sm" className="-ml-2.5" onClick={() => void reset()}><RotateCcw />Reset demo</Button>}</>
            : <p className="break-words">Backend: {API_BASE_URL || window.location.origin}</p>}
        </div>
      </aside>

      <header data-print="hide" className="sticky top-0 z-30 flex h-13 items-center gap-2 border-b bg-background px-3 sm:px-6">
        <Dialog open={menu} onOpenChange={setMenu}>
          <DialogTrigger asChild><Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open menu"><Menu /></Button></DialogTrigger>
          <SheetContent title="Menu">
            <div className="mb-5 px-1.5 py-1"><Logo /></div>
            {nav}
            {reset && <Button variant="ghost" size="sm" className="mt-4" onClick={() => { setMenu(false); void reset(); }}><RotateCcw />Reset demo</Button>}
          </SheetContent>
        </Dialog>
        <button type="button" onClick={() => setCommand(true)} aria-label="Search and commands" className="flex h-9 items-center gap-2 rounded-md px-2.5 text-muted-foreground transition-colors hover:bg-muted sm:w-64 sm:border sm:border-line sm:bg-card">
          <Search className="size-4" /><span className="hidden sm:inline">Search or run a command</span><kbd className="narrow ml-auto hidden font-sans text-xs sm:inline">Ctrl K</kbd>
        </button>
        <div className="ml-auto flex items-center gap-1.5 sm:gap-2.5">
          <Live status={halted ? "halted" : status} />
          <Hint label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}><Button variant="ghost" size="icon" onClick={toggle} aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}>{theme === "dark" ? <Sun /> : <Moon />}</Button></Hint>
          {halted
            ? <Button onClick={resume} disabled={control.isPending}><Play /><span>Resume<span className="hidden sm:inline"> network</span></span></Button>
            : <Button variant="destructive" onClick={() => setConfirmStop(true)} disabled={!controls}><OctagonPause /><span>Stop<span className="hidden sm:inline"> network</span></span></Button>}
        </div>
      </header>

      {halted && (
        <div role="status" className="hatch border-b border-fault/50 px-4 py-2 sm:px-6">
          <strong className="font-semibold">The session is stopped.</strong> Enable new runs to start another investigation.
        </div>
      )}

      <main id="main" tabIndex={-1} className="mx-auto max-w-[1360px] px-4 py-6 outline-none sm:px-6">
        <ErrorBoundary key={location.pathname.split("/")[1]}>
          <Suspense fallback={<div role="status" aria-label="Loading"><Skeleton className="h-7 w-52" /><Skeleton className="mt-6 h-96" /></div>}><Outlet /></Suspense>
        </ErrorBoundary>
      </main>

      <CommandMenu open={command} onOpenChange={setCommand} theme={theme} onToggleTheme={toggle} onReset={reset && (() => void reset())} />
      <ConfirmDialog open={confirmStop} onOpenChange={setConfirmStop} title="Stop the whole network?" action="Stop network" danger pending={control.isPending}
        onConfirm={(reason) => control.mutate({ type: "set_autonomy", autonomy: "halted", reason }, { onSuccess: () => { setConfirmStop(false); toast("The network is stopped"); } })}>
        {api.mode === "api" ? "Cancel active investigations in this session. Verified work stays in the audit trail."
          : "Pause each active investigation until you resume."}
      </ConfirmDialog>
      <Toaster theme={theme} position="bottom-right" toastOptions={{ style: { background: "var(--raised)", color: "var(--foreground)", borderColor: "var(--line)", fontFamily: "inherit" } }} />
    </div>
  );
}

function Live({ status }: { status: LiveStatus | "halted" }) {
  const label = { live: "Live", connecting: "Connecting", offline: "Disconnected", halted: "Stopped" }[status];
  const tone = { live: "bg-pass", connecting: "bg-trace-fill animate-pulse", offline: "bg-fault", halted: "bg-fault" }[status];
  return <span role="status" className="flex items-center gap-2 px-1 text-[13px] text-muted-foreground"><span className={cn("size-2 rounded-full", tone)} /><span className="hidden sm:inline">{label}</span><span className="sr-only sm:hidden">{label}</span></span>;
}
