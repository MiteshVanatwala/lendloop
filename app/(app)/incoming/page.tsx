import type { Metadata } from "next";
import { IncomingRequests } from "@/components/incoming-requests";

export const metadata: Metadata = { title: "Incoming requests" };

export default function Page() {
  return <IncomingRequests />;
}
