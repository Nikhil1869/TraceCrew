import { Command as Primitive } from "cmdk";
import { Search } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Command({ className, ...props }: ComponentProps<typeof Primitive>) {
  return <Primitive className={cn("flex flex-col overflow-hidden", className)} {...props} />;
}
export function CommandInput(props: ComponentProps<typeof Primitive.Input>) {
  return (
    <div className="flex items-center gap-2.5 border-b px-4">
      <Search className="size-4 text-muted-foreground" />
      <Primitive.Input className="h-12 w-full bg-transparent text-[15px] outline-none placeholder:text-muted-foreground" {...props} />
    </div>
  );
}
export function CommandList(props: ComponentProps<typeof Primitive.List>) {
  return <Primitive.List className="max-h-80 overflow-y-auto p-1.5" {...props} />;
}
export function CommandEmpty(props: ComponentProps<typeof Primitive.Empty>) {
  return <Primitive.Empty className="px-3 py-8 text-center text-muted-foreground" {...props} />;
}
export function CommandGroup(props: ComponentProps<typeof Primitive.Group>) {
  return <Primitive.Group className="[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:text-muted-foreground" {...props} />;
}
export function CommandItem({ className, ...props }: ComponentProps<typeof Primitive.Item>) {
  return <Primitive.Item className={cn("flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 data-[selected=true]:bg-muted [&_svg]:size-4 [&_svg]:text-muted-foreground", className)} {...props} />;
}
