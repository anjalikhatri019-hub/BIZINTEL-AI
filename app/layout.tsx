import type { Metadata } from "next";
import "./globals.css";
import Workspace from "./workspace";
export const metadata: Metadata = {
  title: "BIZINTEL AI | Business analytics",
  description:
    "Explore business data, check for errors, forecast trends and share reports.",
  icons: { icon: "/favicon.svg" },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body><Workspace>{children}</Workspace></body>
    </html>
  );
}
