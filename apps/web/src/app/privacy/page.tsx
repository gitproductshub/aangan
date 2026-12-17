import type { Metadata } from "next";
import { PolicyPage } from "../legal/PolicyPage";

export const metadata: Metadata = {
  title: "Aangan · Privacy Policy",
};

export default function Page() {
  return <PolicyPage kind="privacy" />;
}
