import { NextResponse } from "next/server";
import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATA_DIR = path.join(process.cwd(), ".data");
const MESSAGES_FILE = path.join(DATA_DIR, "contact-messages.jsonl");

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  if (typeof body.website === "string" && body.website.trim().length > 0) {
    return NextResponse.json({ ok: true, id: "accepted" }, { status: 201 });
  }

  const name = typeof body.name === "string" ? body.name.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim() : "";
  const topic = typeof body.topic === "string" ? body.topic.trim() : "General";
  const message = typeof body.message === "string" ? body.message.trim() : "";

  if (name.length < 2 || name.length > 80) {
    return NextResponse.json(
      { error: "Please enter your name (2–80 characters)." },
      { status: 400 },
    );
  }
  if (!EMAIL_RE.test(email) || email.length > 160) {
    return NextResponse.json(
      { error: "Please enter a valid email address." },
      { status: 400 },
    );
  }
  if (message.length < 10 || message.length > 2000) {
    return NextResponse.json(
      { error: "Message should be between 10 and 2000 characters." },
      { status: 400 },
    );
  }

  const receiptId = `msg_${crypto.randomBytes(6).toString("hex")}`;
  const record = {
    id: receiptId,
    receivedAt: new Date().toISOString(),
    name,
    email,
    topic: topic.slice(0, 60) || "General",
    message,
  };

  try {
    await mkdir(DATA_DIR, { recursive: true });
    await appendFile(MESSAGES_FILE, JSON.stringify(record) + "\n", "utf8");
  } catch {
    return NextResponse.json(
      { error: "Could not save message right now. Please try again." },
      { status: 500 },
    );
  }

  return NextResponse.json(
    { ok: true, id: receiptId, receivedAt: record.receivedAt },
    { status: 201 },
  );
}
