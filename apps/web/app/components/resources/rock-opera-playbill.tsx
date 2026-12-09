import type { ShowFile } from "@bip/domain";
import { Download } from "lucide-react";
import { ShowPhotos } from "~/components/show/show-photos";
import { CONTENT_LINK_CLASS } from "~/lib/interaction-styles";
import { cn } from "~/lib/utils";

interface RockOperaPlaybillProps {
  pages: ShowFile[];
  pdfUrl: string;
}

// Scanned program pages in the show-photo strip and lightbox, plus the whole program as one PDF.
export function RockOperaPlaybill({ pages, pdfUrl }: RockOperaPlaybillProps) {
  return (
    <div className="space-y-3">
      <ShowPhotos photos={pages} />
      <a href={pdfUrl} className={cn(CONTENT_LINK_CLASS, "inline-flex items-center gap-2 text-sm")}>
        <Download className="h-4 w-4" aria-hidden />
        Download the playbill (PDF, {pages.length} pages)
      </a>
    </div>
  );
}
