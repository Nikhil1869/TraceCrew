import { Switch as Primitive } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Switch({ className, ...props }: ComponentProps<typeof Primitive.Root>) {
  return (
    <Primitive.Root className={cn("inline-flex h-6 w-10 shrink-0 items-center rounded-full border border-line bg-muted p-0.5 transition-colors data-[state=checked]:border-trace data-[state=checked]:bg-trace-fill disabled:opacity-50", className)} {...props}>
      <Primitive.Thumb className="block size-4.5 rounded-full bg-foreground transition-transform data-[state=checked]:translate-x-4 data-[state=checked]:bg-background" />
    </Primitive.Root>
  );
}
