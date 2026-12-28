export type FocusView = "overview" | "wakii" | "portfolio" | "stack";
export type VfxThemeId = "emerald" | "amber" | "cobalt";

export interface ProjectItem {
  id: "wakii" | "portfolio";
  name: string;
  tagline: string;
  description: string;
  tags: string[];
  href: string;
  year: string;
  role: string;
}

export interface StackItem {
  name: string;
  category: string;
}

export interface VfxThemeConfig {
  id: VfxThemeId;
  label: string;
  accentHex: number;
  secondaryHex: number;
  accentCss: string;
  fogHex: number;
  keyLightHex: number;
  rimLightHex: number;
  bloomStrength: number;
}

export interface CameraPreset {
  position: [number, number, number];
  target: [number, number, number];
}

export const PORTFOLIO_IDENTITY = {
  handle: "wakii-dev",
  headline: "Building tools that build software.",
  summary:
    "Software engineer focused on agentic development — multi-agent systems, developer tooling, and the infrastructure that keeps them running headless.",
  githubUrl: "https://github.com/wakii-dev",
  copyright: "© 2026 wakii-dev",
};

export const PROJECTS: ProjectItem[] = [
  {
    id: "wakii",
    name: "Wakii",
    tagline: "Multi-agent desktop IDE",
    description:
      "Agentic IDE — hire a captain and six specialist workers instead of chatting with one sidebar agent.",
    tags: ["Electron", "TypeScript", "Multi-agent"],
    href: "https://github.com/wakii-dev/wakii",
    year: "2026",
    role: "Creator & Systems",
  },
  {
    id: "portfolio",
    name: "Portfolio",
    tagline: "Interactive 3D showcase",
    description:
      "This site. Next.js App Router, Three.js WebGL2, Tailwind CSS, procedural Web Audio, deployed straight from main.",
    tags: ["Next.js", "Three.js", "Tailwind CSS"],
    href: "https://github.com/wakii-dev/portfolio",
    year: "2026",
    role: "Design & Engineering",
  },
];

export const STACK_ITEMS: StackItem[] = [
  { name: "TypeScript", category: "Language" },
  { name: "Next.js", category: "Framework" },
  { name: "React", category: "UI Engine" },
  { name: "Node.js", category: "Runtime" },
  { name: "Tailwind CSS", category: "Styling" },
  { name: "Electron", category: "Desktop" },
  { name: "Docker", category: "Containers" },
  { name: "Git", category: "Workflow" },
];

export const OUTER_PILLAR_LANGUAGES: StackItem[] = [
  { name: "TypeScript", category: "Typed JS" },
  { name: "JavaScript", category: "ES Runtime" },
  { name: "HTML / CSS", category: "Web Layout" },
  { name: "GLSL", category: "Shaders" },
  { name: "Next.js", category: "Full-Stack" },
  { name: "React", category: "UI Engine" },
  { name: "Node.js", category: "Server" },
  { name: "Tailwind CSS", category: "Design System" },
  { name: "Electron", category: "Desktop App" },
  { name: "Docker", category: "Containers" },
  { name: "Git", category: "Source VCS" },
  { name: "Bash", category: "CLI & Ops" },
];

export const VFX_THEMES: Record<VfxThemeId, VfxThemeConfig> = {
  emerald: {
    id: "emerald",
    label: "Emerald Dusk",
    accentHex: 0x34d399,
    secondaryHex: 0x38bdf8,
    accentCss: "#34d399",
    fogHex: 0x0d0b1a,
    keyLightHex: 0xffc796,
    rimLightHex: 0x34d399,
    bloomStrength: 0.64,
  },
  amber: {
    id: "amber",
    label: "Amber Reactor",
    accentHex: 0xf59e0b,
    secondaryHex: 0xfb7185,
    accentCss: "#f59e0b",
    fogHex: 0x160c14,
    keyLightHex: 0xffb87a,
    rimLightHex: 0xf59e0b,
    bloomStrength: 0.66,
  },
  cobalt: {
    id: "cobalt",
    label: "Cobalt Void",
    accentHex: 0x60a5fa,
    secondaryHex: 0xa78bfa,
    accentCss: "#60a5fa",
    fogHex: 0x0e0c1a,
    keyLightHex: 0xffcda8,
    rimLightHex: 0x60a5fa,
    bloomStrength: 0.64,
  },
};

export const CAMERA_PRESETS: Record<FocusView, CameraPreset> = {
  overview: {
    position: [0.0, 5.8, 16.9],
    target: [0.0, 2.15, -1.6],
  },
  wakii: {
    position: [-6.4, 3.0, 6.2],
    target: [-3.9, 1.2, 2.0],
  },
  portfolio: {
    position: [6.4, 3.0, 6.2],
    target: [3.9, 1.2, 2.0],
  },
  stack: {
    position: [0.0, 4.2, -10.8],
    target: [0.0, 2.05, -4.0],
  },
};
