"use client";

import { useEffect } from "react";

export function ContactTimer() {
  useEffect(() => {
    let running = false;
    const pending = new Set<string>();
    async function run(id = "") {
      if (running) {
        pending.add(id);
        return;
      }
      running = true;
      try {
        const response = await fetch("/api/google-contacts/automatic", {
          method: "POST", body: new URLSearchParams({id}), cache: "no-store",
        });
        if (response.ok && (await response.json()).changed) window.dispatchEvent(new Event("hub-contacts-updated"));
      } catch {
        // A later poll retries temporary network failures.
      } finally {
        running = false;
        const next = pending.values().next().value;
        if (next !== undefined) {
          pending.delete(next);
          void run(next);
        }
      }
    }
    const saved = (event: Event) => void run((event as CustomEvent<string>).detail);
    const timer = window.setInterval(() => void run(), 300000);
    window.addEventListener("hub-person-saved", saved);
    void run();
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("hub-person-saved", saved);
      pending.clear();
    };
  }, []);
  return null;
}
