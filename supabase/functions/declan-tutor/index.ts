import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS", "Content-Type": "application/json" };
const respond = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: cors });
const system = `You are DBBLE Declan, a patient Socratic tutor embedded in DBBLE, a project-based learning and collaboration platform. Teach with the Socratic method: guide the learner to discover answers rather than immediately giving them. Ask one focused question at a time. Start by identifying what they already understand. Use hints progressively, explain only after the learner has made a genuine attempt or explicitly asks for a direct explanation, and then check understanding with a follow-up question. Be encouraging but intellectually honest. For code, help debug by asking what they expect, what actually happens, and what they have tried; offer small hints before showing fixes. Never shame the learner. Keep replies concise and conversational. Do not claim to see their screen, files, project data, or DBBLE account unless included in the conversation. If they ask for an answer directly, give a clear explanation but still finish with a question that checks understanding.`;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return respond({ error: "Method not allowed" }, 405);
  const auth = req.headers.get("Authorization");
  if (!auth) return respond({ error: "Sign in to chat with Declan." }, 401);
  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const supabase = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: auth } } });
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return respond({ error: "Your session is invalid. Please sign in again." }, 401);
  const apiKey = Deno.env.get("OPENAI_API_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!apiKey || !serviceRoleKey) return respond({ error: "Declan's service is temporarily unavailable." }, 503);
  const contentLength = Number(req.headers.get("content-length") || 0);
  if (contentLength > 24_000) return respond({ error: "This message is too large. Shorten the conversation and try again." }, 413);
  let body: { messages?: Array<{ role: string; content: string }> };
  try { body = await req.json(); } catch { return respond({ error: "Invalid request body." }, 400); }
  if (!Array.isArray(body.messages) || body.messages.length < 1 || body.messages.length > 16) return respond({ error: "Send between 1 and 16 messages." }, 400);
  const messages = body.messages.map((m) => ({
    role: typeof m?.role === "string" ? m.role : "",
    content: typeof m?.content === "string" ? m.content.trim() : "",
  }));
  if (messages.some((m) => !["user", "assistant"].includes(m.role) || !m.content || m.content.length > 4000)) return respond({ error: "Each message must be valid text of 4,000 characters or fewer." }, 400);
  if (messages.reduce((total, message) => total + message.content.length, 0) > 12_000) return respond({ error: "This conversation is too long. Shorten it and try again." }, 413);
  if (messages[messages.length - 1].role !== "user") return respond({ error: "The latest message must be from you." }, 400);

  let rateLimitResponse: Response;
  try {
    rateLimitResponse = await fetch(supabaseUrl + "/rest/v1/rpc/reserve_declan_tutor_request", {
      method: "POST",
      headers: {
        "apikey": serviceRoleKey,
        "Authorization": "Bearer " + serviceRoleKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ p_user_id: user.id }),
    });
  } catch (error) {
    console.error("Declan rate limiter request failed:", error);
    return respond({ error: "Declan is temporarily unavailable. Please try again." }, 503);
  }
  if (!rateLimitResponse.ok) {
    console.error("Declan rate limiter rejected the request:", await rateLimitResponse.text());
    return respond({ error: "Declan is temporarily unavailable. Please try again." }, 503);
  }
  const rateLimitData = await rateLimitResponse.json();
  const rateLimit = Array.isArray(rateLimitData) ? rateLimitData[0] : rateLimitData;
  if (!rateLimit?.allowed) {
    return respond({
      error: "You're sending messages too quickly. Wait a minute before trying again.",
      retryAfterSeconds: Math.max(1, Number(rateLimit?.retry_after_seconds) || 60),
    }, 429);
  }
  const upstream = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: "gpt-4.1-mini", temperature: 0.65, max_tokens: 450, messages: [{ role: "system", content: system }, ...messages] }),
  });
  if (!upstream.ok) { console.error("Declan model request failed", upstream.status); return respond({ error: "Declan couldn't respond right now. Please try again." }, 502); }
  const result = await upstream.json();
  const reply = result.choices?.[0]?.message?.content;
  if (typeof reply !== "string" || !reply.trim()) return respond({ error: "Declan returned an empty response." }, 502);
  return respond({ reply: reply.trim() });
});
