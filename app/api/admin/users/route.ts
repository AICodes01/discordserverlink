import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

const ALLOWED_ROLES = new Set(["USER", "MODERATOR", "ADMIN"]);

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    const role = (session?.user as any)?.role;
    const isBanned = (session?.user as any)?.banned;
    if (isBanned || role !== "ADMIN") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const users = await prisma.user.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        email: true,
        image: true,
        username: true,
        role: true,
        banned: true,
        createdAt: true,
        _count: {
          select: {
            servers: true,
            reviews: true,
          },
        },
      },
    });

    return NextResponse.json({ users });
  } catch (error) {
    console.error("Admin users GET error:", error);
    return NextResponse.json({ error: "Failed to fetch users" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    const currentAdminRole = (session?.user as any)?.role;
    const isBanned = (session?.user as any)?.banned;
    if (isBanned || currentAdminRole !== "ADMIN") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const { userId, role, banned } = await req.json();

    if (!userId || typeof userId !== "string") {
      return NextResponse.json({ error: "User ID required" }, { status: 400 });
    }

    const updateData: { role?: string; banned?: boolean } = {};
    if (role !== undefined) {
      if (typeof role !== "string" || !ALLOWED_ROLES.has(role)) {
        return NextResponse.json({ error: "Invalid role specified" }, { status: 400 });
      }
      updateData.role = role;
    }
    if (typeof banned === "boolean") {
      updateData.banned = banned;
    }

    const updatedUser = await prisma.user.update({
      where: { id: userId },
      data: updateData,
      select: {
        id: true,
        name: true,
        email: true,
        image: true,
        username: true,
        role: true,
        banned: true,
        createdAt: true,
      },
    });

    return NextResponse.json({ success: true, user: updatedUser });
  } catch (error) {
    console.error("Admin users PATCH error:", error);
    return NextResponse.json({ error: "Failed to update user" }, { status: 500 });
  }
}
