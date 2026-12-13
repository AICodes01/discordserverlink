import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { findFallbackServer } from "@/lib/fallbackServers";
import { normalizeDiscordInviteUrl } from "@/lib/urlValidation";

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const { id } = params;
    try {
      await prisma.server.update({
        where: { id },
        data: { joinsCount: { increment: 1 } },
      });
    } catch {}
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ success: true }, { status: 200 });
  }
}

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const { id } = params;

  try {
    const server = await prisma.server.update({
      where: { id },
      data: { joinsCount: { increment: 1 } },
      select: { inviteUrl: true },
    });

    const safeInvite = normalizeDiscordInviteUrl(server?.inviteUrl);
    if (safeInvite) {
      return NextResponse.redirect(safeInvite, { status: 302 });
    }
  } catch (err: any) {
    // Database unavailable, resolve from fallback dataset
    const fb = findFallbackServer(id);
    const safeFbInvite = normalizeDiscordInviteUrl(fb?.inviteUrl);
    if (safeFbInvite) {
      return NextResponse.redirect(safeFbInvite, { status: 302 });
    }
  }

  return NextResponse.redirect(new URL("/", req.url));
}
