import * as THREE from "three";

export interface ProceduralTextureSet {
  deckAlbedo: THREE.CanvasTexture;
  deckBump: THREE.CanvasTexture;
  deckRoughness: THREE.CanvasTexture;
  brushedMetalRoughness: THREE.CanvasTexture;
  brushedMetalBump: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  monolithScreen: THREE.CanvasTexture;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const aniso = Math.max(1, maxAnisotropy);

  const deckSize = 512;
  const albedoCanvas = document.createElement("canvas");
  albedoCanvas.width = deckSize;
  albedoCanvas.height = deckSize;
  const aCtx = albedoCanvas.getContext("2d")!;

  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = deckSize;
  bumpCanvas.height = deckSize;
  const bCtx = bumpCanvas.getContext("2d")!;

  const roughCanvas = document.createElement("canvas");
  roughCanvas.width = deckSize;
  roughCanvas.height = deckSize;
  const rCtx = roughCanvas.getContext("2d")!;

  aCtx.fillStyle = "#11131b";
  aCtx.fillRect(0, 0, deckSize, deckSize);
  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, deckSize, deckSize);
  rCtx.fillStyle = "#969696";
  rCtx.fillRect(0, 0, deckSize, deckSize);

  const step = 64;
  for (let y = 0; y < deckSize; y += step) {
    for (let x = 0; x < deckSize; x += step) {
      const shade = 14 + (((x * 7 + y * 13) >> 4) % 9);
      aCtx.fillStyle = `rgb(${shade}, ${shade + 2}, ${shade + 9})`;
      aCtx.fillRect(x + 2, y + 2, step - 4, step - 4);

      const rough = 128 + (((x * 3 + y * 11) >> 3) % 44);
      rCtx.fillStyle = `rgb(${rough}, ${rough}, ${rough})`;
      rCtx.fillRect(x + 2, y + 2, step - 4, step - 4);

      bCtx.fillStyle = "#9c9c9c";
      bCtx.fillRect(x + 2, y + 2, step - 4, step - 4);
    }
  }

  aCtx.strokeStyle = "rgba(8, 10, 16, 0.95)";
  aCtx.lineWidth = 2;
  bCtx.strokeStyle = "#202020";
  bCtx.lineWidth = 3;
  rCtx.strokeStyle = "#e0e0e0";
  rCtx.lineWidth = 2;
  for (let i = 0; i <= deckSize; i += step) {
    aCtx.beginPath();
    aCtx.moveTo(i, 0);
    aCtx.lineTo(i, deckSize);
    aCtx.moveTo(0, i);
    aCtx.lineTo(deckSize, i);
    aCtx.stroke();

    bCtx.beginPath();
    bCtx.moveTo(i, 0);
    bCtx.lineTo(i, deckSize);
    bCtx.moveTo(0, i);
    bCtx.lineTo(deckSize, i);
    bCtx.stroke();

    rCtx.beginPath();
    rCtx.moveTo(i, 0);
    rCtx.lineTo(i, deckSize);
    rCtx.moveTo(0, i);
    rCtx.lineTo(deckSize, i);
    rCtx.stroke();
  }

  aCtx.fillStyle = "#242938";
  bCtx.fillStyle = "#dcdcdc";
  for (let y = 0; y < deckSize; y += step) {
    for (let x = 0; x < deckSize; x += step) {
      for (const [ox, oy] of [
        [7, 7],
        [step - 7, 7],
        [7, step - 7],
        [step - 7, step - 7],
      ]) {
        aCtx.beginPath();
        aCtx.arc(x + ox, y + oy, 1.8, 0, Math.PI * 2);
        aCtx.fill();
        bCtx.beginPath();
        bCtx.arc(x + ox, y + oy, 2.0, 0, Math.PI * 2);
        bCtx.fill();
      }
    }
  }

  const deckAlbedo = new THREE.CanvasTexture(albedoCanvas);
  deckAlbedo.colorSpace = THREE.SRGBColorSpace;
  deckAlbedo.wrapS = deckAlbedo.wrapT = THREE.RepeatWrapping;
  deckAlbedo.repeat.set(9, 9);
  deckAlbedo.anisotropy = aniso;

  const deckBump = new THREE.CanvasTexture(bumpCanvas);
  deckBump.wrapS = deckBump.wrapT = THREE.RepeatWrapping;
  deckBump.repeat.set(9, 9);
  deckBump.anisotropy = aniso;

  const deckRoughness = new THREE.CanvasTexture(roughCanvas);
  deckRoughness.wrapS = deckRoughness.wrapT = THREE.RepeatWrapping;
  deckRoughness.repeat.set(9, 9);
  deckRoughness.anisotropy = aniso;

  const metalSize = 256;
  const mRoughCanvas = document.createElement("canvas");
  mRoughCanvas.width = metalSize;
  mRoughCanvas.height = metalSize;
  const mrCtx = mRoughCanvas.getContext("2d")!;

  const mBumpCanvas = document.createElement("canvas");
  mBumpCanvas.width = metalSize;
  mBumpCanvas.height = metalSize;
  const mbCtx = mBumpCanvas.getContext("2d")!;

  for (let y = 0; y < metalSize; y++) {
    const v = 100 + Math.floor((Math.sin(y * 0.73) * 0.5 + 0.5) * 46 + ((y * 37) % 24));
    mrCtx.fillStyle = `rgb(${v},${v},${v})`;
    mrCtx.fillRect(0, y, metalSize, 1);

    const b = 110 + ((y * 53) % 45);
    mbCtx.fillStyle = `rgb(${b},${b},${b})`;
    mbCtx.fillRect(0, y, metalSize, 1);
  }

  const brushedMetalRoughness = new THREE.CanvasTexture(mRoughCanvas);
  brushedMetalRoughness.wrapS = brushedMetalRoughness.wrapT = THREE.RepeatWrapping;
  brushedMetalRoughness.repeat.set(2, 2);
  brushedMetalRoughness.anisotropy = aniso;

  const brushedMetalBump = new THREE.CanvasTexture(mBumpCanvas);
  brushedMetalBump.wrapS = brushedMetalBump.wrapT = THREE.RepeatWrapping;
  brushedMetalBump.repeat.set(2, 2);
  brushedMetalBump.anisotropy = aniso;

  const shadowCanvas = document.createElement("canvas");
  shadowCanvas.width = 256;
  shadowCanvas.height = 256;
  const sCtx = shadowCanvas.getContext("2d")!;
  const grad = sCtx.createRadialGradient(128, 128, 12, 128, 128, 126);
  grad.addColorStop(0, "rgba(0,0,0,0.88)");
  grad.addColorStop(0.55, "rgba(0,0,0,0.38)");
  grad.addColorStop(1, "rgba(0,0,0,0.0)");
  sCtx.fillStyle = grad;
  sCtx.fillRect(0, 0, 256, 256);
  const contactShadow = new THREE.CanvasTexture(shadowCanvas);

  const screenCanvas = document.createElement("canvas");
  screenCanvas.width = 512;
  screenCanvas.height = 512;
  const scCtx = screenCanvas.getContext("2d")!;
  scCtx.fillStyle = "#080b12";
  scCtx.fillRect(0, 0, 512, 512);
  scCtx.strokeStyle = "rgba(255,255,255,0.08)";
  scCtx.lineWidth = 2;
  for (let y = 32; y < 512; y += 32) {
    scCtx.beginPath();
    scCtx.moveTo(28, y);
    scCtx.lineTo(484, y);
    scCtx.stroke();
  }
  scCtx.fillStyle = "rgba(255,255,255,0.22)";
  for (let row = 0; row < 10; row++) {
    const w = 110 + ((row * 89) % 270);
    scCtx.fillRect(46, 54 + row * 40, w, 12);
  }
  scCtx.strokeStyle = "rgba(255,255,255,0.55)";
  scCtx.lineWidth = 5;
  scCtx.strokeRect(20, 20, 472, 472);
  const monolithScreen = new THREE.CanvasTexture(screenCanvas);
  monolithScreen.colorSpace = THREE.SRGBColorSpace;
  monolithScreen.anisotropy = aniso;

  return {
    deckAlbedo,
    deckBump,
    deckRoughness,
    brushedMetalRoughness,
    brushedMetalBump,
    contactShadow,
    monolithScreen,
  };
}

