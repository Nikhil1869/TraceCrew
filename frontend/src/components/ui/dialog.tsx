import { X } from "lucide-react";
import { Dialog as Primitive } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export const Dialog = Primitive.Root;
export const DialogTrigger = Primitive.Trigger;
export const DialogClose = Primitive.Close;

const Overlay = () => <Primitive.Overlay className="fixed inset-0 z-50 bg-black/55 data-[state=open]:animate-in data-[state=open]:fade-in-0" />;

export function DialogContent({ className, children, ...props }: ComponentProps<typeof Primitive.Content>) {
  return (
    <Primitive.Portal>
      <Overlay />
      <Primitive.Content className={cn("fixed top-[18vh] left-1/2 z-50 w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 rounded-lg border border-line bg-raised p-5 shadow-xl data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-top-2", className)} {...props}>
        {children}
      </Primitive.Content>
    </Primitive.Portal>
  );
}
export function DialogTitle({ className, ...props }: ComponentProps<typeof Primitive.Title>) {
  return <Primitive.Title className={cn("text-base font-semibold", className)} {...props} />;
}
export function DialogDescription({ className, ...props }: ComponentProps<typeof Primitive.Description>) {
  return <Primitive.Description className={cn("mt-1.5 text-muted-foreground", className)} {...props} />;
}

export function SheetContent({ className, children, title, ...props }: ComponentProps<typeof Primitive.Content> & { title: string }) {
  return (
    <Primitive.Portal>
      <Overlay />
      <Primitive.Content aria-describedby={undefined} className={cn("fixed inset-y-0 left-0 z-50 w-64 border-r bg-card p-3 data-[state=open]:animate-in data-[state=open]:slide-in-from-left", className)} {...props}>
        <Primitive.Title className="sr-only">{title}</Primitive.Title>
        {children}
        <Primitive.Close aria-label="Close menu" className="absolute top-3 right-3 grid size-9 place-items-center rounded-md text-muted-foreground hover:bg-muted"><X className="size-4" /></Primitive.Close>
      </Primitive.Content>
    </Primitive.Portal>
  );
}
