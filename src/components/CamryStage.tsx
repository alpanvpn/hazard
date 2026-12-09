import React, { useEffect, useRef } from 'react';
import {
  AlertTriangle,
  KeyRound,
  Pause,
  Play,
  Sun,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { MAX_CAMRY_SPEED_KMH, type PnevmaVehicleController } from '../hooks/usePnevmaVehicle';

const BODY_REL_SRC = 'assets/aistudio/____________________90cfb421-Photoroom_eab486c0.png';
const BODY_ROOT_SRC = '/assets/aistudio/____________________90cfb421-Photoroom_eab486c0.png';
const WHEELS_REL_SRC = 'assets/aistudio/Separate_car_body_from_wheels_007402fe-Photoroom_f3e5648d.png';
const WHEELS_ROOT_SRC = '/assets/aistudio/Separate_car_body_from_wheels_007402fe-Photoroom_f3e5648d.png';

// Exact 16:9 alignment measured from user's Photoroom transparent Camry PNGs (1376x768)
const FW_CX = 0.23147;
const RW_CX = 0.76453;
const WHEEL_CY = 0.6572;
const WHEEL_R_H = 0.1175;
const TIRE_BOTTOM_H = WHEEL_CY + WHEEL_R_H; // 0.7747

interface CamryStageProps {
  ctrl: PnevmaVehicleController;
}

interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
}

interface MistParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
}

interface ExhaustParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
}

interface SpeedStreak {
  x: number;
  yFrac: number;
  len: number;
  speedMul: number;
  alpha: number;
}

const CITY_TILE_W = 760;
const SPEED_PRESETS = [80, 140, 220, 320] as const;

/** Load an image trying relative asset path first then root-relative fallback */
function loadLayerImage(relSrc: string, rootSrc: string, onReady: (img: HTMLImageElement) => void) {
  let triedFallback = false;
  const img = new Image();
  img.onload = () => onReady(img);
  img.onerror = () => {
    if (!triedFallback) {
      triedFallback = true;
      img.src = rootSrc;
    }
  };
  img.src = relSrc;
}

/** Build one seamless offscreen midnight city skyline tile (cached, zero per-frame allocation) */
function buildCityTile(height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = CITY_TILE_W;
  canvas.height = Math.max(120, Math.round(height));
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const horizonY = canvas.height * 0.84;

  const farBuildings = [
    { x: 6, w: 54, h: 0.56 },
    { x: 64, w: 68, h: 0.78 },
    { x: 136, w: 48, h: 0.48 },
    { x: 188, w: 76, h: 0.88 },
    { x: 270, w: 58, h: 0.64 },
    { x: 332, w: 72, h: 0.82 },
    { x: 408, w: 50, h: 0.54 },
    { x: 462, w: 82, h: 0.91 },
    { x: 548, w: 54, h: 0.62 },
    { x: 606, w: 70, h: 0.79 },
    { x: 680, w: 60, h: 0.68 },
    { x: 742, w: 18, h: 0.52 },
  ];

  for (const b of farBuildings) {
    const bh = horizonY * b.h;
    const by = horizonY - bh;
    ctx.fillStyle = '#0c1220';
    ctx.fillRect(b.x, by, b.w, bh);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.10)';
    ctx.fillRect(b.x, by, b.w, 1.5);

    if (b.h > 0.75) {
      ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.fillRect(b.x + b.w * 0.5, by - 10, 1.5, 10);
      ctx.fillStyle = 'rgba(239, 68, 68, 0.72)';
      ctx.fillRect(b.x + b.w * 0.5 - 1, by - 12, 3, 3);
    }

    for (let wy = by + 9; wy < horizonY - 12; wy += 9) {
      for (let wx = b.x + 5; wx < b.x + b.w - 6; wx += 8) {
        const seed = (wx * 31 + wy * 17) % 17;
        if (seed < 5) {
          ctx.fillStyle =
            seed === 0
              ? 'rgba(251, 191, 36, 0.42)'
              : seed === 1
                ? 'rgba(125, 211, 252, 0.30)'
                : 'rgba(226, 232, 240, 0.16)';
          ctx.fillRect(wx, wy, 3.5, 4);
        }
      }
    }
  }

  const nearBuildings = [
    { x: 18, w: 62, h: 0.42 },
    { x: 102, w: 86, h: 0.52 },
    { x: 214, w: 66, h: 0.38 },
    { x: 304, w: 92, h: 0.56 },
    { x: 422, w: 64, h: 0.44 },
    { x: 510, w: 94, h: 0.53 },
    { x: 632, w: 74, h: 0.46 },
  ];

  for (const b of nearBuildings) {
    const bh = horizonY * b.h;
    const by = horizonY - bh;
    ctx.fillStyle = '#070a13';
    ctx.fillRect(b.x, by, b.w, bh);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.06)';
    ctx.fillRect(b.x, by, b.w, 1);
    for (let wy = by + 7; wy < horizonY - 10; wy += 10) {
      for (let wx = b.x + 6; wx < b.x + b.w - 6; wx += 9) {
        const seed = (wx * 13 + wy * 23) % 15;
        if (seed < 3) {
          ctx.fillStyle = 'rgba(253, 224, 71, 0.28)';
          ctx.fillRect(wx, wy, 4, 4.5);
        }
      }
    }
  }

  for (let lx = 60; lx < CITY_TILE_W; lx += 190) {
    const postTop = horizonY * 0.42;
    ctx.strokeStyle = '#1f2838';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(lx, horizonY);
    ctx.lineTo(lx, postTop);
    ctx.lineTo(lx + 15, postTop - 3);
    ctx.stroke();

    const glow = ctx.createRadialGradient(lx + 15, postTop, 1, lx + 15, postTop + 26, 72);
    glow.addColorStop(0, 'rgba(254, 240, 138, 0.62)');
    glow.addColorStop(0.28, 'rgba(251, 191, 36, 0.16)');
    glow.addColorStop(1, 'rgba(251, 191, 36, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(lx + 15, postTop + 16, 72, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fef08a';
    ctx.fillRect(lx + 12, postTop - 3, 6, 2.5);
  }

  return canvas;
}

