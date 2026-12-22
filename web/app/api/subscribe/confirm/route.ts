import { Resend } from "resend";
import { slateEmailConfig, verifySubscribeToken } from "@/lib/subscribe";

// Step two of the signup: the address owner pressed Confirm on
// /subscribe/confirm. This is a POST from that page, not a GET on the emailed
// link, so mail scanners that pre-open links cannot confirm for someone.

const noStore = { "Cache-Control": "no-store" };
const reply = (body: object, status = 200) => Response.json(body, { status, headers: noStore });

export async function POST(request: Request) {
  let body: { token?: unknown };
  try {
    body = await request.json();
  } catch {
    return reply({ error: "Invalid request." }, 400);
  }
  const config = slateEmailConfig();
  if (!config) return reply({ error: "Signups are not available right now." }, 503);

  const email = typeof body.token === "string" ? verifySubscribeToken(body.token, config.apiKey) : null;
  if (!email) return reply({ error: "This confirmation link is invalid or has expired. Sign up again to get a new one." }, 400);

  const resend = new Resend(config.apiKey);
  const created = await resend.contacts.create({ email, unsubscribed: false, segments: [{ id: config.segmentId }] });
  if (created.error) {
    // Most likely already a contact. The owner has just proved the address is
    // theirs, so add it to the segment and clear any earlier unsubscribe.
    const added = await resend.contacts.segments.add({ email, segmentId: config.segmentId });
    const updated = await resend.contacts.update({ email, unsubscribed: false });
    if (added.error && updated.error) {
      console.error("Slate email confirm failed:", created.error.message, "/", added.error.message);
      return reply({ error: "Could not confirm that address. Please try again." }, 502);
    }
  }
  return reply({ ok: true });
}
