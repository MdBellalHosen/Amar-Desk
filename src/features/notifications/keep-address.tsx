"use client";

import { useEffect } from "react";
import { keepAddress } from "./browser";

export function KeepAddress() {
  useEffect(() => {
    keepAddress().catch(() => {
      // Next time the app opens is soon enough.
    });
  }, []);
  return null;
}
