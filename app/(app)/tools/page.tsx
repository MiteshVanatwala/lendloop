import type { Metadata } from "next";
import { BrowseTools } from "@/components/browse-tools";

export const metadata: Metadata = { title: "Browse tools" };

export default function Page() {
  return <BrowseTools />;
}
