import {
  getShaderColorFromString,
  liquidMetalFragmentShader,
  ShaderFitOptions,
  ShaderMount,
  toProcessedLiquidMetal,
} from "@paper-design/shaders";
import qrcode from "qrcode-generator";
import { useEffect, useRef } from "react";
import { animationsEnabled } from "@/lib/motion";
import { paymentUri } from "@/lib/support";
import dragon from "../../../src-tauri/icon-composer/AppIcon.icon/Assets/dragon.png";

const FRAME = 2500;
const SETTLE_SPAN = 1800;
const SETTLE_MS = 2000;
const SCALE = 2;
const PAD = 16;
const CORNER = 24;
const FINDER = 7;
const LOGO_SHARE = 0.24;
const DOT = 0.46;

const CLEAR: [number, number, number, number] = [0, 0, 0, 0];

const FINISH = {
  u_colorBack: CLEAR,
  u_colorTint: getShaderColorFromString("#ffffff"),
  u_repetition: 1.2,
  u_softness: 1,
  u_shiftRed: 0.1,
  u_shiftBlue: 0.1,
  u_distortion: 0.05,
  u_contour: 0.55,
  u_angle: 70,
  u_shape: 0,
  u_isImage: true,
  u_fit: ShaderFitOptions.contain,
  u_scale: 1,
  u_rotation: 0,
  u_originX: 0.5,
  u_originY: 0.5,
  u_offsetX: 0,
  u_offsetY: 0,
  u_worldWidth: 0,
  u_worldHeight: 0,
};

let logo: Promise<HTMLImageElement> | null = null;

function dragonLogo() {
  logo ??= loadImage(dragon);
  return logo;
}

async function loadImage(src: string) {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}

function inFinder(row: number, col: number, count: number) {
  const near = (v: number) => v < FINDER;
  const far = (v: number) => v >= count - FINDER;
  return (
    (near(row) && near(col)) ||
    (near(row) && far(col)) ||
    (far(row) && near(col))
  );
}

function engrave(address: string, size: number, logo: HTMLImageElement) {
  const qr = qrcode(0, "Q");
  qr.addData(paymentUri(address));
  qr.make();
  const count = qr.getModuleCount();
  const px = size * SCALE;
  const pad = PAD * SCALE;
  const cell = (px - pad * 2) / count;
  const at = (v: number) => pad + v * cell;
  const outer = (CORNER - PAD) * SCALE;
  const canvas = document.createElement("canvas");
  canvas.width = px;
  canvas.height = px;
  const c = canvas.getContext("2d")!;
  c.fillStyle = "#fff";
  c.beginPath();
  c.roundRect(0, 0, px, px, CORNER * SCALE);
  c.fill();

  const logoCells = Math.round(count * LOGO_SHARE) | 1;
  const logoFrom = (count - logoCells) / 2;
  const inLogo = (v: number) => v >= logoFrom && v < logoFrom + logoCells;

  c.globalCompositeOperation = "destination-out";
  c.beginPath();
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (!qr.isDark(row, col)) continue;
      if (inFinder(row, col, count) || (inLogo(row) && inLogo(col))) continue;
      const x = at(col) + cell / 2;
      const y = at(row) + cell / 2;
      c.moveTo(x + cell * DOT, y);
      c.arc(x, y, cell * DOT, 0, Math.PI * 2);
    }
  }
  c.fill();

  const square = (
    row: number,
    col: number,
    inset: number,
    radius: number,
    op: GlobalCompositeOperation,
  ) => {
    const span = (FINDER - inset * 2) * cell;
    c.globalCompositeOperation = op;
    c.beginPath();
    c.roundRect(at(col + inset), at(row + inset), span, span, radius);
    c.fill();
  };
  for (const [row, col] of [
    [0, 0],
    [0, count - FINDER],
    [count - FINDER, 0],
  ]) {
    square(row, col, 0, outer, "destination-out");
    square(row, col, 1, outer - cell, "source-over");
    square(
      row,
      col,
      2,
      Math.max(outer - cell * 2, cell * 0.7),
      "destination-out",
    );
  }

  const logoPx = Math.round((logoCells - 1) * cell);
  const logoAt = Math.round((px - logoPx) / 2);
  c.globalCompositeOperation = "destination-out";
  c.drawImage(logo, logoAt, logoAt, logoPx, logoPx);

  return new Promise<File>((resolve) =>
    canvas.toBlob(
      (blob) => resolve(new File([blob!], "qr.png", { type: "image/png" })),
      "image/png",
    ),
  );
}

