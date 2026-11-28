import { stageDef, stageOf, statusLabel, INQUIRY_ACTIVE_DAYS } from "@/lib/constants";
import { daysSince } from "@/lib/time";
import { Badge } from "./ui";

export function StatusBadge({ status, withStage }: { status: string; withStage?: boolean }) {
  const st = stageDef(stageOf(status));
  return (
    <Badge color={st.color}>
      {withStage && <span className="opacity-70">{st.label} ·</span>}
      {statusLabel(status)}
    </Badge>
  );
}

export function FreshnessBadge({ createdAt }: { createdAt: Date }) {
  const d = daysSince(createdAt);
  return d <= INQUIRY_ACTIVE_DAYS ? <Badge color="brand">פניה פעילה · {d} ימים</Badge> : <Badge>פניה ישנה · {d} ימים</Badge>;
}
