import type { Metadata } from "next";
import { Suspense } from "react";
import { Confirm } from "./confirm";

export const metadata: Metadata = { title: "Confirm your signup | Open Net", robots: { index: false } };

async function Token({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token } = await searchParams;
  return <Confirm token={typeof token === "string" ? token : ""} />;
}

export default function ConfirmPage({ searchParams }: PageProps<"/subscribe/confirm">) {
  return (
    <main className="mx-auto w-full max-w-xl px-5 pb-20 pt-16">
      <Suspense fallback={null}>
        <Token searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
