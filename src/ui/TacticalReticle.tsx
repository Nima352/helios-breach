import { useImperativeHandle, useRef, forwardRef } from 'react';
import type { ReticleUpdate } from '../engine/GameEngine';

export interface TacticalReticleHandle {
  update: (data: ReticleUpdate) => void;
}

const ARC_RADIUS = 19;
const ARC_CIRCUMFERENCE = 2 * Math.PI * ARC_RADIUS;

export const TacticalReticle = forwardRef<TacticalReticleHandle>((_, ref) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const crossGroupRef = useRef<SVGGElement>(null);
  const topTickRef = useRef<SVGLineElement>(null);
  const botTickRef = useRef<SVGLineElement>(null);
  const leftTickRef = useRef<SVGLineElement>(null);
  const rightTickRef = useRef<SVGLineElement>(null);
  const shotgunRingRef = useRef<SVGCircleElement>(null);
  const railLeftBracketRef = useRef<SVGPathElement>(null);
  const railRightBracketRef = useRef<SVGPathElement>(null);
  const arcProngsRef = useRef<SVGGElement>(null);
  const bladeArcRef = useRef<SVGPathElement>(null);
  const podApertureRef = useRef<SVGGElement>(null);
  const centerDotRef = useRef<SVGCircleElement>(null);

  const reloadBgRef = useRef<SVGCircleElement>(null);
  const sweetSpotRef = useRef<SVGCircleElement>(null);
  const reloadArcRef = useRef<SVGCircleElement>(null);
  const chargeGroupRef = useRef<SVGGElement>(null);
  const chargeFillRef = useRef<SVGRectElement>(null);
  const lockGroupRef = useRef<SVGGElement>(null);
  const lockPipRefs = useRef<Array<SVGRectElement | null>>([null, null, null, null, null, null]);

  useImperativeHandle(ref, () => ({
    update(data: ReticleUpdate) {
      const el = rootRef.current;
      if (!el) return;

      if (!data.visible) {
        el.style.opacity = '0';
        return;
      }

      el.style.opacity = '1';
      el.style.transform = `translate3d(${data.x}px, ${data.y}px, 0)`;

      const wid = data.weaponId;
      const gap = 6 + data.spread * 11;
      const len = 7;
      const stroke = data.hitFlash
        ? '#00e5ff'
        : data.overcharged
          ? '#38f2ff'
          : data.isReloading
            ? '#38bdf8'
            : '#f1f5f9';

      // Per-weapon adaptive reticle geometry
      if (crossGroupRef.current) {
        crossGroupRef.current.style.opacity = wid === 'carbine' || wid === 'railgun' ? '1' : '0';
      }
      if (shotgunRingRef.current) {
        shotgunRingRef.current.style.opacity = wid === 'shotgun' ? '1' : '0';
        if (wid === 'shotgun') {
          shotgunRingRef.current.setAttribute('r', String(14 + data.spread * 7));
          shotgunRingRef.current.setAttribute('stroke', data.hitFlash ? '#00e5ff' : '#ff8a24');
        }
      }
      if (railLeftBracketRef.current && railRightBracketRef.current) {
        const showRail = wid === 'railgun';
        railLeftBracketRef.current.style.opacity = showRail ? '1' : '0';
        railRightBracketRef.current.style.opacity = showRail ? '1' : '0';
        if (showRail) {
          const offset = 15 - data.chargeProgress * 9;
          railLeftBracketRef.current.setAttribute('transform', `translate(${-offset}, 0)`);
          railRightBracketRef.current.setAttribute('transform', `translate(${offset}, 0)`);
          const col = data.chargeProgress >= 0.9 ? '#00e5ff' : '#ff3b30';
          railLeftBracketRef.current.setAttribute('stroke', col);
          railRightBracketRef.current.setAttribute('stroke', col);
        }
      }
      if (arcProngsRef.current) {
        arcProngsRef.current.style.opacity = wid === 'arc_smg' ? '1' : '0';
      }
      if (bladeArcRef.current) {
        bladeArcRef.current.style.opacity = wid === 'plasma_blade' ? '1' : '0';
      }
      if (podApertureRef.current) {
        podApertureRef.current.style.opacity = wid === 'micro_pod' ? '1' : '0';
      }

      if (topTickRef.current) {
        topTickRef.current.setAttribute('y1', String(-gap));
        topTickRef.current.setAttribute('y2', String(-(gap + len)));
        topTickRef.current.setAttribute('stroke', stroke);
      }
      if (botTickRef.current) {
        botTickRef.current.setAttribute('y1', String(gap));
        botTickRef.current.setAttribute('y2', String(gap + len));
        botTickRef.current.setAttribute('stroke', stroke);
      }
      if (leftTickRef.current) {
        leftTickRef.current.setAttribute('x1', String(-gap));
        leftTickRef.current.setAttribute('x2', String(-(gap + len)));
        leftTickRef.current.setAttribute('stroke', stroke);
      }
      if (rightTickRef.current) {
        rightTickRef.current.setAttribute('x1', String(gap));
        rightTickRef.current.setAttribute('x2', String(gap + len));
        rightTickRef.current.setAttribute('stroke', stroke);
      }
      if (centerDotRef.current) {
        centerDotRef.current.setAttribute(
          'fill',
          data.hitFlash || data.overcharged
            ? '#00e5ff'
            : wid === 'railgun'
              ? '#ff3b30'
              : wid === 'arc_smg' || wid === 'plasma_blade'
                ? '#00e5ff'
                : wid === 'micro_pod'
                  ? '#fbbf24'
                  : '#ff7a18',
        );
        centerDotRef.current.setAttribute('r', data.hitFlash ? '2.8' : '1.9');
      }

      // Active Reload Circular Ring + Cyan Sweet-Spot Segment (55% - 72%)
      if (reloadArcRef.current && reloadBgRef.current && sweetSpotRef.current) {
        if (data.isReloading) {
          reloadBgRef.current.style.opacity = '1';
          reloadArcRef.current.style.opacity = '1';
          const offset = ARC_CIRCUMFERENCE * (1 - data.reloadProgress);
          reloadArcRef.current.style.strokeDashoffset = String(offset);

          const inSweet =
            !data.activeReloadFailed &&
            data.reloadProgress >= data.activeReloadStart &&
            data.reloadProgress <= data.activeReloadEnd;
          reloadArcRef.current.setAttribute(
            'stroke',
            inSweet ? '#38f2ff' : data.activeReloadFailed ? '#f97316' : '#ff8a24',
          );

          if (!data.activeReloadFailed) {
            sweetSpotRef.current.style.opacity = '1';
            const segLen = (data.activeReloadEnd - data.activeReloadStart) * ARC_CIRCUMFERENCE;
            sweetSpotRef.current.style.strokeDasharray = `${segLen} ${ARC_CIRCUMFERENCE}`;
            sweetSpotRef.current.style.strokeDashoffset = String(
              -data.activeReloadStart * ARC_CIRCUMFERENCE,
            );
          } else {
            sweetSpotRef.current.style.opacity = '0';
          }
        } else {
          reloadBgRef.current.style.opacity = '0';
          sweetSpotRef.current.style.opacity = '0';
          reloadArcRef.current.style.opacity = '0';
        }
      }

      // Railgun Diegetic Vertical Charge Gauge beside reticle
      if (chargeGroupRef.current && chargeFillRef.current) {
        const showCharge = wid === 'railgun' && data.chargeProgress > 0.01;
        chargeGroupRef.current.style.opacity = showCharge ? '1' : '0';
        if (showCharge) {
          const h = Math.max(1, data.chargeProgress * 26);
          chargeFillRef.current.setAttribute('y', String(13 - h));
          chargeFillRef.current.setAttribute('height', String(h));
          chargeFillRef.current.setAttribute(
            'fill',
            data.chargeProgress >= 0.95 ? '#00e5ff' : '#ff3b30',
          );
        }
      }

      // Micro-Pod 6-Lock Pip Column beside reticle
      if (lockGroupRef.current) {
        const showLocks = wid === 'micro_pod' && data.lockCount > 0;
        lockGroupRef.current.style.opacity = showLocks ? '1' : '0';
        if (showLocks) {
          for (let i = 0; i < 6; i++) {
            const pip = lockPipRefs.current[i];
            if (!pip) continue;
            pip.setAttribute('fill', i < data.lockCount ? '#fbbf24' : 'rgba(148,163,184,0.22)');
          }
        }
      }
    },
  }));

  return (
    <div
      ref={rootRef}
      aria-hidden="true"
      className="fixed top-0 left-0 z-50 pointer-events-none will-change-transform"
      style={{ opacity: 0, marginLeft: '-40px', marginTop: '-32px' }}
    >
      <svg width="80" height="64" viewBox="-40 -32 80 64" fill="none">
        {/* Reload circular background track */}
        <circle
          ref={reloadBgRef}
          cx="0"
          cy="0"
          r={ARC_RADIUS}
          stroke="rgba(148, 163, 184, 0.25)"
          strokeWidth="2.5"
          style={{ opacity: 0 }}
        />
        {/* Active Reload Cyan Sweet-Spot Arc (55% - 72%) */}
        <circle
          ref={sweetSpotRef}
          cx="0"
          cy="0"
          r={ARC_RADIUS}
          stroke="#00e5ff"
          strokeWidth="4"
          transform="rotate(-90)"
          style={{ opacity: 0 }}
        />
        {/* Live Reload Progress Sweep */}
        <circle
          ref={reloadArcRef}
          cx="0"
          cy="0"
          r={ARC_RADIUS}
          stroke="#ff8a24"
          strokeWidth="2"
          strokeDasharray={ARC_CIRCUMFERENCE}
          strokeDashoffset={ARC_CIRCUMFERENCE}
          transform="rotate(-90)"
          style={{ opacity: 0 }}
        />

        {/* 1. Carbine / Railgun precision 4-tick crosshair */}
        <g ref={crossGroupRef}>
          <line ref={topTickRef} x1="0" y1="-6" x2="0" y2="-13" stroke="#f1f5f9" strokeWidth="1.6" />
          <line ref={botTickRef} x1="0" y1="6" x2="0" y2="13" stroke="#f1f5f9" strokeWidth="1.6" />
          <line ref={leftTickRef} x1="-6" y1="0" x2="-13" y2="0" stroke="#f1f5f9" strokeWidth="1.6" />
          <line ref={rightTickRef} x1="6" y1="0" x2="13" y2="0" stroke="#f1f5f9" strokeWidth="1.6" />
        </g>

        {/* 2. Pyre-12 Shotgun wide circular spread ring */}
        <circle
          ref={shotgunRingRef}
          cx="0"
          cy="0"
          r="15"
          stroke="#ff8a24"
          strokeWidth="1.6"
          strokeDasharray="6 4"
          style={{ opacity: 0 }}
        />

        {/* 3. Valkyrie Railgun twin converging charge brackets */}
        <path
          ref={railLeftBracketRef}
          d="M 4 -10 L 0 -10 L 0 10 L 4 10"
          stroke="#ff3b30"
          strokeWidth="1.7"
          style={{ opacity: 0 }}
        />
        <path
          ref={railRightBracketRef}
          d="M -4 -10 L 0 -10 L 0 10 L -4 10"
          stroke="#ff3b30"
          strokeWidth="1.7"
          style={{ opacity: 0 }}
        />

        {/* 4. Tempest Arc-SMG angular forked emitter prongs */}
        <g ref={arcProngsRef} style={{ opacity: 0 }}>
          <path d="M -13 -5 L -8 0 L -13 5" stroke="#4da6ff" strokeWidth="1.7" />
          <path d="M 13 -5 L 8 0 L 13 5" stroke="#4da6ff" strokeWidth="1.7" />
          <line x1="0" y1="-11" x2="0" y2="-6" stroke="#00e5ff" strokeWidth="1.4" />
          <line x1="0" y1="6" x2="0" y2="11" stroke="#00e5ff" strokeWidth="1.4" />
        </g>

        {/* 5. Helios Plasma Blade minimal crescent slash arc */}
        <path
          ref={bladeArcRef}
          d="M -11 -7 A 13 13 0 0 1 11 -7"
          stroke="#00e5ff"
          strokeWidth="2"
          style={{ opacity: 0 }}
        />

        {/* 6. Oblivion Micro-Pod wide square targeting aperture */}
        <g ref={podApertureRef} style={{ opacity: 0 }}>
          <path d="M -15 -9 V -15 H -9" stroke="#fbbf24" strokeWidth="1.7" />
          <path d="M 9 -15 H 15 V -9" stroke="#fbbf24" strokeWidth="1.7" />
          <path d="M -15 9 V 15 H -9" stroke="#fbbf24" strokeWidth="1.7" />
          <path d="M 9 15 H 15 V 9" stroke="#fbbf24" strokeWidth="1.7" />
        </g>

        {/* Center laser dot */}
        <circle ref={centerDotRef} cx="0" cy="0" r="1.9" fill="#ff7a18" />

        {/* Diegetic Railgun Charge Gauge */}
        <g ref={chargeGroupRef} style={{ opacity: 0 }}>
          <rect x="26" y="-13" width="4" height="26" fill="rgba(8, 12, 20, 0.85)" stroke="#475569" strokeWidth="0.8" />
          <rect ref={chargeFillRef} x="26.5" y="13" width="3" height="0" fill="#ff3b30" />
        </g>

        {/* Diegetic Micro-Pod 6-Lock Pip Column */}
        <g ref={lockGroupRef} style={{ opacity: 0 }}>
          {[0, 1, 2, 3, 4, 5].map((idx) => (
            <rect
              key={idx}
              ref={(el) => {
                lockPipRefs.current[idx] = el;
              }}
              x="25"
              y={11 - idx * 5}
              width="5"
              height="3.4"
              fill="rgba(148,163,184,0.22)"
            />
          ))}
        </g>
      </svg>
    </div>
  );
});

TacticalReticle.displayName = 'TacticalReticle';
