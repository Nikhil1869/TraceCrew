import { CircleAlert, RotateCw } from "lucide-react";
import type { ReactNode } from "react";
import { ApiError } from "@/api";
import { Button } from "./ui/button";

const TITLES: Record<ApiError["kind"], string> = {
  network: "Can't reach the backend",
  timeout: "The backend is too slow to answer",
  http: "The backend refused this request",
  contract: "The backend sent data in another shape",
  blocked: "The network is stopped",
};

export function ErrorState({ error, onRetry }: { error: Error; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-lg border border-fault/50 bg-card p-5">
      <div className="flex items-center gap-2 font-medium"><CircleAlert className="size-4 text-fault" />{error instanceof ApiError ? TITLES[error.kind] : "Something went wrong"}</div>
      <p className="max-w-prose text-muted-foreground">{error.message}</p>
      <Button variant="outline" size="sm" onClick={onRetry}><RotateCw />Try again</Button>
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-2 rounded-lg border border-dashed border-line p-6">
      <p className="font-medium">{title}</p>
      {children && <p className="max-w-prose text-muted-foreground">{children}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function PageHeader({ title, children, actions }: { title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div>
        <h1 className="text-xl font-semibold">{title}</h1>
        {children && <p className="mt-1 max-w-[68ch] text-muted-foreground">{children}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
