const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: corsHeaders });

async function sha256(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return json({ message: "Method not allowed." }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    console.error("Auth OTP function is missing required Supabase environment variables.");
    return json({ message: "Verification service is temporarily unavailable." }, 503);
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return json({ message: "Invalid request body." }, 400);
  }

  const action = String(body.action || "");
  const email = String(body.email || "").trim().toLowerCase();
  const allowedActions = new Set([
    "signup",
    "signin",
    "oauth",
    "resend-signup",
    "resend-signin",
    "recover",
    "resend-recovery",
    "reauth",
  ]);

  if (!allowedActions.has(action)) {
    return json({ message: "Unsupported verification action." }, 400);
  }
  if (
    email.length > 320 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    return json({ message: "Enter a valid email address." }, 400);
  }

  if (action === "signup") {
    const password = String(body.password || "");
    const metadata = body.data;
    if (password.length < 8 || password.length > 128) {
      return json({ message: "Password must contain between 8 and 128 characters." }, 400);
    }
    if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
      return json({ message: "Signup details are missing." }, 400);
    }
  }
  if (action === "oauth") {
    const authorization = request.headers.get("Authorization") || "";
    if (!authorization.startsWith("Bearer ")) {
      return json({ message: "Complete provider sign-in before requesting an email code." }, 401);
    }
    try {
      const identityResponse = await fetch(supabaseUrl + "/auth/v1/user", {
        headers: { "apikey": anonKey, "Authorization": authorization },
      });
      const identity = await identityResponse.json().catch(() => ({}));
      const linkedProviders = Array.isArray(identity.app_metadata?.providers)
        ? identity.app_metadata.providers
        : identity.identities?.map((item: { provider?: string }) => item.provider) || [];
      const hasSupportedProvider = linkedProviders.some((provider: string) =>
        ["google", "apple", "github"].includes(provider)
      );
      if (
        !identityResponse.ok ||
        String(identity.email || "").trim().toLowerCase() !== email ||
        !hasSupportedProvider
      ) {
        return json({ message: "A matching verified provider session is required." }, 401);
      }
    } catch (error) {
      console.error("OAuth identity verification failed:", error);
      return json({ message: "We couldn't verify your provider session. Please try again." }, 503);
    }
  }

  if (action === "signin") {
    const password = String(body.password || "");
    if (password.length < 8 || password.length > 128) {
      return json({ message: "Enter your account password." }, 400);
    }

    try {
      const passwordResponse = await fetch(
        `${supabaseUrl}/auth/v1/token?grant_type=password`,
        {
          method: "POST",
          headers: {
            "apikey": anonKey,
            "Authorization": "Bearer " + anonKey,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ email, password }),
        },
      );

      if (!passwordResponse.ok) {
        await passwordResponse.text();
        return json({
          authError: {
            message: "Email or password is incorrect.",
            code: "invalid_credentials",
          },
        });
      }

      // Never return or persist the temporary password-auth session.
      await passwordResponse.body?.cancel();
    } catch (error) {
      console.error("Password verification request failed:", error);
      return json({ message: "We couldn't verify your password right now. Please try again." }, 503);
    }
  }


  let reauthHeader = "";
  if (action === "reauth") {
    reauthHeader = request.headers.get("Authorization") || "";
    if (!reauthHeader.startsWith("Bearer ")) {
      return json({ message: "Sign in again before requesting an account-security code." }, 401);
    }
    try {
      const identityResponse = await fetch(supabaseUrl + "/auth/v1/user", {
        headers: { "apikey": anonKey, "Authorization": reauthHeader },
      });
      const identity = await identityResponse.json().catch(() => ({}));
      if (!identityResponse.ok || String(identity.email || "").toLowerCase() !== email) {
        return json({ message: "Your active account could not be verified. Sign in again." }, 401);
      }
    } catch {
      return json({ message: "We couldn't verify your active session. Please try again." }, 503);
    }
  }

  const emailHash = await sha256(email);
  let reservationResponse: Response;
  try {
    reservationResponse = await fetch(
      `${supabaseUrl}/rest/v1/rpc/reserve_auth_otp_slot`,
      {
        method: "POST",
        headers: {
          "apikey": serviceRoleKey,
          "Authorization": `Bearer ${serviceRoleKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ p_email_hash: emailHash }),
      },
    );
  } catch (error) {
    console.error("Unable to reach the OTP rate limiter:", error);
    return json({ message: "Verification service is temporarily unavailable. Please try again." }, 503);
  }

  if (!reservationResponse.ok) {
    console.error("OTP rate limiter rejected the request:", await reservationResponse.text());
    return json({ message: "Verification service is temporarily unavailable. Please try again." }, 503);
  }

  const reservation = await reservationResponse.json();
  const slot = Array.isArray(reservation) ? reservation[0] : reservation;
  if (!slot?.allowed) {
    return json({
      rateLimited: true,
      retryAfterSeconds: Math.max(1, Number(slot?.retry_after_seconds) || 60),
      message: "A code was recently sent to this email address. Please wait before requesting another.",
    });
  }

  let endpoint: string;
  let authPayload: Record<string, unknown>;
  switch (action) {
    case "signup":
      endpoint = "/auth/v1/signup";
      authPayload = {
        email,
        password: String(body.password),
        data: body.data,
      };
      break;
    case "signin":
    case "oauth":
    case "resend-signin":
      endpoint = "/auth/v1/otp";
      authPayload = { email, create_user: false };
      break;
    case "resend-signup":
      endpoint = "/auth/v1/resend";
      authPayload = { email, type: "signup" };
      break;
    case "recover":
    case "resend-recovery":
      endpoint = "/auth/v1/recover";
      authPayload = { email };
      break;
    case "reauth":
      endpoint = "/auth/v1/reauthenticate";
      authPayload = {};
      break;
    default:
      return json({ message: "Unsupported verification action." }, 400);
  }

  try {
    const authResponse = await fetch(`${supabaseUrl}${endpoint}`, {
      method: "POST",
      headers: {
        "apikey": anonKey,
        "Authorization": action === "reauth" ? reauthHeader : "Bearer " + anonKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(authPayload),
    });
    const authData = await authResponse.json().catch(() => ({}));

    if (!authResponse.ok) {
      return json({
        authError: {
          message: authData.msg || authData.message || authData.error_description || "We couldn't send your verification code.",
          code: authData.code || authData.error_code || "",
        },
        cooldownSeconds: 60,
      });
    }

    return json({ authData, cooldownSeconds: 60 });
  } catch (error) {
    console.error("Supabase Auth OTP request failed:", error);
    return json({ message: "We couldn't contact the verification service. Please try again." }, 503);
  }
});
