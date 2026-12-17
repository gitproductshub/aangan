import type { Metadata } from "next";
import { PolicyPage } from "../legal/PolicyPage";

export const metadata: Metadata = {
  title: "Aangan · Terms & Conditions",
};

export default function Page() {
  return <PolicyPage kind="terms" />;
}
