"use client";

import { useEffect, useState } from "react";
import { agoText } from "../lib/status";
import { useT } from "./LangProvider";

// "25 minutes ago", kept current while the page stays open
export default function Ago({ isoUtc, initialNow }: { isoUtc: string; initialNow: number }) {
  const t = useT();
  const [now, setNow] = useState(initialNow);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  return <>{agoText(isoUtc, now, t)}</>;
}
