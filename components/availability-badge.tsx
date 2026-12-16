import type { Availability } from "@/convex/lib/availability";
import { formatDay } from "@/lib/dates";
import { Badge } from "./ui";

export function AvailabilityBadge({ value }: { value: Availability }) {
  switch (value.state) {
    case "available":
      return <Badge tone="green">Available</Badge>;
    case "reserved":
      return <Badge tone="amber">Reserved from {formatDay(value.from)}</Badge>;
    case "on_loan":
      return value.overdue ? (
        <Badge tone="red">On loan, overdue</Badge>
      ) : (
        <Badge tone="neutral">On loan until {formatDay(value.until)}</Badge>
      );
  }
}
