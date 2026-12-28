import { ToggleGroup as Primitive } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function ToggleGroup({ className, ...props }: ComponentProps<typeof Primitive.Root>) {
  return <Primitive.Root className={cn("flex flex-wrap gap-1", className)} {...props} />;
}
export function ToggleGroupItem({ className, ...props }: ComponentProps<typeof Primitive.Item>) {
  return <Primitive.Item className={cn("inline-flex h-8 items-center gap-1.5 rounded-md border border-transparent px-2.5 text-[13px] text-muted-foreground transition-colors hover:text-foreground data-[state=on]:border-line data-[state=on]:bg-raised data-[state=on]:text-foreground [&_svg]:size-3.5", className)} {...props} />;
}
