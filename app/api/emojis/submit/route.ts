import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { verifyTurnstileToken } from "@/lib/turnstile";
import { checkRateLimit, getClientIpFromHeaders } from "@/lib/rateLimit";

const ALLOWED_EXTENSIONS: Record<string, string> = {
  png: "png",
  gif: "gif",
  webp: "webp",
  jpg: "jpg",
  jpeg: "jpg",
};

const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB

function hasValidImageMagicBytes(buf: Buffer, ext: string): boolean {
  if (buf.length < 12) return false;
  if (ext === "png") {
    return (
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47
    );
  }
  if (ext === "gif") {
    const header = buf.subarray(0, 6).toString("ascii");
    return header === "GIF87a" || header === "GIF89a";
  }
  if (ext === "jpg") {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (ext === "webp") {
    return (
      buf.subarray(0, 4).toString("ascii") === "RIFF" &&
      buf.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }
  return false;
}

export async function POST(req: Request) {
  try {
    const clientIp = getClientIpFromHeaders(req.headers);

    const rate = checkRateLimit(`emoji_submit:${clientIp}`, 5, 10 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many emoji submissions. Please try again later." },
        { status: 429 }
      );
    }

    const body = await req.json();
    const {
      name,
      shortcode,
      category,
      submitterName,
      submitterDiscord,
      imageData,
      imageExt,
      turnstileToken,
    } = body;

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

    if (
      !name ||
      !shortcode ||
      !imageData ||
      typeof name !== "string" ||
      typeof shortcode !== "string" ||
      typeof imageData !== "string"
    ) {
      return NextResponse.json(
        { error: "Emoji name, shortcode, and image are required." },
        { status: 400 }
      );
    }

    const rawExt = String(imageExt || "png")
      .replace(/^\./, "")
      .trim()
      .toLowerCase();
    const safeExt = ALLOWED_EXTENSIONS[rawExt];
    if (!safeExt) {
      return NextResponse.json(
        { error: "Invalid file format. Only PNG, GIF, WebP, or JPG images are allowed." },
        { status: 400 }
      );
    }

    // Strict Data URL check (never allow SVG, HTML, or scripts)
    const dataUrlMatch = imageData.match(
      /^data:image\/(png|gif|webp|jpeg|jpg);base64,([A-Za-z0-9+/=]+)$/
    );
    if (!dataUrlMatch) {
      return NextResponse.json(
        { error: "Invalid image encoding. Must be a base64 PNG, GIF, WebP, or JPG." },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(dataUrlMatch[2], "base64");
    if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) {
      return NextResponse.json(
        { error: "Image size must be between 1 byte and 2MB." },
        { status: 400 }
      );
    }

    if (!hasValidImageMagicBytes(buffer, safeExt)) {
      return NextResponse.json(
        { error: "Uploaded file contents do not match the declared image format." },
        { status: 400 }
      );
    }

    const submissionsDir = path.resolve(
      process.cwd(),
      "public",
      "submissions",
      "emojis"
    );
    if (!fs.existsSync(submissionsDir)) {
      fs.mkdirSync(submissionsDir, { recursive: true });
    }

    const submissionId = `sub_${Date.now()}_${Math.random()
      .toString(36)
      .substring(2, 7)}`;
    const fileName = `${submissionId}.${safeExt}`;
    const filePath = path.resolve(submissionsDir, fileName);

    // Ensure resolved path remains strictly inside submissionsDir
    if (!filePath.startsWith(submissionsDir + path.sep)) {
      return NextResponse.json({ error: "Invalid file path." }, { status: 400 });
    }

    fs.writeFileSync(filePath, buffer);

    const logPath = path.resolve(
      process.cwd(),
      "public",
      "submissions",
      "emojis_log.json"
    );
    let log: any[] = [];
    if (fs.existsSync(logPath)) {
      try {
        log = JSON.parse(fs.readFileSync(logPath, "utf8"));
      } catch {
        log = [];
      }
    }

    const newEntry = {
      id: submissionId,
      name: name.trim().slice(0, 64),
      shortcode: shortcode.trim().slice(0, 64),
      category: typeof category === "string" ? category.slice(0, 32) : "memes",
      submitterName:
        typeof submitterName === "string" && submitterName.trim()
          ? submitterName.trim().slice(0, 64)
          : "Anonymous",
      submitterDiscord:
        typeof submitterDiscord === "string"
          ? submitterDiscord.trim().slice(0, 64)
          : "",
      imageUrl: `/submissions/emojis/${fileName}`,
      submittedAt: new Date().toISOString(),
      status: "pending_review",
    };

    log.unshift(newEntry);
    fs.writeFileSync(logPath, JSON.stringify(log, null, 2));

    return NextResponse.json({
      success: true,
      message: "Emoji submitted successfully! Our moderators will review it shortly.",
      submission: newEntry,
    });
  } catch (error) {
    console.error("Emoji submission error:", error);
    return NextResponse.json(
      { error: "Failed to submit emoji. Please try again." },
      { status: 500 }
    );
  }
}
