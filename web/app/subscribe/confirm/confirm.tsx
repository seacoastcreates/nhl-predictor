"use client";

import Link from "next/link";
import { useState } from "react";

type Status = "idle" | "sending" | "done" | "error";

export function Confirm({ token }: { token: string }) {
  const [status, setStatus] = useState<Status>(token ? "idle" : "error");
  const [message, setMessage] = useState("This confirmation link is incomplete. Sign up again to get a new one.");

  async function confirm() {
    setStatus("sending");
    try {
      const response = await fetch("/api/subscribe/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        setMessage(data?.error ?? "Something went wrong. Please try again.");
        setStatus("error");
        return;
      }
      setStatus("done");
    } catch {
      setMessage("Something went wrong. Please try again.");
      setStatus("error");
    }
  }

  if (status === "done") {
    return (
      <>
        <h1 className="text-3xl font-semibold tracking-tight">You&apos;re signed up.</h1>
        <p className="mt-3 text-ink-2">The next game-day slate will land in your inbox. Every email has an unsubscribe link.</p>
        <p className="mt-6"><Link href="/" className="font-medium text-model hover:underline">See today&apos;s slate →</Link></p>
      </>
    );
  }
  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">Confirm your signup.</h1>
      <p className="mt-3 text-ink-2">One email on game-day mornings with the model&apos;s picks. Nothing else.</p>
      {status === "error" ? (
        <p role="alert" className="mt-6 text-sm text-critical">{message}</p>
      ) : (
        <button type="button" onClick={confirm} disabled={status === "sending"}
          className="mt-6 rounded-md bg-model px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60">
          {status === "sending" ? "Confirming…" : "Confirm signup"}
        </button>
      )}
    </>
  );
}
