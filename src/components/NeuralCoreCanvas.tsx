import {useEffect, useRef} from 'react';
import {CoreLook, OrbState} from '../types';

interface NeuralCoreCanvasProps {
  state: OrbState;
  look: CoreLook;
  micLevel: number;
  accentHex: string;
  size?: number;
}

interface Particle {
  theta: number;
  phi: number;
  baseRadius: number;
  speed: number;
  size: number;
}

function hexToRgb(hex: string): {r: number; g: number; b: number} {
  const clean = hex.replace('#', '');
  const num = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function NeuralCoreCanvas({
  state,
  look,
  micLevel,
  accentHex,
  size = 240,
}: NeuralCoreCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef(state);
  const lookRef = useRef(look);
  const micRef = useRef(micLevel);
  const colorRef = useRef(accentHex);

  stateRef.current = state;
  lookRef.current = look;
  micRef.current = micLevel;
  colorRef.current = accentHex;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.scale(dpr, dpr);

    const particles: Particle[] = [];
    const count = 170;
    for (let i = 0; i < count; i++) {
      particles.push({
        theta: Math.acos(1 - (2 * (i + 0.5)) / count),
        phi: Math.PI * (1 + Math.sqrt(5)) * i,
        baseRadius: size * 0.27,
        speed: 0.4 + (i % 7) * 0.08,
        size: 1.1 + (i % 3) * 0.55,
      });
    }

    let rafId = 0;
    let time = 0;
    let smoothedMic = 0;

    const render = () => {
      const st = stateRef.current;
      const lk = lookRef.current;
      const targetMic = micRef.current;
      smoothedMic += (targetMic - smoothedMic) * 0.22;

      const rgb = hexToRgb(colorRef.current || '#ef4444');
      const speedMult =
        st === 'thinking' ? 2.4 : st === 'tool' ? 2.0 : st === 'speaking' ? 1.7 : st === 'listening' ? 1.4 : 0.7;
      time += 0.016 * speedMult;

      ctx.clearRect(0, 0, size, size);
      const cx = size / 2;
      const cy = size / 2;

      // Subtle atmospheric radial aura
      const auraRadius = size * (0.36 + smoothedMic * 0.1 + (st === 'speaking' ? Math.sin(time * 6) * 0.03 : 0));
      const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, auraRadius);
      grad.addColorStop(0, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${st === 'idle' ? 0.22 : 0.36})`);
      grad.addColorStop(0.65, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.08)`);
      grad.addColorStop(1, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, auraRadius, 0, Math.PI * 2);
      ctx.fill();

      // Tool-use concentric telemetry rings
      if (st === 'tool' || st === 'thinking') {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(time * 0.9);
        ctx.strokeStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.45)`;
        ctx.lineWidth = 1.25;
        ctx.setLineDash([8, 10]);
        ctx.beginPath();
        ctx.arc(0, 0, size * 0.35, 0, Math.PI * 2);
        ctx.stroke();

        ctx.rotate(-time * 1.6);
        ctx.strokeStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.26)`;
        ctx.setLineDash([4, 8]);
        ctx.beginPath();
        ctx.arc(0, 0, size * 0.41, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      if (lk === 'humanoid') {
        // Sentinel Humanoid Hologram Mode
        const pulse = st === 'speaking' ? Math.sin(time * 10) * 4 : st === 'listening' ? smoothedMic * 10 : 0;
        ctx.save();
        ctx.translate(cx, cy);

        // Outer angular visor silhouette
        ctx.strokeStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.78)`;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(0, -size * 0.28);
        ctx.lineTo(size * 0.17, -size * 0.18);
        ctx.lineTo(size * 0.2, size * 0.04);
        ctx.lineTo(size * 0.11, size * 0.23);
        ctx.lineTo(0, size * 0.28);
        ctx.lineTo(-size * 0.11, size * 0.23);
        ctx.lineTo(-size * 0.2, size * 0.04);
        ctx.lineTo(-size * 0.17, -size * 0.18);
        ctx.closePath();
        ctx.stroke();

        // Brow & eye optics
        const eyeY = -size * 0.04;
        const eyeSpread = size * 0.075;
        ctx.fillStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.95)`;
        ctx.beginPath();
        ctx.moveTo(-eyeSpread - 12, eyeY - 3);
        ctx.lineTo(-eyeSpread + 10, eyeY + 1);
        ctx.lineTo(-eyeSpread - 8, eyeY + 4);
        ctx.closePath();
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(eyeSpread + 12, eyeY - 3);
        ctx.lineTo(eyeSpread - 10, eyeY + 1);
        ctx.lineTo(eyeSpread + 8, eyeY + 4);
        ctx.closePath();
        ctx.fill();

        // Reactive vocal synthesizer bars
        const bars = 9;
        const barWidth = 3;
        const gap = 4;
        const totalW = bars * barWidth + (bars - 1) * gap;
        for (let b = 0; b < bars; b++) {
          const distFromCenter = Math.abs(b - (bars - 1) / 2);
          const wave =
            st === 'speaking'
              ? Math.abs(Math.sin(time * 9 + b * 0.7)) * 16 + 4
              : st === 'listening'
                ? Math.max(3, (smoothedMic * 24 + Math.sin(time * 5 + b) * 3) * (1 - distFromCenter * 0.14))
                : 3 + Math.sin(time * 2 + b * 0.6) * 1.5;
          const bx = -totalW / 2 + b * (barWidth + gap);
          const by = size * 0.12 - wave / 2 + pulse * 0.15;
          ctx.fillStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.85)`;
          ctx.fillRect(bx, by, barWidth, wave);
        }
        ctx.restore();
      } else {
        // 3D Projected Particle Neural Orb
        const cosY = Math.cos(time * 0.65);
        const sinY = Math.sin(time * 0.65);
        const cosX = Math.cos(time * 0.35);
        const sinX = Math.sin(time * 0.35);

        const projected: Array<{x: number; y: number; z: number; alpha: number; r: number}> = [];

        for (let i = 0; i < particles.length; i++) {
          const p = particles[i];
          const ripple =
            st === 'listening'
              ? Math.sin(p.theta * 5 + time * 4) * (4 + smoothedMic * 18)
              : st === 'speaking'
                ? Math.sin(p.phi * 3 + time * 7) * 7
                : st === 'thinking'
                  ? -size * 0.04 + Math.cos(p.theta * 4 + time * 6) * 4
                  : Math.sin(p.theta * 3 + time * 2) * 2.5;

          const rad = p.baseRadius + ripple;
          const px = rad * Math.sin(p.theta) * Math.cos(p.phi + time * 0.25);
          const py = rad * Math.cos(p.theta);
          const pz = rad * Math.sin(p.theta) * Math.sin(p.phi + time * 0.25);

          // Rotate Y then X
          const x1 = px * cosY - pz * sinY;
          const z1 = pz * cosY + px * sinY;
          const y2 = py * cosX - z1 * sinX;
          const z2 = z1 * cosX + py * sinX;

          const depth = (z2 + size * 0.35) / (size * 0.7);
          const alpha = Math.max(0.18, Math.min(0.95, depth));
          projected.push({
            x: cx + x1,
            y: cy + y2,
            z: z2,
            alpha,
            r: p.size * (0.7 + depth * 0.55),
          });
        }

        projected.sort((a, b) => a.z - b.z);
        for (const pt of projected) {
          ctx.fillStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${pt.alpha})`;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [size]);

  return (
    <canvas
      ref={canvasRef}
      style={{width: size, height: size}}
      className="block select-none pointer-events-none"
      aria-label="OpenUltron neural audio reactive core"
    />
  );
}
