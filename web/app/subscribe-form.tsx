"use client";

import { useState } from "react";

type Status = "idle" | "sending" | "sent" | "error";

/** Signup for the game-day email. Sends a confirmation link; nothing is stored until it is clicked. */
export function SubscribeForm() {
  const [status, setStatus] = useState<Status>("idle");
  const [message, setMessage] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setStatus("sending");
    try {
      const response = await fetch("/api/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: form.get("email"), website: form.get("website") }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        setMessage(data?.error ?? "Something went wrong. Please try again.");
        setStatus("error");
        return;
      }
      setStatus("sent");
    } catch {
      setMessage("Something went wrong. Please try again.");
      setStatus("error");
    }
  }

  return (
    <div className="rounded-xl border border-line bg-surface p-4 sm:flex sm:items-center sm:justify-between sm:gap-6">
      <div>
        <h3 className="text-sm font-semibold">Get the slate by email</h3>
        <p className="mt-0.5 text-sm text-ink-2">
          One email on game-day mornings: every pick, and the game where the model and the market disagree most.
        </p>
      </div>
      {status === "sent" ? (
        <p role="status" className="mt-3 text-sm font-medium sm:mt-0">Check your inbox for a confirmation link.</p>
      ) : (
        <form onSubmit={submit} className="mt-3 sm:mt-0 sm:shrink-0">
          <div className="flex gap-2">
            <label className="sr-only" htmlFor="subscribe-email">Email address</label>
            <input id="subscribe-email" name="email" type="email" required autoComplete="email" placeholder="you@example.com"
              className="w-full min-w-0 rounded-md border border-line bg-page px-3 py-2 text-sm sm:w-56" />
            {/* Honeypot: hidden from people, tempting to bots. */}
            <input name="website" type="text" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
            <button type="submit" disabled={status === "sending"}
              className="shrink-0 rounded-md bg-model px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
              {status === "sending" ? "Sending…" : "Sign up"}
            </button>
          </div>
          {status === "error" && <p role="alert" className="mt-2 text-xs text-critical">{message}</p>}
        </form>
      )}
    </div>
  );
}
