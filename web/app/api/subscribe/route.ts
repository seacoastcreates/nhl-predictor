import { createHash } from "node:crypto";
import { Resend } from "resend";
import { createSubscribeToken, signupAllowed, slateEmailConfig } from "@/lib/subscribe";

// Step one of the slate email signup (double opt-in): email the address a
// confirmation link. Nobody is added to the list here; that happens in
// ./confirm once the owner of the address clicks through.

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const noStore = { "Cache-Control": "no-store" };
const SIGNUPS_PER_HOUR = 5;
const reply = (body: object, status = 200) => Response.json(body, { status, headers: noStore });

export async function POST(request: Request) {
  // Only this site's own form may post here.
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== new URL(request.url).host) return reply({ error: "Invalid request." }, 403);

  let body: { email?: unknown; website?: unknown };
  try {
    body = await request.json();
  } catch {
    return reply({ error: "Invalid request." }, 400);
  }
  // Honeypot: real visitors never see or fill this field.
  if (typeof body.website === "string" && body.website.trim() !== "") return reply({ ok: true });

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!EMAIL.test(email) || email.length > 254) return reply({ error: "Enter a valid email address." }, 400);

  const config = slateEmailConfig();
  if (!config) {
    console.error("Slate email signup is not configured: RESEND_API_KEY, RESEND_SLATE_FROM or RESEND_SLATE_SEGMENT_ID is missing.");
    return reply({ error: "Signups are not available right now." }, 503);
  }

  // Without a limit, a script could use the form to send confirmation emails
  // to strangers. If the check itself fails, refuse rather than send unmetered.
  const ip = request.headers.get("x-real-ip")?.trim() || request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  try {
    if (!(await signupAllowed(ip, config.apiKey, SIGNUPS_PER_HOUR))) {
      return reply({ error: "Too many signups from this connection. Please try again in an hour." }, 429);
    }
  } catch (error) {
    console.error("Slate email rate limit check failed:", error);
    return reply({ error: "Signups are not available right now." }, 503);
  }

  const token = createSubscribeToken(email, config.apiKey);
  const link = `${new URL(request.url).origin}/subscribe/confirm?token=${encodeURIComponent(token)}`;
  const html = `<!doctype html><html><body style="margin:0;background:#f6f5f1;padding:32px 16px;font-family:-apple-system,'Segoe UI',Arial,sans-serif;color:#191919">
<div style="max-width:520px;margin:0 auto">
  <p style="font-size:13px;font-weight:700;letter-spacing:.1em;margin:0 0 20px">OPEN <span style="color:#257de0">NET</span></p>
  <h1 style="font-size:26px;line-height:1.2;font-weight:600;letter-spacing:-.02em;margin:0 0 14px">Confirm your signup</h1>
  <p style="font-size:16px;line-height:1.55;color:#555;margin:0 0 24px">Someone asked to get Open Net's NHL predictions by email on game days, using this address. If that was you, confirm below.</p>
  <p style="margin:0 0 28px"><a href="${link}" style="display:inline-block;background:#257de0;color:#fff;font-size:15px;font-weight:600;text-decoration:none;padding:13px 24px;border-radius:8px">Confirm signup</a></p>
  <p style="font-size:13px;line-height:1.5;color:#555;margin:0">If it wasn't you, ignore this email and you won't hear from us. The link works for 7 days.</p>
</div></body></html>`;
  const text = `Confirm your signup\n\nSomeone asked to get Open Net's NHL predictions by email on game days, using this address. If that was you, confirm here:\n\n${link}\n\nIf it wasn't you, ignore this email and you won't hear from us. The link works for 7 days.`;

  const sent = await new Resend(config.apiKey).emails.send(
    { from: config.from, to: [email], subject: "Confirm your Open Net signup", html, text },
    // One confirmation email a day per address, however often the form is submitted.
    { idempotencyKey: `open-net-confirm/${createHash("sha256").update(token).digest("hex")}` },
  );
  if (sent.error) {
    console.error("Slate email confirmation failed:", sent.error.message);
    return reply({ error: "Could not send the confirmation email. Please try again." }, 502);
  }
  return reply({ ok: true });
}
