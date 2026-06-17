import type { ReactNode } from "react";
import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";

export function MobileTopBar({
  title,
  subtitle,
  menuOpen,
  onMenuOpenChange,
  sidebar,
}: {
  title: string;
  subtitle?: string;
  menuOpen: boolean;
  onMenuOpenChange: (open: boolean) => void;
  sidebar: ReactNode;
}) {
  return (
    <>
      <header className="md:hidden sticky top-0 z-30 flex items-center gap-3 border-b bg-background/95 backdrop-blur px-4 py-3 safe-area-top">
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="shrink-0 h-10 w-10"
          onClick={() => onMenuOpenChange(true)}
          aria-label="Abrir menu"
        >
          <Menu className="h-5 w-5" />
        </Button>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold truncate">{title}</p>
          {subtitle && <p className="text-[11px] text-muted-foreground truncate">{subtitle}</p>}
        </div>
      </header>
      <Sheet open={menuOpen} onOpenChange={onMenuOpenChange}>
        <SheetContent
          side="left"
          className="p-0 w-[min(100vw,16rem)] border-0 flex flex-col overflow-hidden [&>button]:text-white [&>button]:hover:text-white"
        >
          <SheetTitle className="sr-only">Menu de navegação</SheetTitle>
          <div className="flex-1 min-h-0 flex flex-col">{sidebar}</div>
        </SheetContent>
      </Sheet>
    </>
  );
}
