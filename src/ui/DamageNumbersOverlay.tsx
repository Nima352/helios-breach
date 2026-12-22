import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import * as THREE from 'three';
import type { DamageCalloutStyle, DamageNumberEvent } from '../types/combat';
import type { OverlayFrame } from '../engine/GameEngine';

export interface DamageNumbersOverlayHandle {
  pushDamageNumber: (evt: DamageNumberEvent) => void;
  renderFrame: (frame: OverlayFrame) => void;
}

interface FloatingNumber {
  active: boolean;
  worldX: number;
  worldY: number;
  worldZ: number;
  driftX: number;
  text: string;
  subText: string;
  color: string;
  isBold: boolean;
  age: number;
  lifetime: number;
}

const POOL_SIZE = 48;
const _projVec = new THREE.Vector3();

const STYLE_COLORS: Record<DamageCalloutStyle, string> = {
  kinetic: '#f1f5f9',
  crit: '#ff3b30',
  arc_wet: '#38f2ff',
  arc: '#7dd3fc',
  thermal: '#ff8a24',
  cryo: '#bae6fd',
  plasma: '#00e5ff',
  explosive: '#fbbf24',
  shatter: '#e0f2fe',
  overcharge: '#00e5ff',
  pierce: '#fbbf24',
  singularity: '#c084fc',
  armored: '#94a3b8',
  deflect: '#00f0ff',
  evade: '#38bdf8',
  acid: '#a3e635',
  elite: '#ff526b',
  ricochet: '#fbbf24',
  solar: '#ff6a00',
  ambush: '#38f2ff',
  turret: '#10b981',
  levelup: '#ff9d00',
  legendary: '#ff9d00',
  overlord: '#ffd700',
  stagger: '#facc15',
  weakpoint: '#38f2ff',
};