/**
 * Prepare transparent Camry body sprite:
 * Since Photoroom PNG is already clean RGBA outside the body, just cut hollow circular
 * wheel cavities (r = 0.132*h) so separate concentric wheels spin cleanly inside fenders.
 */
function buildIsolatedCamryBody(img: HTMLImageElement): HTMLCanvasElement {
  const w = 960;
  const h = 540;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return c;

  ctx.drawImage(img, 0, 0, w, h);

  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  const wellCutR = h * 0.132;
  ctx.beginPath();
  ctx.arc(w * FW_CX, h * WHEEL_CY, wellCutR, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(w * RW_CX, h * WHEEL_CY, wellCutR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  return c;
}

/**
 * Extract front & rear wheel sprites by scanning each half's exact non-transparent pixel bbox.
 * Guarantees true geometric concentricity (0.0px radial wobble when rotating).
 */
function buildWheelSprites(img: HTMLImageElement): {
  front: HTMLCanvasElement;
  rear: HTMLCanvasElement;
} {
  const srcW = img.naturalWidth || 1376;
  const srcH = img.naturalHeight || 768;

  const probe = document.createElement('canvas');
  probe.width = srcW;
  probe.height = srcH;
  const pctx = probe.getContext('2d');
  const pxData = pctx
    ? (() => {
        pctx.drawImage(img, 0, 0, srcW, srcH);
        return pctx.getImageData(0, 0, srcW, srcH).data;
      })()
    : null;

  const cropExactWheel = (xStart: number, xEnd: number, fallbackCxFrac: number): HTMLCanvasElement => {
    const outSize = 256;
    const c = document.createElement('canvas');
    c.width = outSize;
    c.height = outSize;
    const ctx = c.getContext('2d');
    if (!ctx) return c;

    let cx = srcW * fallbackCxFrac;
    let cy = srcH * WHEEL_CY;
    let half = srcH * WHEEL_R_H;

    if (pxData) {
      let minX = srcW;
      let maxX = -1;
      let minY = srcH;
      let maxY = -1;
      for (let y = 0; y < srcH; y++) {
        for (let x = xStart; x < xEnd; x++) {
          if (pxData[(y * srcW + x) * 4 + 3] > 28) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      if (maxX > minX && maxY > minY) {
        cx = (minX + maxX + 1) * 0.5;
        cy = (minY + maxY + 1) * 0.5;
        half = Math.max(maxX - minX + 1, maxY - minY + 1) * 0.5;
      }
    }

    const sx = cx - half;
    const sy = cy - half;
    const sw = half * 2;
    const sh = half * 2;

    ctx.save();
    ctx.beginPath();
    ctx.arc(outSize * 0.5, outSize * 0.5, outSize * 0.495, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outSize, outSize);
    ctx.restore();
    return c;
  };

  const midX = Math.floor(srcW * 0.5);
  return {
    front: cropExactWheel(0, midX, FW_CX),
    rear: cropExactWheel(midX, srcW, RW_CX),
  };
}

export const CamryStage: React.FC<CamryStageProps> = ({ ctrl }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ctrlRef = useRef(ctrl);
  ctrlRef.current = ctrl;

  const lastMistIdRef = useRef<number>(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let carBodySprite: HTMLCanvasElement | null = null;
    let wheelSprites: { front: HTMLCanvasElement; rear: HTMLCanvasElement } | null = null;
    let cityTile: HTMLCanvasElement | null = null;
    let cachedTileH = 0;

    loadLayerImage(BODY_REL_SRC, BODY_ROOT_SRC, (img) => {
      carBodySprite = buildIsolatedCamryBody(img);
    });
    loadLayerImage(WHEELS_REL_SRC, WHEELS_ROOT_SRC, (img) => {
      wheelSprites = buildWheelSprites(img);
    });

    let rafId = 0;
    let lastTs = performance.now();

    let cityScrollX = 0;
    let roadScrollX = 0;
    let wheelAngle = 0;
    let scrapeAccumulator = 0;

    const sparks: SparkParticle[] = [];
    const mists: MistParticle[] = [];
    const exhausts: ExhaustParticle[] = [];
    const streaks: SpeedStreak[] = Array.from({ length: 12 }, (_, idx) => ({
      x: idx * 90,
      yFrac: 0.14 + (idx % 6) * 0.125,
      len: 28 + (idx % 4) * 18,
      speedMul: 0.75 + (idx % 3) * 0.25,
      alpha: 0.12 + (idx % 4) * 0.05,
    }));
    let exhaustTimer = 0;

    const renderFrame = (ts: number) => {
      rafId = window.requestAnimationFrame(renderFrame);
      if (document.hidden) {
        lastTs = ts;
        return;
      }

      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = canvas.clientWidth;
      const cssH = canvas.clientHeight;
      if (cssW <= 0 || cssH <= 0) return;

      const targetW = Math.round(cssW * dpr);
      const targetH = Math.round(cssH * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.scale(dpr, dpr);

      const c = ctrlRef.current;
      const w = cssW;
      const h = cssH;
      const roadY = h * 0.84;

      if (!cityTile || Math.abs(cachedTileH - h) > 6) {
        cityTile = buildCityTile(h);
        cachedTileH = h;
      }

      // Camry faces LEFT -> driving forward moves LEFT -> City & asphalt lines scroll RIGHT (+x)
      const speedNorm = c.currentSpeedKmH / MAX_CAMRY_SPEED_KMH;
      const speedPxPerSec =
        c.currentSpeedKmH > 0 ? 85 + Math.pow(speedNorm, 1.06) * 1450 : 0;

      // Slightly larger Camry while preserving full midnight skyline headroom
      const carDrawH = Math.min(h * 1.07, w * 0.48);
      const carDrawW = carDrawH * (16 / 9);
      const carX = (w - carDrawW) * 0.5;
      const carBaseY = roadY - carDrawH * TIRE_BOTTOM_H;

      // Wheel positions pinned firmly on roadY (concentric spin)
      const wheelRadius = carDrawH * WHEEL_R_H;
      const frontWheelX = carX + carDrawW * FW_CX;
      const rearWheelX = carX + carDrawW * RW_CX;
      const wheelY = roadY - wheelRadius;

      if (speedPxPerSec > 0) {
        cityScrollX = (cityScrollX + speedPxPerSec * 0.25 * dt) % CITY_TILE_W;
        roadScrollX = (roadScrollX + speedPxPerSec * dt) % 120;
        wheelAngle -= (speedPxPerSec * dt) / Math.max(14, wheelRadius);
      }

      // Independent body air suspension displacement (zero vertical engine shaking!)
      const maxDropPx = wheelRadius * 0.62;
      const frontDrop = ((68 - c.frontHeight) / 100) * maxDropPx;
      const rearDrop = ((68 - c.rearHeight) / 100) * maxDropPx;
      const avgDrop = (frontDrop + rearDrop) * 0.5;
      const pitchAngle = Math.atan2(rearDrop - frontDrop, rearWheelX - frontWheelX);
      const highwayMicroFloat =
        c.currentSpeedKmH > 70 ? Math.sin(ts * 0.018) * (speedNorm * 0.28) : 0;
      const bodyOffsetY = avgDrop + highwayMicroFloat;

      // Pneumatic air release mist puffs
      if (c.mistPulse.id !== lastMistIdRef.current) {
        lastMistIdRef.current = c.mistPulse.id;
        if (c.mistPulse.front) {
          for (let i = 0; i < 8; i++) {
            mists.push({
              x: frontWheelX + (Math.random() - 0.5) * wheelRadius * 0.85,
              y: roadY - Math.random() * 8,
              vx: (Math.random() - 0.4) * 90 + (c.currentSpeedKmH > 0 ? 150 : 0),
              vy: -12 - Math.random() * 24,
              r: 6 + Math.random() * 9,
              alpha: 0.44,
            });
          }
        }
        if (c.mistPulse.rear) {
          for (let i = 0; i < 8; i++) {
            mists.push({
              x: rearWheelX + (Math.random() - 0.4) * wheelRadius * 0.85,
              y: roadY - Math.random() * 8,
              vx: (Math.random() - 0.2) * 90 + (c.currentSpeedKmH > 0 ? 150 : 0),
              vy: -12 - Math.random() * 24,
              r: 6 + Math.random() * 9,
              alpha: 0.44,
            });
          }
        }
      }

      // Sparks burst backward (+vx) when slammed (<= 7%) & moving
      const isFrontScraping = c.currentSpeedKmH > 8 && c.frontHeight <= 7;
      const isRearScraping = c.currentSpeedKmH > 8 && c.rearHeight <= 7;
      if (isFrontScraping || isRearScraping) {
        scrapeAccumulator += dt * (44 + speedNorm * 115);
        while (scrapeAccumulator >= 1) {
          scrapeAccumulator -= 1;
          const useFront = isFrontScraping && (!isRearScraping || Math.random() < 0.5);
          const sx = useFront
            ? carX + carDrawW * 0.27 + (Math.random() - 0.5) * carDrawW * 0.14
            : carX + carDrawW * 0.72 + (Math.random() - 0.5) * carDrawW * 0.14;
          sparks.push({
            x: sx,
            y: roadY - 2,
            vx: 190 + speedPxPerSec * 0.68 + Math.random() * 260,
            vy: -34 - Math.random() * 96,
            life: 0,
            maxLife: 0.26 + Math.random() * 0.32,
            size: 1.6 + Math.random() * 2.1,
          });
        }
      }

      // Subtle exhaust vapor
      if (c.engineRunning || c.engineCranking) {
        exhaustTimer += dt;
        const interval = c.currentSpeedKmH > 10 ? 0.045 : 0.14;
        if (exhaustTimer >= interval) {
          exhaustTimer = 0;
          exhausts.push({
            x: carX + carDrawW * 0.945,
            y: carBaseY + carDrawH * 0.67 + bodyOffsetY,
            vx: c.currentSpeedKmH > 10 ? speedPxPerSec * 0.52 + 45 : 24 + Math.random() * 14,
            vy: -7 - Math.random() * 12,
            r: 3.5 + Math.random() * 3.5,
            alpha: c.engineCranking ? 0.24 : 0.14,
          });
        }
      }

      // 1) Night Sky
      const skyGrad = ctx.createLinearGradient(0, 0, 0, roadY);
      skyGrad.addColorStop(0, '#04060b');
      skyGrad.addColorStop(0.55, '#091020');
      skyGrad.addColorStop(1, '#10182b');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, w, roadY);

      // 2) Midnight City Skyline scrolling RIGHT (+x)
      if (cityTile) {
        for (let drawX = cityScrollX - CITY_TILE_W; drawX < w; drawX += CITY_TILE_W) {
          ctx.drawImage(cityTile, Math.round(drawX), 0);
        }
      }

      // High-speed airflow streaks (> 140 km/h)
      if (c.currentSpeedKmH > 140) {
        const streakStrength = Math.min(1, (c.currentSpeedKmH - 140) / 180);
        ctx.lineWidth = 1.25;
        for (const st of streaks) {
          st.x = (st.x + speedPxPerSec * 0.9 * st.speedMul * dt) % (w + 160);
          const sy = roadY * st.yFrac;
          const slen = st.len * (0.7 + streakStrength * 1.45);
          ctx.strokeStyle = `rgba(203, 213, 225, ${(st.alpha * streakStrength).toFixed(2)})`;
          ctx.beginPath();
          ctx.moveTo(st.x - slen, sy);
          ctx.lineTo(st.x, sy);
          ctx.stroke();
        }
      }

      // 3) Asphalt Highway & Road Lines scrolling RIGHT (+x)
      const roadGrad = ctx.createLinearGradient(0, roadY - 4, 0, h);
      roadGrad.addColorStop(0, '#0d111a');
      roadGrad.addColorStop(0.25, '#090c12');
      roadGrad.addColorStop(1, '#050609');
      ctx.fillStyle = roadGrad;
      ctx.fillRect(0, roadY - 4, w, h - roadY + 4);

      ctx.fillStyle = 'rgba(148, 163, 184, 0.16)';
      ctx.fillRect(0, roadY - 4, w, 1.5);

      ctx.fillStyle = 'rgba(226, 232, 240, 0.34)';
      const dashY = roadY + (h - roadY) * 0.46;
      const dashWidth = 44 + speedNorm * 32;
      for (let dx = roadScrollX - 120; dx < w + 80; dx += 120) {
        ctx.fillRect(dx, dashY, dashWidth, 3);
      }

      // 4) Realistic Xenon/LED Low-Beam Projector Cone on Asphalt
      const headLensX = carX + carDrawW * 0.088;
      const headLensY = carBaseY + carDrawH * 0.517 + bodyOffsetY;
      const tailScreenX = carX + carDrawW * 0.935;
      if (c.headlightsOn) {
        const beamLen = carDrawW * 0.85;
        const cone = ctx.createLinearGradient(headLensX, headLensY, headLensX - beamLen, roadY + 8);
        cone.addColorStop(0, 'rgba(224, 242, 254, 0.42)');
        cone.addColorStop(0.32, 'rgba(186, 230, 253, 0.18)');
        cone.addColorStop(1, 'rgba(186, 230, 253, 0)');
        ctx.fillStyle = cone;
        ctx.beginPath();
        ctx.moveTo(headLensX, headLensY - 3);
        ctx.lineTo(headLensX - beamLen, roadY - 6);
        ctx.lineTo(headLensX - beamLen, h);
        ctx.lineTo(headLensX - 8, roadY + 14);
        ctx.closePath();
        ctx.fill();

        // Asphalt surface reflection stripe in front of bumper
        const roadSplash = ctx.createLinearGradient(headLensX - 4, roadY + 5, headLensX - beamLen * 0.82, roadY + 5);
        roadSplash.addColorStop(0, 'rgba(224, 242, 254, 0.28)');
        roadSplash.addColorStop(1, 'rgba(224, 242, 254, 0)');
        ctx.fillStyle = roadSplash;
        ctx.beginPath();
        ctx.ellipse(headLensX - beamLen * 0.34, roadY + 7, beamLen * 0.38, 7, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (c.engineRunning) {
        // Subtle daytime running light road bounce
        const drlLen = carDrawW * 0.24;
        const drl = ctx.createLinearGradient(headLensX, roadY, headLensX - drlLen, roadY);
        drl.addColorStop(0, 'rgba(224, 242, 254, 0.14)');
        drl.addColorStop(1, 'rgba(224, 242, 254, 0)');
        ctx.fillStyle = drl;
        ctx.beginPath();
        ctx.moveTo(headLensX, headLensY);
        ctx.lineTo(headLensX - drlLen, roadY - 2);
        ctx.lineTo(headLensX - drlLen, roadY + 10);
        ctx.lineTo(headLensX, roadY + 6);
        ctx.closePath();
        ctx.fill();
      }

      // Ground amber reflection during hazard blink phase
      if (c.hazardOn && c.hazardBlinkPhase) {
        const fAmb = ctx.createRadialGradient(
          headLensX - 4,
          roadY + 3,
          2,
          headLensX - 4,
          roadY + 3,
          wheelRadius * 2.0
        );
        fAmb.addColorStop(0, 'rgba(251, 191, 36, 0.32)');
        fAmb.addColorStop(1, 'rgba(245, 158, 11, 0)');
        ctx.fillStyle = fAmb;
        ctx.fillRect(
          headLensX - wheelRadius * 2.2,
          roadY - wheelRadius * 0.8,
          wheelRadius * 4.4,
          wheelRadius * 1.9
        );

        const rAmb = ctx.createRadialGradient(
          tailScreenX,
          roadY + 3,
          2,
          tailScreenX,
          roadY + 3,
          wheelRadius * 2.0
        );
        rAmb.addColorStop(0, 'rgba(251, 191, 36, 0.30)');
        rAmb.addColorStop(1, 'rgba(245, 158, 11, 0)');
        ctx.fillStyle = rAmb;
        ctx.fillRect(
          tailScreenX - wheelRadius * 2.2,
          roadY - wheelRadius * 0.8,
          wheelRadius * 4.4,
          wheelRadius * 1.9
        );
      }

      // Police strobe cycle (fast double-blip red <-> blue + white headlamp wig-wag)
      const strobeCycle = c.strobesOn ? (ts % 640) / 640 : -1;
      const strobeRedFlash =
        strobeCycle >= 0 &&
        ((strobeCycle >= 0.0 && strobeCycle < 0.085) ||
          (strobeCycle >= 0.145 && strobeCycle < 0.23));
      const strobeBlueFlash =
        strobeCycle >= 0 &&
        ((strobeCycle >= 0.34 && strobeCycle < 0.425) ||
          (strobeCycle >= 0.485 && strobeCycle < 0.57));

      if (strobeRedFlash || strobeBlueFlash) {
        const sColor = strobeRedFlash ? '239, 68, 68' : '56, 189, 248';
        const roadStrobe = ctx.createRadialGradient(
          headLensX - carDrawW * 0.08,
          roadY + 6,
          4,
          headLensX - carDrawW * 0.08,
          roadY + 6,
          carDrawW * 0.32
        );
        roadStrobe.addColorStop(0, `rgba(${sColor}, 0.42)`);
        roadStrobe.addColorStop(0.45, `rgba(${sColor}, 0.14)`);
        roadStrobe.addColorStop(1, `rgba(${sColor}, 0)`);
        ctx.fillStyle = roadStrobe;
        ctx.beginPath();
        ctx.ellipse(headLensX - carDrawW * 0.1, roadY + 7, carDrawW * 0.32, 12, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // 5) Ground Contact Shadow
      const carCenterX = carX + carDrawW * 0.5;
      const shGrad = ctx.createRadialGradient(
        carCenterX,
        roadY + 3,
        carDrawW * 0.14,
        carCenterX,
        roadY + 3,
        carDrawW * 0.52
      );
      shGrad.addColorStop(0, 'rgba(0,0,0,0.95)');
      shGrad.addColorStop(0.75, 'rgba(0,0,0,0.68)');
      shGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = shGrad;
      ctx.beginPath();
      ctx.ellipse(carCenterX, roadY + 3, carDrawW * 0.48, wheelRadius * 0.34, 0, 0, Math.PI * 2);
      ctx.fill();

      // 6) Layer: Dark Inner Wheel Wells (follow suspension height)
      ctx.save();
      ctx.translate(carCenterX, wheelY + bodyOffsetY);
      ctx.rotate(pitchAngle);
      ctx.translate(-carCenterX, -(wheelY + bodyOffsetY));
      ctx.fillStyle = '#030407';
      ctx.beginPath();
      ctx.arc(frontWheelX, wheelY + bodyOffsetY, wheelRadius * 1.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(rearWheelX, wheelY + bodyOffsetY, wheelRadius * 1.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 7) Layer: Concentric Rotating Wheels (exact bbox center = 0 wobble)
      const drawWheelSpriteAt = (sprite: HTMLCanvasElement | undefined, wx: number, wy: number) => {
        if (!sprite) return;
        ctx.save();
        ctx.translate(wx, wy);
        ctx.rotate(wheelAngle);
        ctx.drawImage(sprite, -wheelRadius, -wheelRadius, wheelRadius * 2, wheelRadius * 2);
        ctx.restore();
      };
      drawWheelSpriteAt(wheelSprites?.front, frontWheelX, wheelY);
      drawWheelSpriteAt(wheelSprites?.rear, rearWheelX, wheelY);

      // 8) Layer: Camry Body Shell + Focused Headlight Optics + Amber Hazard LEDs
      ctx.save();
      ctx.translate(carCenterX, wheelY + bodyOffsetY);
      ctx.rotate(pitchAngle);
      ctx.translate(-carCenterX, -(wheelY + bodyOffsetY));

      if (carBodySprite) {
        ctx.drawImage(carBodySprite, carX, carBaseY + bodyOffsetY, carDrawW, carDrawH);
      }

      // Crisp Xenon/LED Projector Optic Glow
      if (c.headlightsOn || c.engineRunning) {
        const hlCoreX = carX + carDrawW * 0.118;
        const hlCoreY = carBaseY + carDrawH * 0.496 + bodyOffsetY;
        const drlX = carX + carDrawW * 0.116;
        const drlY = carBaseY + carDrawH * 0.510 + bodyOffsetY;

        if (c.headlightsOn) {
          const halo = ctx.createRadialGradient(
            hlCoreX,
            hlCoreY,
            1,
            hlCoreX,
            hlCoreY,
            wheelRadius * 0.62
          );
          halo.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
          halo.addColorStop(0.28, 'rgba(224, 242, 254, 0.62)');
          halo.addColorStop(1, 'rgba(186, 230, 253, 0)');
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(hlCoreX, hlCoreY, wheelRadius * 0.62, 0, Math.PI * 2);
          ctx.fill();
        }

        // Crisp DRL light-guide streak along upper headlamp edge
        ctx.strokeStyle = c.headlightsOn ? 'rgba(240, 249, 255, 0.92)' : 'rgba(224, 242, 254, 0.68)';
        ctx.lineWidth = Math.max(1.5, carDrawH * 0.005);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(carX + carDrawW * 0.088, hlCoreY + carDrawH * 0.014);
        ctx.quadraticCurveTo(drlX, drlY - 2, carX + carDrawW * 0.146, hlCoreY - carDrawH * 0.004);
        ctx.stroke();

        // Clean ruby LED tail-bar
        const tlX = carX + carDrawW * 0.897;
        const tlY = carBaseY + carDrawH * 0.470 + bodyOffsetY;
        const tGlow = ctx.createRadialGradient(tlX, tlY, 1, tlX, tlY, wheelRadius * 0.58);
        tGlow.addColorStop(0, c.headlightsOn ? 'rgba(254, 202, 202, 0.92)' : 'rgba(248, 113, 113, 0.55)');
        tGlow.addColorStop(0.38, c.headlightsOn ? 'rgba(239, 68, 68, 0.55)' : 'rgba(239, 68, 68, 0.25)');
        tGlow.addColorStop(1, 'rgba(239, 68, 68, 0)');
        ctx.fillStyle = tGlow;
        ctx.beginPath();
        ctx.arc(tlX, tlY, wheelRadius * 0.58, 0, Math.PI * 2);
        ctx.fill();
      }

      // Crisp Synchronized Amber Hazard LED Signals (Measured Exact Front Corner + Side Mirror 0.3599,0.4073 + Rear Taillight)
      if (c.hazardOn && c.hazardBlinkPhase) {
        const drawAmberLed = (x: number, y: number, rx: number, ry: number, rotRad: number, bloomR: number) => {
          const bloom = ctx.createRadialGradient(x, y, 1, x, y, bloomR);
          bloom.addColorStop(0, 'rgba(255, 224, 102, 0.98)');
          bloom.addColorStop(0.28, 'rgba(255, 159, 10, 0.85)');
          bloom.addColorStop(0.62, 'rgba(245, 130, 0, 0.35)');
          bloom.addColorStop(1, 'rgba(245, 130, 0, 0)');
          ctx.fillStyle = bloom;
          ctx.beginPath();
          ctx.arc(x, y, bloomR, 0, Math.PI * 2);
          ctx.fill();

          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(rotRad);
          ctx.fillStyle = '#ffd147';
          ctx.beginPath();
          ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        };

        // 1. Front headlight amber turn-signal corner (measured 0.1425, 0.5103)
        drawAmberLed(
          carX + carDrawW * 0.1425,
          carBaseY + carDrawH * 0.5103 + bodyOffsetY,
          Math.max(3.5, carDrawW * 0.011),
          Math.max(1.8, carDrawH * 0.008),
          -0.22,
          wheelRadius * 0.72
        );

        // 2. Side mirror LED indicator bar (measured exact 0.3599, 0.4073)
        drawAmberLed(
          carX + carDrawW * 0.3599,
          carBaseY + carDrawH * 0.4073 + bodyOffsetY,
          Math.max(2.6, carDrawW * 0.0065),
          Math.max(1.2, carDrawH * 0.0045),
          0.08,
          wheelRadius * 0.38
        );

        // 3. Rear taillight amber turn signal (measured 0.909, 0.464)
        drawAmberLed(
          carX + carDrawW * 0.909,
          carBaseY + carDrawH * 0.464 + bodyOffsetY,
          Math.max(4.0, carDrawW * 0.012),
          Math.max(2.0, carDrawH * 0.0085),
          0.16,
          wheelRadius * 0.74
        );
      }

      // Crisp Windshield Visor & Grille Red-Blue Strobe Modules + White Xenon Wig-Wag
      if (strobeRedFlash || strobeBlueFlash) {
        const drawStrobeUnit = (
          sx: number,
          sy: number,
          rgb: string,
          coreHex: string,
          radius: number,
          barW: number,
          barH: number
        ) => {
          const g = ctx.createRadialGradient(sx, sy, 1, sx, sy, radius);
          g.addColorStop(0, coreHex);
          g.addColorStop(0.24, `rgba(${rgb}, 0.92)`);
          g.addColorStop(0.55, `rgba(${rgb}, 0.36)`);
          g.addColorStop(1, `rgba(${rgb}, 0)`);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(sx, sy, radius, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.roundRect(sx - barW * 0.5, sy - barH * 0.5, barW, barH, 2);
          ctx.fill();
        };

        const visorX = carX + carDrawW * (strobeRedFlash ? 0.342 : 0.362);
        const visorY = carBaseY + carDrawH * 0.326 + bodyOffsetY;
        const grilleX = carX + carDrawW * (strobeRedFlash ? 0.072 : 0.079);
        const grilleY = carBaseY + carDrawH * (strobeRedFlash ? 0.562 : 0.578) + bodyOffsetY;
        const strobeRgb = strobeRedFlash ? '239, 68, 68' : '59, 130, 246';
        const strobeCore = strobeRedFlash ? 'rgba(254, 202, 202, 0.98)' : 'rgba(191, 219, 254, 0.98)';

        drawStrobeUnit(
          visorX,
          visorY,
          strobeRgb,
          strobeCore,
          wheelRadius * 0.92,
          Math.max(7, carDrawW * 0.015),
          Math.max(2.6, carDrawH * 0.009)
        );
        drawStrobeUnit(
          grilleX,
          grilleY,
          strobeRgb,
          strobeCore,
          wheelRadius * 0.85,
          Math.max(6, carDrawW * 0.013),
          Math.max(2.6, carDrawH * 0.009)
        );

        // Crisp white-cyan headlamp wig-wag flash during blue half-cycle
        if (strobeBlueFlash) {
          const wigX = carX + carDrawW * 0.118;
          const wigY = carBaseY + carDrawH * 0.496 + bodyOffsetY;
          drawStrobeUnit(
            wigX,
            wigY,
            '224, 242, 254',
            'rgba(255, 255, 255, 0.99)',
            wheelRadius * 0.78,
            Math.max(5, carDrawW * 0.011),
            Math.max(2.4, carDrawH * 0.008)
          );
        }
      }

      ctx.restore();

      // 9) Exhaust Vapor
      for (let i = exhausts.length - 1; i >= 0; i--) {
        const p = exhausts[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.r += 14 * dt;
        p.alpha -= 0.34 * dt;
        if (p.alpha <= 0) {
          exhausts.splice(i, 1);
          continue;
        }
        ctx.fillStyle = `rgba(203, 213, 225, ${p.alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // 10) Pneumatic Air Release Mist
      for (let i = mists.length - 1; i >= 0; i--) {
        const m = mists[i];
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        m.r += 26 * dt;
        m.alpha -= 0.72 * dt;
        if (m.alpha <= 0) {
          mists.splice(i, 1);
          continue;
        }
        ctx.fillStyle = `rgba(226, 232, 240, ${m.alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // 11) Scrape Sparks
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.life += dt;
        if (s.life >= s.maxLife) {
          sparks.splice(i, 1);
          continue;
        }
        s.vy += 420 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        if (s.y > roadY) {
          s.y = roadY;
          s.vy = -Math.abs(s.vy) * 0.48;
        }
        const t = 1 - s.life / s.maxLife;
        ctx.strokeStyle =
          t > 0.55
            ? `rgba(254, 240, 138, ${t.toFixed(2)})`
            : `rgba(249, 115, 22, ${t.toFixed(2)})`;
        ctx.lineWidth = s.size;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x - s.vx * 0.022, s.y - s.vy * 0.022);
        ctx.stroke();
      }

      ctx.restore();
    };

    rafId = window.requestAnimationFrame(renderFrame);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  return (
    <div className="rounded-[20px] bg-[#06080d] border border-white/10 overflow-hidden shadow-[0_20px_48px_rgba(0,0,0,0.72)] select-none">
      {/* Top Interactive Vehicle Controls & Speed System Bar (up to 320 км/ч) */}
      <div className="px-3 sm:px-4 py-2.5 bg-[#090c14]/90 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={ctrl.handleToggleEngine}
            aria-pressed={ctrl.engineRunning || ctrl.engineCranking}
            className={`inline-flex items-center gap-1.5 h-8 px-2.5 sm:px-3 rounded-lg text-[11px] font-semibold tracking-wide uppercase transition-colors cursor-pointer whitespace-nowrap ${
              ctrl.engineCranking
                ? 'bg-amber-400/25 border border-amber-400 text-amber-200'
                : ctrl.engineRunning
                  ? 'bg-emerald-500/20 border border-emerald-400/70 text-emerald-300'
                  : 'bg-[#121622] text-white/90 border border-white/15 hover:border-white/30'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>
              {ctrl.engineCranking ? 'Запуск...' : ctrl.engineRunning ? 'Заведена' : 'Завести'}
            </span>
          </button>

          <button
            type="button"
            onClick={ctrl.handleToggleDrive}
            aria-pressed={ctrl.driving}
            className={`inline-flex items-center gap-1.5 h-8 px-2.5 sm:px-3 rounded-lg text-[11px] font-semibold tracking-wider uppercase transition-colors cursor-pointer whitespace-nowrap ${
              ctrl.driving
                ? 'bg-amber-400 text-[#0a0c12]'
                : 'bg-[#121622] text-white/90 border border-white/15 hover:border-white/30'
            }`}
          >
            {ctrl.driving ? (
              <>
                <Pause className="w-3.5 h-3.5 fill-current shrink-0" aria-hidden="true" />
                <span>Стоп</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-current shrink-0" aria-hidden="true" />
                <span>Ехать</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={ctrl.handleToggleHeadlights}
            aria-label="Ближний свет и габариты"
            aria-pressed={ctrl.headlightsOn}
            className={`inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
              ctrl.headlightsOn
                ? 'bg-sky-400/20 border-sky-300/65 text-sky-200 shadow-[0_0_12px_rgba(56,189,248,0.28)]'
                : 'bg-[#121622] border-white/15 text-white/75 hover:text-white'
            }`}
          >
            <Sun className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Фары</span>
          </button>

          <button
            type="button"
            onClick={ctrl.handleToggleHazard}
            aria-label="Включить аварийные огни"
            aria-pressed={ctrl.hazardOn}
            className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border text-[11px] font-semibold tracking-wide transition-colors cursor-pointer whitespace-nowrap ${
              ctrl.hazardOn
                ? ctrl.hazardBlinkPhase
                  ? 'bg-amber-500/25 border-amber-400 text-amber-300 shadow-[0_0_14px_rgba(245,158,11,0.45)]'
                  : 'bg-amber-500/10 border-amber-400/35 text-amber-200/60'
                : 'bg-[#121622] border-white/15 text-white/75 hover:text-white'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Аварийка</span>
          </button>

          <button
            type="button"
            onClick={ctrl.handleToggleStrobes}
            aria-label="Включить стробоскопы"
            aria-pressed={ctrl.strobesOn}
            className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border text-[11px] font-semibold tracking-wide transition-colors cursor-pointer whitespace-nowrap ${
              ctrl.strobesOn
                ? 'bg-gradient-to-r from-red-500/30 to-sky-500/30 border-sky-400/80 text-white shadow-[0_0_14px_rgba(56,189,248,0.38)]'
                : 'bg-[#121622] border-white/15 text-white/75 hover:text-white'
            }`}
          >
            <Zap
              className={`w-3.5 h-3.5 shrink-0 ${ctrl.strobesOn ? 'text-sky-300' : ''}`}
              aria-hidden="true"
            />
            <span>Стробоскопы</span>
          </button>

          <button
            type="button"
            onClick={ctrl.handleToggleMute}
            aria-label={ctrl.pnevmaMuted ? 'Включить звук авто и пневмы' : 'Выключить звук авто и пневмы'}
            aria-pressed={!ctrl.pnevmaMuted}
            className={`w-8 h-8 rounded-lg flex items-center justify-center border transition-colors cursor-pointer shrink-0 ${
              !ctrl.pnevmaMuted
                ? 'bg-[#121622] border-white/15 text-white hover:border-white/30'
                : 'bg-white/[0.03] border-white/10 text-white/40 hover:text-white/75'
            }`}
          >
            {ctrl.pnevmaMuted ? (
              <VolumeX className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Volume2 className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        </div>

        {/* Gear Indicator + Live Speedometer + Speed System Presets (up to 320 km/h) */}
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <div className="inline-flex items-center gap-1 h-8 px-2 rounded-lg bg-[#121622] border border-white/12 text-xs text-white/90">
            <span
              className={`font-hardware text-[11px] px-1.5 py-0.5 rounded ${
                ctrl.gearLabel === 'P'
                  ? 'bg-white/10 text-white/60'
                  : 'bg-amber-400/20 text-amber-300'
              }`}
            >
              {ctrl.gearLabel}
            </span>
            <button
              type="button"
              onClick={() => ctrl.handleSpeedDelta(-20)}
              aria-label="Уменьшить скорость"
              className="w-5 h-5 rounded flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              −
            </button>
            <span className="mono-nums font-medium min-w-[68px] text-center">
              {ctrl.currentSpeedKmH} км/ч
            </span>
            <button
              type="button"
              onClick={() => ctrl.handleSpeedDelta(20)}
              aria-label="Увеличить скорость"
              className="w-5 h-5 rounded flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              +
            </button>
          </div>

          <div className="hidden sm:inline-flex items-center h-8 p-0.5 rounded-lg bg-[#121622] border border-white/12 gap-0.5">
            {SPEED_PRESETS.map((kmh) => {
              const selected = ctrl.targetSpeedKmH === kmh;
              return (
                <button
                  key={kmh}
                  type="button"
                  onClick={() => ctrl.handleSetSpeedPreset(kmh)}
                  aria-pressed={selected}
                  title={`Разгон до ${MAX_CAMRY_SPEED_KMH} км/ч`}
                  className={`h-6 px-1.5 rounded text-[10.5px] mono-nums font-medium transition-colors cursor-pointer ${
                    selected
                      ? 'bg-amber-400/25 text-amber-300 border border-amber-400/45'
                      : 'text-white/55 hover:text-white border border-transparent'
                  }`}
                >
                  {kmh}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Larger Viewport: Layered Real Camry Body + Concentric Wheels + Forward City Highway */}
      <div className="relative w-full h-[195px] sm:h-[250px] lg:h-[290px] overflow-hidden bg-[#06080d]">
        <canvas
          ref={canvasRef}
          className="w-full h-full block"
          aria-label="Послойная модель Toyota Camry с отдельными вращающимися колёсами и ночным городом"
        />
        <div className="absolute top-2 right-3 text-right pointer-events-none">
          <span className="text-[9.5px] font-hardware tracking-[0.2em] text-white/25 uppercase">
            ALPAN HAZARD
          </span>
        </div>
      </div>
    </div>
  );
};
