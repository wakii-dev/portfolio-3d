"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Layers,
  Mail,
  Music,
  Orbit,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
  Zap,
} from "lucide-react";
import {
  FocusView,
  PORTFOLIO_IDENTITY,
  PROJECTS,
  STACK_ITEMS,
  VFX_THEMES,
  VfxThemeId,
} from "@/data/portfolio";
import PortfolioCanvas from "./PortfolioCanvas";
import ContactPanel from "./ContactPanel";
import { soundEngine } from "@/lib/audio/soundEngine";

const VIEW_BUTTONS: { id: FocusView; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "wakii", label: "Wakii" },
  { id: "portfolio", label: "Portfolio" },
  { id: "stack", label: "Stack" },
];

const THEME_ORDER: VfxThemeId[] = ["emerald", "amber", "cobalt"];

export default function PortfolioExperience() {
  const [focusView, setFocusView] = useState<FocusView>("overview");
  const [themeId, setThemeId] = useState<VfxThemeId>("emerald");
  const [explodeAmount, setExplodeAmount] = useState(0);
  const [autoOrbit, setAutoOrbit] = useState(true);
  const [pulseSeq, setPulseSeq] = useState(0);
  const [cameraResetSeq, setCameraResetSeq] = useState(0);
  const [selectedStackIndex, setSelectedStackIndex] = useState<number | null>(null);
  const [hudHidden, setHudHidden] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [musicEnabled, setMusicEnabled] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);

  const activeTheme = VFX_THEMES[themeId];
  const activeProject =
    focusView === "wakii" || focusView === "portfolio"
      ? PROJECTS.find((p) => p.id === focusView) || null
      : null;

  const handleSelectView = useCallback(
    (view: FocusView, stackIndex: number | null = null) => {
      soundEngine.unlock();
      soundEngine.playFocus();
      setFocusView(view);
      setSelectedStackIndex(view === "stack" ? stackIndex : null);
      setContactOpen(false);
    },
    [],
  );

  const handleTriggerPulse = useCallback(() => {
    soundEngine.unlock();
    soundEngine.playPulse();
    setPulseSeq((n) => n + 1);
  }, []);

  const handleResetCamera = useCallback(() => {
    soundEngine.unlock();
    soundEngine.playFocus();
    setFocusView("overview");
    setSelectedStackIndex(null);
    setExplodeAmount(0);
    setCameraResetSeq((n) => n + 1);
  }, []);

  const handleThemeChange = useCallback((nextId: VfxThemeId) => {
    soundEngine.unlock();
    soundEngine.playThemeShift();
    setThemeId(nextId);
  }, []);

  const handleToggleSound = useCallback(() => {
    soundEngine.unlock();
    setSoundEnabled((prev) => {
      const next = !prev;
      soundEngine.setEnabled(next);
      return next;
    });
  }, []);

  const handleToggleMusic = useCallback(() => {
    soundEngine.unlock();
    setMusicEnabled((prev) => {
      const next = !prev;
      soundEngine.setMusicEnabled(next);
      return next;
    });
  }, []);

  const handleOpenContact = useCallback(() => {
    soundEngine.unlock();
    soundEngine.playFocus();
    setContactOpen((prev) => !prev);
  }, []);

  const handleContactSuccess = useCallback(() => {
    soundEngine.playSuccess();
    setPulseSeq((n) => n + 1);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (e.key === "1") handleSelectView("overview");
      else if (e.key === "2") handleSelectView("wakii");
      else if (e.key === "3") handleSelectView("portfolio");
      else if (e.key === "4") handleSelectView("stack", 0);
      else if (e.code === "Space") {
        e.preventDefault();
        handleTriggerPulse();
      } else if (e.key.toLowerCase() === "c") {
        handleOpenContact();
      } else if (e.key.toLowerCase() === "m") {
        handleToggleMusic();
      } else if (e.key.toLowerCase() === "r") {
        handleResetCamera();
      } else if (e.key.toLowerCase() === "h") {
        setHudHidden((prev) => !prev);
      } else if (e.key === "Escape") {
        setContactOpen(false);
        setFocusView("overview");
        setSelectedStackIndex(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    handleSelectView,
    handleTriggerPulse,
    handleOpenContact,
    handleToggleMusic,
    handleResetCamera,
  ]);

  useEffect(() => {
    return () => {
      soundEngine.dispose();
    };
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-zinc-950 text-zinc-100">
      <PortfolioCanvas
        focusView={focusView}
        themeId={themeId}
        explodeAmount={explodeAmount}
        autoOrbit={autoOrbit}
        pulseSeq={pulseSeq}
        cameraResetSeq={cameraResetSeq}
        selectedStackIndex={selectedStackIndex}
        onSelectView={handleSelectView}
      />

      {!hudHidden ? (
        <header className="pointer-events-none absolute left-5 top-5 z-10 max-w-sm sm:left-7 sm:top-6">
          <div className="pointer-events-auto space-y-2.5 rounded-2xl border border-white/20 bg-zinc-950/72 p-5 ring-1 ring-white/10 backdrop-blur-xl shadow-[0_16px_48px_rgba(0,0,0,0.55)]">
            <p className="font-mono text-xs font-medium text-zinc-300">
              <span style={{ color: activeTheme.accentCss }}>~/</span>
              {PORTFOLIO_IDENTITY.handle}
            </p>
            <h1 className="text-balance text-2xl font-semibold leading-tight tracking-tight text-white sm:text-[26px]">
              {PORTFOLIO_IDENTITY.headline}
            </h1>
            <p className="text-sm leading-relaxed text-zinc-200/90">
              {PORTFOLIO_IDENTITY.summary}
            </p>
            <div className="flex flex-wrap items-center gap-2.5 pt-1.5">
              <a
                href={PORTFOLIO_IDENTITY.githubUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-white px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-zinc-200"
              >
                <span>GitHub</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </a>
              <button
                type="button"
                onClick={handleOpenContact}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-white/25 bg-zinc-900/75 px-4 py-2 text-xs font-medium text-white transition hover:border-white/50 hover:bg-zinc-800/80"
              >
                <Mail className="h-3.5 w-3.5" />
                <span>Contact</span>
              </button>
            </div>
          </div>
        </header>
      ) : null}

      {!hudHidden && contactOpen ? (
        <ContactPanel
          accentCss={activeTheme.accentCss}
          onClose={() => setContactOpen(false)}
          onSuccess={handleContactSuccess}
        />
      ) : null}

      {!hudHidden && !contactOpen && activeProject ? (
        <aside className="pointer-events-auto absolute right-5 top-5 z-10 w-80 max-w-[calc(100vw-2.5rem)] rounded-2xl border border-white/20 bg-zinc-950/72 p-5 ring-1 ring-white/10 backdrop-blur-xl shadow-[0_16px_48px_rgba(0,0,0,0.55)] sm:right-7 sm:top-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs text-zinc-400">
                <span>{activeProject.role}</span>
                <span aria-hidden="true"> · </span>
                <span className="tabular-nums">{activeProject.year}</span>
              </p>
              <h2 className="mt-1 text-xl font-semibold tracking-tight text-white">
                {activeProject.name}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => handleSelectView("overview")}
              aria-label="Close project panel"
              className="rounded-lg border border-white/15 p-1.5 text-zinc-300 transition hover:border-white/35 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-zinc-200/90">
            {activeProject.description}
          </p>
          <p className="mt-3 font-mono text-[11px] text-zinc-400">
            {activeProject.tags.join(" · ")}
          </p>
          <div className="mt-4 flex items-center gap-2">
            <a
              href={activeProject.href}
              target="_blank"
              rel="noreferrer"
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:brightness-110"
              style={{ backgroundColor: activeTheme.accentCss }}
            >
              <span>View on GitHub</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
            <button
              type="button"
              onClick={handleOpenContact}
              className="rounded-xl border border-white/20 px-3.5 py-2 text-xs font-medium text-zinc-100 transition hover:border-white/40"
            >
              Inquire
            </button>
          </div>
        </aside>
      ) : null}

      {!hudHidden && !contactOpen && focusView === "stack" ? (
        <aside className="pointer-events-auto absolute right-5 top-5 z-10 w-80 max-w-[calc(100vw-2.5rem)] rounded-2xl border border-white/20 bg-zinc-950/72 p-5 ring-1 ring-white/10 backdrop-blur-xl shadow-[0_16px_48px_rgba(0,0,0,0.55)] sm:right-7 sm:top-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs text-zinc-400">Core stack</p>
              <h2 className="mt-1 text-xl font-semibold tracking-tight text-white">
                Tech Stack
              </h2>
            </div>
            <button
              type="button"
              onClick={() => handleSelectView("overview")}
              aria-label="Close stack panel"
              className="rounded-lg border border-white/15 p-1.5 text-zinc-300 transition hover:border-white/35 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-3 divide-y divide-white/10">
            {STACK_ITEMS.map((item, idx) => {
              const isSelected = selectedStackIndex === idx;
              return (
                <button
                  key={item.name}
                  type="button"
                  onClick={() => handleSelectView("stack", idx)}
                  className="flex w-full items-center justify-between py-2 text-left text-sm transition hover:text-white"
                  style={{
                    color: isSelected ? activeTheme.accentCss : undefined,
                  }}
                >
                  <span className={isSelected ? "font-semibold" : "text-zinc-200"}>
                    {item.name}
                  </span>
                  <span className="font-mono text-[11px] text-zinc-400">
                    {item.category}
                  </span>
                </button>
              );
            })}
          </div>
        </aside>
      ) : null}

      <button
        type="button"
        onClick={() => setHudHidden((prev) => !prev)}
        className="pointer-events-auto absolute bottom-4 right-5 z-20 whitespace-nowrap rounded-xl border border-white/20 bg-zinc-950/72 px-3 py-1 font-mono text-[11px] text-zinc-200 ring-1 ring-white/10 backdrop-blur-md transition hover:border-white/40 hover:text-white"
      >
        {hudHidden ? "Show HUD (H)" : "Hide HUD (H)"}
      </button>

      {!hudHidden ? (
        <div className="pointer-events-none absolute bottom-4 left-1/2 z-20 flex w-full max-w-[min(940px,94vw)] -translate-x-1/2 flex-col items-center gap-2 px-2">
          <button
            type="button"
            onClick={() => setDockCollapsed((prev) => !prev)}
            className="pointer-events-auto inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-white/20 bg-zinc-950/72 px-3 py-1 font-mono text-[11px] text-zinc-200 ring-1 ring-white/10 backdrop-blur-md transition hover:border-white/40 hover:text-white"
          >
            {dockCollapsed ? (
              <>
                <ChevronUp className="h-3.5 w-3.5" />
                <span>Show Controls</span>
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5" />
                <span>Hide Controls</span>
              </>
            )}
          </button>

          {!dockCollapsed ? (
            <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-white/20 bg-zinc-950/72 px-3.5 py-2 ring-1 ring-white/10 backdrop-blur-xl shadow-[0_12px_36px_rgba(0,0,0,0.5)]">
              <div className="flex items-center gap-1 border-r border-white/15 pr-2">
                {VIEW_BUTTONS.map((btn) => {
                  const active = focusView === btn.id;
                  return (
                    <button
                      key={btn.id}
                      type="button"
                      onClick={() =>
                        handleSelectView(btn.id, btn.id === "stack" ? 0 : null)
                      }
                      className={`whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                        active
                          ? "bg-white text-zinc-950"
                          : "text-zinc-300 hover:bg-white/10 hover:text-white"
                      }`}
                    >
                      {btn.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={handleTriggerPulse}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-white/15 px-2.5 py-1.5 text-xs font-medium text-zinc-100 transition hover:border-white/40"
                title="Trigger energy pulse (Space)"
              >
                <Zap className="h-3.5 w-3.5" style={{ color: activeTheme.accentCss }} />
                <span>Pulse</span>
              </button>

              <label className="flex items-center gap-1.5 border-x border-white/15 px-2.5 text-[11px] font-medium text-zinc-300">
                <Layers className="h-3.5 w-3.5 text-zinc-400" />
                <span className="hidden sm:inline">Explode</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={explodeAmount}
                  onChange={(e) => setExplodeAmount(Number(e.target.value))}
                  aria-label="Reactor exploded view"
                  className="h-1 w-16 cursor-pointer appearance-none rounded-full bg-zinc-700 accent-white"
                />
              </label>

              <div className="flex items-center gap-1.5 px-1">
                {THEME_ORDER.map((id) => {
                  const t = VFX_THEMES[id];
                  const active = themeId === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => handleThemeChange(id)}
                      aria-label={t.label}
                      title={t.label}
                      className={`h-5 w-5 rounded-full border transition ${
                        active
                          ? "scale-110 border-white ring-2 ring-white/40"
                          : "border-white/25 opacity-75 hover:opacity-100"
                      }`}
                      style={{ backgroundColor: t.accentCss }}
                    />
                  );
                })}
              </div>

              <button
                type="button"
                onClick={handleToggleMusic}
                aria-label={musicEnabled ? "Turn off background music" : "Turn on background music"}
                title="Toggle background music (M)"
                className={`inline-flex items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                  musicEnabled
                    ? "border-white/45 bg-white/15 text-white"
                    : "border-white/15 text-zinc-300 hover:border-white/35 hover:text-white"
                }`}
              >
                <Music className="h-3.5 w-3.5" style={musicEnabled ? { color: activeTheme.accentCss } : undefined} />
                <span>BGM</span>
              </button>

              <button
                type="button"
                onClick={handleToggleSound}
                aria-label={soundEnabled ? "Mute sound effects" : "Unmute sound effects"}
                title={soundEnabled ? "Mute SFX" : "Unmute SFX"}
                className="rounded-lg border border-white/15 p-1.5 text-zinc-300 transition hover:border-white/35 hover:text-white"
              >
                {soundEnabled ? (
                  <Volume2 className="h-3.5 w-3.5" />
                ) : (
                  <VolumeX className="h-3.5 w-3.5" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setAutoOrbit((prev) => !prev)}
                aria-label={autoOrbit ? "Pause camera orbit" : "Enable camera orbit"}
                title="Auto-orbit"
                className={`rounded-lg border p-1.5 transition ${
                  autoOrbit
                    ? "border-white/40 bg-white/12 text-white"
                    : "border-white/15 text-zinc-400 hover:border-white/35 hover:text-white"
                }`}
              >
                <Orbit className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={handleResetCamera}
                aria-label="Reset camera view"
                title="Reset camera (R)"
                className="rounded-lg border border-white/15 p-1.5 text-zinc-300 transition hover:border-white/35 hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </main>
  );
}
