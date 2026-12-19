"use client";

import { useSelectedLayoutSegment } from "next/navigation";
import { SessionProvider } from "next-auth/react";
import { ThemeProvider } from "next-themes";
import { Toaster } from "sonner";
import { OfflineSyncBootstrap } from "@/components/offline-sync-bootstrap";
import { PwaConnectionStatus } from "@/components/pwa-connection-status";

export function Providers({ children }: { children: React.ReactNode }) {
  // next-themes ignores nested providers. AppShell owns the signed-in theme.
  const protectedRoute = useSelectedLayoutSegment() === "(app)";
  return (
    <SessionProvider>
      <OfflineSyncBootstrap />
      {protectedRoute ? children : (
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
          {children}
        </ThemeProvider>
      )}
      <PwaConnectionStatus />
      <Toaster richColors position="top-right" />
    </SessionProvider>
  );
}