export const DamageNumbersOverlay = forwardRef<DamageNumbersOverlayHandle>((_, ref) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const poolRef = useRef<FloatingNumber[]>([]);
  const cursorRef = useRef(0);
  const spinRef = useRef(0);

  if (poolRef.current.length === 0) {
    for (let i = 0; i < POOL_SIZE; i++) {
      poolRef.current.push({
        active: false,
        worldX: 0,
        worldY: 0,
        worldZ: 0,
        driftX: 0,
        text: '',
        subText: '',
        color: '#f1f5f9',
        isBold: false,
        age: 0,
        lifetime: 0.9,
      });
    }
  }

  useEffect(() => {
    const syncSize = () => {
      const c = canvasRef.current;
      if (!c) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      c.width = Math.max(1, Math.floor(window.innerWidth * dpr));
      c.height = Math.max(1, Math.floor(window.innerHeight * dpr));
    };
    syncSize();
    window.addEventListener('resize', syncSize);
    return () => window.removeEventListener('resize', syncSize);
  }, []);

  useImperativeHandle(ref, () => ({
    pushDamageNumber(evt: DamageNumberEvent) {
      const pool = poolRef.current;
      const item = pool[cursorRef.current];
      cursorRef.current = (cursorRef.current + 1) % POOL_SIZE;

      item.active = true;
      item.worldX = evt.worldX;
      item.worldY = evt.worldY;
      item.worldZ = evt.worldZ;
      item.driftX = (Math.random() - 0.5) * 26;
      item.text = evt.text;
      item.subText = evt.subText ?? '';
      item.color = STYLE_COLORS[evt.style] ?? '#f1f5f9';
      item.isBold = evt.isBold;
      item.age = 0;
      item.lifetime = evt.isBold ? 1.05 : 0.82;
    },

    renderFrame(frame: OverlayFrame) {
      const c = canvasRef.current;
      if (!c) return;
      const ctx = c.getContext('2d');
      if (!ctx) return;

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const targetW = Math.max(1, Math.floor(frame.width * dpr));
      const targetH = Math.max(1, Math.floor(frame.height * dpr));
      if (c.width !== targetW || c.height !== targetH) {
        c.width = targetW;
        c.height = targetH;
      }

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, c.width, c.height);

      if (!frame.visible) {
        c.style.opacity = '0';
        return;
      }

      const pool = poolRef.current;
      let anyActive =
        frame.lockBrackets.length > 0 ||
        frame.enemyBars.length > 0 ||
        frame.threatIndicators.length > 0 ||
        frame.lootLabels.length > 0 ||
        frame.objectiveWaypoints.length > 0;
      if (!anyActive) {
        for (let i = 0; i < POOL_SIZE; i++) {
          if (pool[i].active) {
            anyActive = true;
            break;
          }
        }
      }

      if (!anyActive) {
        c.style.opacity = '0';
        return;
      }
      c.style.opacity = '1';

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      spinRef.current += frame.dt * 2.4;

      // 1. Render World-Projected Overhead Enemy Health / Shield / Status Bars
      for (let i = 0; i < frame.enemyBars.length; i++) {
        const bar = frame.enemyBars[i];
        const barW = bar.isBoss ? 68 : bar.isElite ? 52 : 38;
        const barH = bar.isBoss ? 5 : bar.isElite ? 4 : 3.5;
        const x = Math.round(bar.screenX - barW * 0.5);
        const y = Math.round(bar.screenY);

        // Background plate
        ctx.fillStyle = 'rgba(6, 9, 15, 0.85)';
        const totalH = bar.hasShield ? barH + 5 : barH + 2;
        ctx.fillRect(x - 1, y - 1, barW + 2, totalH);

        // Border accent for Elites / Bosses / Tethered
        if (bar.isBoss || bar.isElite || bar.isTethered) {
          ctx.strokeStyle = bar.isTethered
            ? '#00d4ff'
            : bar.isBoss
              ? '#ff2e4c'
              : '#ff8a24';
          ctx.lineWidth = 1;
          ctx.strokeRect(x - 1.5, y - 1.5, barW + 3, totalH + 1);
        }

        let hpY = y;
        if (bar.hasShield) {
          ctx.fillStyle = '#0f2536';
          ctx.fillRect(x, y, barW, 2.5);
          ctx.fillStyle = '#00d4ff';
          ctx.fillRect(x, y, Math.max(0, barW * bar.shieldFrac), 2.5);
          hpY = y + 3.5;
        }

        // HP bar
        ctx.fillStyle = '#240b11';
        ctx.fillRect(x, hpY, barW, barH);
        ctx.fillStyle = bar.isStunned ? '#fbbf24' : '#ff2e4c';
        ctx.fillRect(x, hpY, Math.max(0, barW * bar.hpFrac), barH);

        // Micro status pips right above the bar
        let statusOffsetX = x;
        const statusY = y - 6;
        if (bar.isStunned) {
          ctx.fillStyle = '#fbbf24';
          ctx.fillRect(statusOffsetX, statusY, 5, 3);
          statusOffsetX += 7;
        }
        if (bar.isBurning) {
          ctx.fillStyle = '#ff6a00';
          ctx.fillRect(statusOffsetX, statusY, 5, 3);
          statusOffsetX += 7;
        }
        if (bar.isCryo) {
          ctx.fillStyle = '#a5f3fc';
          ctx.fillRect(statusOffsetX, statusY, 5, 3);
          statusOffsetX += 7;
        }
        if (bar.isWet) {
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(statusOffsetX, statusY, 5, 3);
        }
      }

      // 2. Render Off-Screen Edge Threat Chevrons
      for (let i = 0; i < frame.threatIndicators.length; i++) {
        const ind = frame.threatIndicators[i];
        const px = ind.edgeX * frame.width;
        const py = ind.edgeY * frame.height;
        const size = ind.isBoss ? 11 : ind.isElite ? 9 : 7.5;
        const color = ind.isMortar
          ? '#a3e635'
          : ind.isBoss
            ? '#ff2e4c'
            : ind.isElite
              ? '#ff8a24'
              : '#ff3b5c';

        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(ind.angleRad);
        ctx.beginPath();
        ctx.moveTo(size, 0);
        ctx.lineTo(-size * 0.75, -size * 0.68);
        ctx.lineTo(-size * 0.35, 0);
        ctx.lineTo(-size * 0.75, size * 0.68);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = 'rgba(6, 9, 15, 0.92)';
        ctx.stroke();
        ctx.restore();
      }

      // 3. Render Oblivion Micro-Pod Red-Amber Diamond Lock-On Brackets (x1..x4)
      for (let i = 0; i < frame.lockBrackets.length; i++) {
        const lk = frame.lockBrackets[i];
        if (!lk.visible) continue;

        ctx.save();
        ctx.translate(lk.screenX, lk.screenY);

        ctx.save();
        ctx.rotate(Math.PI / 4 + Math.sin(spinRef.current + i) * 0.12);
        const sz = 18 + Math.sin(spinRef.current * 3 + i) * 2;
        ctx.strokeStyle = '#ff3b30';
        ctx.lineWidth = 2;
        ctx.strokeRect(-sz, -sz, sz * 2, sz * 2);

        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(-(sz - 5), -(sz - 5), (sz - 5) * 2, (sz - 5) * 2);
        ctx.restore();

        ctx.font = '700 11px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(6, 9, 15, 0.9)';
        const label = `LOCK x${lk.count}`;
        ctx.strokeText(label, 0, -26);
        ctx.fillStyle = '#fbbf24';
        ctx.fillText(label, 0, -26);
        ctx.restore();
      }

      // 3.5. Render Floating World-Projected Gear / Mod Loot Pickup Cards
      for (let i = 0; i < frame.lootLabels.length; i++) {
        const lbl = frame.lootLabels[i];
        const cardW = lbl.isNearest ? 204 : 168;
        const cardH = lbl.isNearest ? 52 : 34;
        const cx = Math.round(Math.max(cardW * 0.5 + 12, Math.min(frame.width - cardW * 0.5 - 12, lbl.x)));
        const cy = Math.round(Math.max(cardH + 12, Math.min(frame.height - 24, lbl.y)));
        const left = cx - Math.floor(cardW * 0.5);
        const top = cy - cardH;

        ctx.save();
        ctx.fillStyle = lbl.isNearest ? 'rgba(6, 10, 18, 0.94)' : 'rgba(6, 10, 18, 0.82)';
        ctx.fillRect(left, top, cardW, cardH);

        // Left rarity accent bar + outer border
        ctx.fillStyle = lbl.rarityHex;
        ctx.fillRect(left, top, 3, cardH);
        ctx.strokeStyle = lbl.isNearest ? lbl.rarityHex : `${lbl.rarityHex}99`;
        ctx.lineWidth = lbl.isNearest ? 1.5 : 1;
        ctx.strokeRect(left + 0.5, top + 0.5, cardW - 1, cardH - 1);

        // Item Name
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.font = '700 10.5px "JetBrains Mono", monospace';
        ctx.fillStyle = lbl.rarityHex;
        const nameText = lbl.name.length > 22 ? `${lbl.name.slice(0, 21)}…` : lbl.name;
        ctx.fillText(nameText, left + 9, top + 6);

        // Subtitle + Power Delta
        ctx.font = '600 9px "JetBrains Mono", monospace';
        ctx.fillStyle = '#94a3b8';
        ctx.fillText(lbl.subtitle, left + 9, top + 20);

        if (lbl.powerDelta !== null) {
          ctx.textAlign = 'right';
          ctx.font = '700 9.5px "JetBrains Mono", monospace';
          ctx.fillStyle =
            lbl.powerDelta > 0 ? '#10b981' : lbl.powerDelta < 0 ? '#ff526b' : '#94a3b8';
          const deltaStr =
            lbl.powerDelta > 0 ? `+${lbl.powerDelta} PR` : `${lbl.powerDelta} PR`;
          ctx.fillText(deltaStr, left + cardW - 8, top + 20);
        }

        // [E] PICKUP prompt bar when nearest
        if (lbl.isNearest) {
          ctx.fillStyle = 'rgba(255, 138, 36, 0.16)';
          ctx.fillRect(left + 3, top + cardH - 16, cardW - 4, 15);
          ctx.textAlign = 'center';
          ctx.font = '700 9.5px "JetBrains Mono", monospace';
          ctx.fillStyle = '#ff9d00';
          ctx.fillText('[E] COLLECT TO STASH', cx, top + cardH - 13);
        }
        ctx.restore();
      }

      // 3.75. Render 3D Campaign Objective Waypoints & Off-Screen Edge Chevrons
      for (let i = 0; i < frame.objectiveWaypoints.length; i++) {
        const wp = frame.objectiveWaypoints[i];
        ctx.save();
        if (wp.onScreen) {
          const px = Math.round(wp.screenX);
          const py = Math.round(Math.max(108, Math.min(frame.height - 96, wp.screenY)));

          // Diamond reticle
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(Math.PI / 4);
          ctx.fillStyle = 'rgba(6, 10, 18, 0.85)';
          ctx.fillRect(-7, -7, 14, 14);
          ctx.strokeStyle = wp.colorHex;
          ctx.lineWidth = 1.8;
          ctx.strokeRect(-7, -7, 14, 14);
          ctx.fillStyle = wp.colorHex;
          ctx.fillRect(-2.5, -2.5, 5, 5);
          ctx.restore();

          // Label + Distance
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.font = '700 10px "JetBrains Mono", monospace';
          ctx.lineWidth = 3;
          ctx.strokeStyle = 'rgba(6, 9, 15, 0.94)';
          const topTxt = `${wp.label} · ${wp.distanceMeters}m`;
          ctx.strokeText(topTxt, px, py - 13);
          ctx.fillStyle = wp.colorHex;
          ctx.fillText(topTxt, px, py - 13);

          if (wp.subLabel) {
            ctx.font = '600 9px "JetBrains Mono", monospace';
            ctx.strokeText(wp.subLabel, px, py - 24);
            ctx.fillStyle = '#e2e8f0';
            ctx.fillText(wp.subLabel, px, py - 24);
          }

          if (wp.interactPrompt) {
            const promptW = Math.max(138, wp.interactPrompt.length * 6.8 + 18);
            const rx = px - promptW * 0.5;
            const ry = py + 14;
            ctx.fillStyle = 'rgba(6, 10, 18, 0.94)';
            ctx.fillRect(rx, ry, promptW, 20);
            ctx.strokeStyle = wp.colorHex;
            ctx.lineWidth = 1.4;
            ctx.strokeRect(rx + 0.5, ry + 0.5, promptW - 1, 19);
            ctx.textBaseline = 'middle';
            ctx.font = '700 10px "JetBrains Mono", monospace';
            ctx.fillStyle = wp.colorHex;
            ctx.fillText(wp.interactPrompt, px, ry + 10);
          }
        } else {
          // Off-Screen Edge Chevron + Meter Distance
          const px = wp.edgeX * frame.width;
          const py = Math.max(108, Math.min(frame.height - 96, wp.edgeY * frame.height));
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(wp.angleRad);
          ctx.beginPath();
          ctx.moveTo(11, 0);
          ctx.lineTo(-8, -7.5);
          ctx.lineTo(-4, 0);
          ctx.lineTo(-8, 7.5);
          ctx.closePath();
          ctx.fillStyle = wp.colorHex;
          ctx.fill();
          ctx.lineWidth = 1.6;
          ctx.strokeStyle = 'rgba(6, 9, 15, 0.94)';
          ctx.stroke();
          ctx.restore();

          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.font = '700 9.5px "JetBrains Mono", monospace';
          ctx.lineWidth = 3;
          ctx.strokeStyle = 'rgba(6, 9, 15, 0.94)';
          const distStr = `${wp.distanceMeters}m`;
          ctx.strokeText(distStr, px, py + 11);
          ctx.fillStyle = wp.colorHex;
          ctx.fillText(distStr, px, py + 11);
        }
        ctx.restore();
      }

      // 4. Render Floating 3D-to-2D Damage Numbers & Callouts
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      for (let i = 0; i < POOL_SIZE; i++) {
        const item = pool[i];
        if (!item.active) continue;
        item.age += frame.dt;
        if (item.age >= item.lifetime) {
          item.active = false;
          continue;
        }

        const t = item.age / item.lifetime;
        _projVec.set(item.worldX, item.worldY + t * 0.9, item.worldZ).project(frame.camera);
        if (_projVec.z < -1 || _projVec.z > 1) continue;

        const sx = (_projVec.x * 0.5 + 0.5) * frame.width + item.driftX * t;
        const sy = (-_projVec.y * 0.5 + 0.5) * frame.height - t * 28;
        const alpha = t < 0.15 ? t / 0.15 : t > 0.72 ? (1 - t) / 0.28 : 1;
        const scale = t < 0.12 ? 1.22 - t * 1.5 : 1.0;

        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
        ctx.translate(sx, sy);
        ctx.scale(scale, scale);

        ctx.font = item.isBold
          ? '700 16px "JetBrains Mono", monospace'
          : '600 13px "JetBrains Mono", monospace';
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = 'rgba(6, 9, 15, 0.92)';
        ctx.strokeText(item.text, 0, 0);
        ctx.fillStyle = item.color;
        ctx.fillText(item.text, 0, 0);

        if (item.subText) {
          ctx.font = '700 10px "JetBrains Mono", monospace';
          ctx.lineWidth = 3;
          ctx.strokeText(item.subText, 0, -14);
          ctx.fillStyle = item.color;
          ctx.fillText(item.subText, 0, -14);
        }

        ctx.restore();
      }
    },
  }));

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 z-15 w-full h-full pointer-events-none"
      style={{ opacity: 0 }}
    />
  );
});

DamageNumbersOverlay.displayName = 'DamageNumbersOverlay';
