import type { Metadata } from "next";
import "./globals.css";
import { onest } from "@/lib/fonts";
import { AppChrome } from "@/components/layout/AppChrome";
import deMessages from "@/messages/de.json";

export const metadata: Metadata = {
  title: {
    default: deMessages.metadata.title,
    template: "%s | DeliveryWay",
  },
  applicationName: "DeliveryWay",
  description: deMessages.metadata.description,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="de">
      <body className={onest.className}>
        <AppChrome>{children}</AppChrome>
      </body>
    </html>
  );
}
