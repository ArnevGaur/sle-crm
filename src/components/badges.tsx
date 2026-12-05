import type { EnquiryStage, Priority } from "@/generated/prisma/enums";
import { PRIORITY_LABELS, PRIORITY_STYLES, STAGE_LABELS, STAGE_STYLES } from "@/lib/labels";
import { Badge } from "@/components/ui";

export function StageBadge({ stage }: { stage: EnquiryStage }) {
  return <Badge className={STAGE_STYLES[stage]}>{STAGE_LABELS[stage]}</Badge>;
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  return <Badge className={PRIORITY_STYLES[priority]}>{PRIORITY_LABELS[priority]}</Badge>;
}
