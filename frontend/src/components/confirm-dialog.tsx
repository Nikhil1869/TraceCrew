import { useState, type ReactNode } from "react";
import { Button } from "./ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { Textarea } from "./ui/input";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: ReactNode;
  action: string;
  danger?: boolean;
  pending?: boolean;
  onConfirm: (reason: string) => void;
}

/** Asks for a reason, which goes into the audit log with the action. */
export function ConfirmDialog({ open, onOpenChange, title, children, action, danger, pending, onConfirm }: Props) {
  const [reason, setReason] = useState("");
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) setReason(""); onOpenChange(next); }}>
      <DialogContent>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{children}</DialogDescription>
        <form onSubmit={(e) => { e.preventDefault(); onConfirm(reason.trim()); setReason(""); }}>
          <label className="mt-4 block text-[13px] font-medium" htmlFor="confirm-reason">Reason for the audit log (optional)</label>
          <Textarea id="confirm-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={240} className="mt-1.5" />
          <div className="mt-4 flex justify-end gap-2">
            <DialogClose asChild><Button variant="ghost">Cancel</Button></DialogClose>
            <Button type="submit" variant={danger ? "danger" : "default"} disabled={pending}>{action}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
