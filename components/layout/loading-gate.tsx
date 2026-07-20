"use client";

import type { ReactNode } from "react";
import { useEffect } from "react";
import { ensureLandingDemoRoom } from "@/lib/storage";

export function LoadingGate({ children }: { children: ReactNode }) {
  useEffect(() => {
    ensureLandingDemoRoom();
  }, []);

  return children;
}
