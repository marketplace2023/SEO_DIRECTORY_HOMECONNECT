import { useEffect, useRef, useState } from "react";
import { useStore } from "@/domain/store";
import { useAuth } from "@/auth/auth-provider";
import { navigate } from "@/lib/navigation";
import type { Language } from "@/domain/types";
import type { EstimateWorkspace } from "@/domain/contractor-estimates";
import { EstimateWorkspacePanel } from "./estimate-workspace";
import { EstimatingWorkflow } from "./estimating-workflow";
import { QuoteDesk } from "./quote-desk";

const path = "/workspace/contractor/proposals";

export function ProposalsPage({
  language,
  requestId,
  estimateId,
  createEstimate,
  contactId,
}: {
  language: Language;
  requestId?: string;
  estimateId?: string;
  createEstimate?: boolean;
  contactId?: string;
}) {
  const { user } = useAuth();
  const { professionalId } = useStore();
  const [workspace, setWorkspace] = useState<EstimateWorkspace>();
  const basic = useRef<HTMLDivElement>(null),
    detailed = useRef<HTMLDivElement>(null);
  const canReadWorkspace = user?.professionalId === professionalId;
  useEffect(() => {
    if (requestId) basic.current?.scrollIntoView({ block: "start" });
    else if (estimateId || createEstimate)
      detailed.current?.scrollIntoView({ block: "start" });
    else window.scrollTo({ top: 0, behavior: "instant" });
  }, [requestId, estimateId, createEstimate]);

  function openWorkspace(selection?: string) {
    if (selection ? estimateId === selection : createEstimate) {
      detailed.current?.scrollIntoView({ block: "start" });
      return;
    }
    navigate(
      path,
      new URLSearchParams(selection ? { estimate: selection } : { new: "1" }),
    );
  }
  return (
    <div className="grid min-w-0 grid-cols-1 gap-5">
      <QuoteDesk
        language={language}
        workspace={workspace}
        canCreate={canReadWorkspace}
        openWorkspace={openWorkspace}
      />
      <div ref={basic} className="min-w-0 scroll-mt-24">
        <EstimatingWorkflow language={language} requestId={requestId} />
      </div>
      {canReadWorkspace && (
        <div ref={detailed} className="min-w-0 scroll-mt-24">
          <EstimateWorkspacePanel
            key={[professionalId, estimateId, createEstimate, contactId].join(
              ":",
            )}
            language={language}
            initialStage={
              createEstimate ? "measurement" : estimateId ? "budget" : "items"
            }
            initialEstimateId={estimateId}
            contactId={contactId}
            onWorkspace={setWorkspace}
          />
        </div>
      )}
    </div>
  );
}
