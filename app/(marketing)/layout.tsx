import type { ReactNode } from "react";
import { ElectrifiedBackground } from "@/app/_components/electrified-background";
import { SiteFooter, SiteHeader } from "@/app/_components/site-chrome";

export default function MarketingLayout({ children }: { readonly children: ReactNode }) {
  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden">
      <ElectrifiedBackground />
      <div className="relative z-10 flex min-h-dvh flex-col">
        <SiteHeader />
        <div className="flex flex-1 flex-col">{children}</div>
        <SiteFooter />
      </div>
    </div>
  );
}