export function createPillarBadgeTexture(
  title: string,
  subtitle: string,
  maxAnisotropy: number,
  accentCss = "#34d399",
): THREE.CanvasTexture {
  const width = 1024;
  const height = 432;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;

  const pad = 24;
  const r = 44;
  const x = pad;
  const y = pad;
  const w = width - pad * 2;
  const h = height - pad * 2;

  ctx.clearRect(0, 0, width, height);

  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();

  ctx.fillStyle = "rgba(4, 7, 14, 0.96)";
  ctx.fill();

  ctx.lineWidth = 7;
  ctx.strokeStyle = accentCss;
  ctx.stroke();

  const ip = 14;
  const ir = 32;
  ctx.beginPath();
  ctx.moveTo(x + ip + ir, y + ip);
  ctx.lineTo(x + w - ip - ir, y + ip);
  ctx.quadraticCurveTo(x + w - ip, y + ip, x + w - ip, y + ip + ir);
  ctx.lineTo(x + w - ip, y + h - ip - ir);
  ctx.quadraticCurveTo(x + w - ip, y + h - ip, x + w - ip - ir, y + h - ip);
  ctx.lineTo(x + ip + ir, y + h - ip);
  ctx.quadraticCurveTo(x + ip, y + h - ip, x + ip, y + h - ip - ir);
  ctx.lineTo(x + ip, y + ip + ir);
  ctx.quadraticCurveTo(x + ip, y + ip, x + ip + ir, y + ip);
  ctx.closePath();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
  ctx.stroke();

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  ctx.clip();
  ctx.fillStyle = accentCss;
  ctx.fillRect(x, y, w, 18);
  ctx.restore();

  ctx.strokeStyle = "rgba(255, 255, 255, 0.65)";
  ctx.lineWidth = 5;
  const tick = 36;
  ctx.beginPath();
  ctx.moveTo(x + 44, y + 52);
  ctx.lineTo(x + 44 + tick, y + 52);
  ctx.moveTo(x + w - 44 - tick, y + 52);
  ctx.lineTo(x + w - 44, y + 52);
  ctx.moveTo(x + 44, y + h - 44);
  ctx.lineTo(x + 44 + tick, y + h - 44);
  ctx.moveTo(x + w - 44 - tick, y + h - 44);
  ctx.lineTo(x + w - 44, y + h - 44);
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = accentCss;
  ctx.font = "700 44px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText(subtitle.toUpperCase(), width / 2, height / 2 - 68);

  ctx.font =
    title.length > 10
      ? "800 104px system-ui, -apple-system, BlinkMacSystemFont, sans-serif"
      : "800 126px system-ui, -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.lineWidth = 4;
  ctx.strokeStyle = "rgba(0, 0, 0, 0.72)";
  ctx.strokeText(title, width / 2, height / 2 + 52);
  ctx.fillStyle = "#f8fafc";
  ctx.fillText(title, width / 2, height / 2 + 52);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.max(1, maxAnisotropy);
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
