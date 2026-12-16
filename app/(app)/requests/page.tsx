import type { Metadata } from "next";
import { MyRequests } from "@/components/my-requests";

export const metadata: Metadata = { title: "My requests" };

export default function Page() {
  return <MyRequests />;
}