type Plate = { mask: string; finish: HTMLImageElement };

async function prepare(file: File): Promise<Plate> {
  const { pngBlob } = await toProcessedLiquidMetal(file);
  const processed = URL.createObjectURL(pngBlob);
  const finish = await loadImage(processed);
  URL.revokeObjectURL(processed);
  const mask = URL.createObjectURL(file);
  await loadImage(mask);
  return { mask, finish };
}

function blankPlate(size: number) {
  const canvas = document.createElement("canvas");
  canvas.width = size * SCALE;
  canvas.height = size * SCALE;
  const c = canvas.getContext("2d")!;
  c.fillStyle = "#fff";
  c.beginPath();
  c.roundRect(0, 0, canvas.width, canvas.height, CORNER * SCALE);
  c.fill();
  return new Promise<File>((resolve) =>
    canvas.toBlob(
      (blob) => resolve(new File([blob!], "plate.png", { type: "image/png" })),
      "image/png",
    ),
  );
}

let warmed = false;

export async function warmPearlQr(size: number) {
  if (warmed) return;
  warmed = true;
  void dragonLogo();
  const plate = await prepare(await blankPlate(size));
  URL.revokeObjectURL(plate.mask);
  const mount = new ShaderMount(
    document.createElement("div"),
    liquidMetalFragmentShader,
    { ...FINISH, u_image: plate.finish },
    undefined,
    0,
    FRAME,
  );
  requestAnimationFrame(() => mount.dispose());
}

export function PearlQr({ address, size }: { address: string; size: number }) {
  const root = useRef<HTMLSpanElement>(null);
  const base = useRef<HTMLSpanElement>(null);
  const finish = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const rootEl = root.current;
    const plateEl = base.current;
    const host = finish.current;
    if (!rootEl || !plateEl || !host) return;
    let gone = false;
    let mount: ShaderMount | null = null;
    let raf = 0;

    let mask = "";

    async function build() {
      const plate = await prepare(
        await engrave(address, size, await dragonLogo()),
      );
      mask = plate.mask;
      return plate;
    }

    build().then((plate) => {
      if (gone) {
        URL.revokeObjectURL(plate.mask);
        return;
      }
      plateEl.style.maskImage = `url(${plate.mask})`;
      const animate = animationsEnabled();
      const from = animate ? FRAME - SETTLE_SPAN : FRAME;
      mount = new ShaderMount(
        host,
        liquidMetalFragmentShader,
        { ...FINISH, u_image: plate.finish },
        undefined,
        0,
        from,
      );
      const born = performance.now();
      const tick = (now: number) => {
        rootEl.dataset.ready = "true";
        if (!animate) return;
        const t = Math.min((now - born) / SETTLE_MS, 1);
        mount?.setFrame(from + SETTLE_SPAN * (1 - (1 - t) ** 4));
        if (t < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(() => {
        raf = requestAnimationFrame(tick);
      });
    });

    return () => {
      gone = true;
      cancelAnimationFrame(raf);
      mount?.dispose();
      if (mask) URL.revokeObjectURL(mask);
      plateEl.style.maskImage = "";
      delete rootEl.dataset.ready;
    };
  }, [address, size]);

  return (
    <span
      ref={root}
      role="img"
      aria-label="Address QR code"
      className="pearl-qr"
    >
      <span ref={base} className="pearl-qr-base" />
      <span ref={finish} className="pearl-qr-finish" />
    </span>
  );
}
