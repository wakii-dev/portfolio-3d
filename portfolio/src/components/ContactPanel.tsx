"use client";

import { FormEvent, useState } from "react";
import { CheckCircle2, Send, X } from "lucide-react";

interface ContactPanelProps {
  accentCss: string;
  onClose: () => void;
  onSuccess: () => void;
}

export default function ContactPanel({
  accentCss,
  onClose,
  onSuccess,
}: ContactPanelProps) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [topic, setTopic] = useState("Collaboration");
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{ id: string; receivedAt: string } | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, topic, message, website }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        id?: string;
        receivedAt?: string;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || "Could not send your message.");
        setSubmitting(false);
        return;
      }
      setReceipt({
        id: data.id || "sent",
        receivedAt: data.receivedAt || new Date().toISOString(),
      });
      setName("");
      setEmail("");
      setMessage("");
      onSuccess();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <aside
      aria-label="Contact wakii-dev"
      className="pointer-events-auto absolute right-5 top-5 z-20 w-[360px] max-w-[calc(100vw-2.5rem)] rounded-2xl border border-white/20 bg-zinc-950/75 p-5 ring-1 ring-white/10 backdrop-blur-xl shadow-[0_16px_48px_rgba(0,0,0,0.55)] sm:right-7 sm:top-6"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium tracking-wide text-zinc-400">
            Get in touch
          </p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight text-white">
            Contact wakii-dev
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close contact panel"
          className="rounded-lg border border-white/15 p-1.5 text-zinc-300 transition hover:border-white/35 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {receipt ? (
        <div className="mt-5 space-y-4">
          <div className="flex items-start gap-3 rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-3.5 text-sm text-emerald-100">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
            <div>
              <p className="font-medium text-white">Message received</p>
              <p className="mt-1 text-xs text-zinc-300">
                Reference: <span className="font-mono text-zinc-100">{receipt.id}</span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setReceipt(null)}
              className="flex-1 rounded-xl border border-white/20 px-4 py-2 text-xs font-medium text-zinc-200 transition hover:border-white/40 hover:text-white"
            >
              Send another
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-white px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-zinc-200"
            >
              Done
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <input
            type="text"
            name="website"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
            tabIndex={-1}
            autoComplete="off"
            className="hidden"
            aria-hidden="true"
          />

          <div>
            <label htmlFor="contact-name" className="block text-xs font-medium text-zinc-300">
              Name
            </label>
            <input
              id="contact-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name"
              className="mt-1 w-full rounded-xl border border-white/15 bg-zinc-900/80 px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-white/45 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="contact-email" className="block text-xs font-medium text-zinc-300">
              Email
            </label>
            <input
              id="contact-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="mt-1 w-full rounded-xl border border-white/15 bg-zinc-900/80 px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-white/45 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="contact-topic" className="block text-xs font-medium text-zinc-300">
              Topic
            </label>
            <select
              id="contact-topic"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              className="mt-1 w-full rounded-xl border border-white/15 bg-zinc-900/80 px-3 py-2 text-sm text-white focus:border-white/45 focus:outline-none"
            >
              <option value="Collaboration">Collaboration</option>
              <option value="Wakii IDE">Wakii IDE</option>
              <option value="Engineering Role">Engineering Role</option>
              <option value="General">General</option>
            </select>
          </div>

          <div>
            <label htmlFor="contact-message" className="block text-xs font-medium text-zinc-300">
              Message
            </label>
            <textarea
              id="contact-message"
              required
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Tell me about what you are building..."
              className="mt-1 w-full resize-none rounded-xl border border-white/15 bg-zinc-900/80 px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-white/45 focus:outline-none"
            />
          </div>

          {error ? (
            <p role="alert" className="text-xs text-rose-300">
              {error}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-zinc-950 transition hover:brightness-110 disabled:opacity-60"
            style={{ backgroundColor: accentCss }}
          >
            <Send className="h-4 w-4" />
            <span>{submitting ? "Sending..." : "Send message"}</span>
          </button>
        </form>
      )}
    </aside>
  );
}
