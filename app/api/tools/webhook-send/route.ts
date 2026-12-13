import { NextRequest, NextResponse } from "next/server";
import { verifyTurnstileToken } from "@/lib/turnstile";
import { isValidDiscordWebhookUrl, normalizeSafeHttpUrl } from "@/lib/urlValidation";
import { checkRateLimit, getClientIpFromHeaders } from "@/lib/rateLimit";

export async function POST(request: NextRequest) {
  try {
    const clientIp = getClientIpFromHeaders(request.headers);
    const rate = checkRateLimit(`webhook_send:${clientIp}`, 15, 5 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many webhook requests. Please wait a few minutes." },
        { status: 429 }
      );
    }

    const body = await request.json();
    const { webhookUrl, username, avatar_url, content, embeds, turnstileToken } = body;

    const turnstileCheck = await verifyTurnstileToken(
      turnstileToken,
      clientIp !== "unknown" ? clientIp : undefined
    );
    if (!turnstileCheck.success) {
      return NextResponse.json(
        { error: "Cloudflare verification failed. Please complete the security check." },
        { status: 403 }
      );
    }

    if (!webhookUrl || typeof webhookUrl !== "string") {
      return NextResponse.json(
        { error: "Webhook URL is required." },
        { status: 400 }
      );
    }

    if (!isValidDiscordWebhookUrl(webhookUrl)) {
      return NextResponse.json(
        { error: "Invalid Discord webhook URL format. Must be an official https://discord.com/api/webhooks/<id>/<token> URL." },
        { status: 400 }
      );
    }

    if (!content && (!embeds || embeds.length === 0)) {
      return NextResponse.json(
        { error: "Please enter a message or an embed." },
        { status: 400 }
      );
    }

    const payload: any = {};
    if (content) payload.content = content;
    if (username) payload.username = username;
    if (avatar_url) {
      const safeAvatar = normalizeSafeHttpUrl(avatar_url, false);
      if (!safeAvatar) {
        return NextResponse.json(
          { error: "Invalid avatar_url. Must be a valid https:// URL." },
          { status: 400 }
        );
      }
      payload.avatar_url = safeAvatar;
    }
    if (embeds && embeds.length > 0) payload.embeds = embeds;

    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    if (res.status === 204 || res.status === 200) {
      return NextResponse.json({ success: true, message: "Message sent successfully!" });
    }

    const errorData = await res.json().catch(() => ({}));
    return NextResponse.json(
      { error: errorData.message || `Discord API returned error code ${res.status}` },
      { status: res.status }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: "Failed to deliver webhook: " + err.message },
      { status: 500 }
    );
  }
}
