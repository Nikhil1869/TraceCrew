import { Slider as Primitive } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Slider({ className, "aria-label": label, ...props }: ComponentProps<typeof Primitive.Root>) {
  return (
    <Primitive.Root className={cn("relative flex h-6 w-full touch-none items-center", className)} {...props}>
      <Primitive.Track className="relative h-1 grow rounded-full bg-line">
        <Primitive.Range className="absolute h-full rounded-full bg-trace-fill" />
      </Primitive.Track>
      <Primitive.Thumb aria-label={label} className="block size-4 rounded-full border-2 border-trace-fill bg-background" />
    </Primitive.Root>
  );
}
