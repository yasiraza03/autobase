import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/text";
import { InteractiveHead, InteractiveRow } from "@/components/manage/table-interactions";
import { SelectionArea } from "@/components/manage/selection";

export async function Table({ children, className, resource, allowChanges }: { children: ReactNode; className?: string; resource?: string; allowChanges?: boolean }) {
  const table = (
    <div className={cn("overflow-x-auto scrollbar-thin", className)}>
      <table className="w-full border-collapse text-[13.5px]">{children}</table>
    </div>
  );
  return resource ? <SelectionArea resource={resource} allowChanges={allowChanges}>{table}</SelectionArea> : table;
}
export function THead({ children }: { children: ReactNode }) {
  return <InteractiveHead>{children}</InteractiveHead>;
}
export function Th({ className, ...p }: ComponentProps<"th">) {
  return <th className={cn("px-4 py-2 font-medium whitespace-nowrap", className)} {...p} />;
}
export function Td({ className, ...p }: ComponentProps<"td">) {
  return <td className={cn("px-4 py-2 align-middle", className)} {...p} />;
}
export function Tr(p: ComponentProps<"tr"> & { href?: string; recordId?: string; recordLabel?: string }) {
  return <InteractiveRow {...p} />;
}
export function TBody({ children }: { children: ReactNode }) {
  return <tbody>{children}</tbody>;
}
