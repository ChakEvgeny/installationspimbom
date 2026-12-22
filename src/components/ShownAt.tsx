"use client";
import { useEffect, useState } from "react";

// Hidden field with the moment the form appeared; the server ignores forms sent within a few seconds (bots).
export default function ShownAt() {
  const [t, setT] = useState("");
  useEffect(() => setT(String(Date.now())), []);
  return <input type="hidden" name="t" value={t} readOnly />;
}
