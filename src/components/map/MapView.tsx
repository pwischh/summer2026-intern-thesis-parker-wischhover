"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import * as d3 from "d3";
import * as topojson from "topojson-client";
import type { Asset } from "@/lib/types/Asset";
import FacilityTooltip from "./FacilityTooltip";
import AssetCard from "./AssetCard";

const TYPE_COLORS: Record<string, string> = {
  oil:         "oklch(58% 0.16 45)",
  gas:         "oklch(56% 0.11 250)",
  solar:       "oklch(58% 0.13 150)",
  wind:        "oklch(58% 0.13 150)",
  other_clean: "oklch(58% 0.13 150)",
  coal:        "oklch(38% 0.02 60)",
};

const OECD_COLOR     = "oklch(55% 0.14 250)";
const NON_OECD_COLOR = "oklch(60% 0.16 45)";
const NULL_COLOR     = "oklch(75% 0.01 250)";

function pointColor(asset: Asset, colorMode: "type" | "oecd"): string {
  if (colorMode === "oecd") {
    return asset.is_oecd == null ? NULL_COLOR : asset.is_oecd ? OECD_COLOR : NON_OECD_COLOR;
  }
  return TYPE_COLORS[asset.energy_type] ?? NULL_COLOR;
}

function statusBucket(status: string): "operating" | "development" | "retired" {
  if (status === "operating") return "operating";
  if (["construction", "pre-construction", "announced", "discovered", "in-development", "exploration"].includes(status))
    return "development";
  return "retired";
}

const BASE_R_CIRCLE  = 3.6;
const BASE_R_DIAMOND = 3.1;
const BASE_R_RING    = 3.1;
const SELECTED_SCALE = 1.2;
const HIT_RADIUS_PX  = 10; // hover/click tolerance in CSS pixels

// Pulse-ring animation around the selected point (mirrors the old CSS
// `map-ping` keyframes: scale 1x -> 3.2x, opacity 0.65 -> 0, ease-out, looping).
const PULSE_DURATION_MS = 1600;
const PULSE_MAX_SCALE   = 3.2;
const PULSE_START_OPACITY = 0.65;
const easeOutQuad = (t: number) => 1 - (1 - t) * (1 - t);

const VIEW_W = 960;
const VIEW_H = 520;

// The SVG letterboxes its 960x520 viewBox inside the container
// (preserveAspectRatio "meet"). The canvas covers the whole container, so
// drawing and hit-testing must apply the same uniform scale + centering offset.
function viewBoxMetrics(rect: { width: number; height: number }) {
  const scale = Math.min(rect.width / VIEW_W, rect.height / VIEW_H);
  return {
    scale,
    ox: (rect.width - VIEW_W * scale) / 2,
    oy: (rect.height - VIEW_H * scale) / 2,
  };
}

interface Props {
  assets: Asset[];
  colorMode: "type" | "oecd";
}

export default function MapView({ assets, colorMode }: Props) {
  const svgRef       = useRef<SVGSVGElement>(null);
  const gRef         = useRef<SVGGElement>(null);
  const canvasRef    = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const zoomRef      = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const projRef      = useRef<d3.GeoProjection | null>(null);
  const qtreeRef     = useRef<d3.Quadtree<Asset> | null>(null);
  const transformRef = useRef<d3.ZoomTransform>(d3.zoomIdentity);

  // Keep mutable refs current so the stable draw/hit handlers see latest values
  const assetsRef    = useRef<Asset[]>(assets);
  const colorModeRef = useRef<"type" | "oecd">(colorMode);
  assetsRef.current    = assets;
  colorModeRef.current = colorMode;

  const [projReady, setProjReady] = useState(false);
  const [hovered, setHovered] = useState<{ asset: Asset; x: number; y: number } | null>(null);
  const [clicked, setClicked] = useState<Asset | null>(null);
  const clickedRef = useRef<Asset | null>(null);
  clickedRef.current = clicked;

  // Pulse-ring animation state — accumulated ms, paused while zooming/panning
  const pulseElapsedRef = useRef(0);
  const pulseLastFrameRef = useRef<number | null>(null);
  const isZoomingRef = useRef(false);
  const pulseRafRef = useRef<number | null>(null);

  // Single-pass canvas render of all points. Called on every zoom tick and
  // whenever assets/colorMode/selection change — no per-point DOM elements.
  const drawPoints = useCallback(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    const proj = projRef.current;
    if (!canvas || !container || !proj) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = container.getBoundingClientRect();
    const { scale, ox, oy } = viewBoxMetrics(rect);
    const t = transformRef.current;
    const mode = colorModeRef.current;
    const selected = clickedRef.current;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // viewBox point v → device px: (t.apply(v) * scale + offset) * dpr
    const sk = scale * dpr;
    const tx = (t.x * scale + ox) * dpr;
    const ty = (t.y * scale + oy) * dpr;
    const margin = 12 * sk;

    // Marker radii are constant in screen px (SVG version divided by zoom k)
    const rCircle  = BASE_R_CIRCLE  * sk;
    const rDiamond = BASE_R_DIAMOND * sk;
    const rRing    = BASE_R_RING    * sk;

    for (const asset of assetsRef.current) {
      const p = proj([asset.lon, asset.lat]);
      if (!p) continue;
      const sx = p[0] * t.k * sk + tx;
      const sy = p[1] * t.k * sk + ty;
      if (sx < -margin || sx > canvas.width + margin || sy < -margin || sy > canvas.height + margin) continue;

      const bucket = statusBucket(asset.status);
      const color  = pointColor(asset, mode);
      const isSelected = asset.id === selected?.id;

      if (bucket === "operating") {
        ctx.beginPath();
        ctx.arc(sx, sy, rCircle * (isSelected ? SELECTED_SCALE : 1), 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.globalAlpha = isSelected ? 1 : 0.85;
        ctx.fill();
      } else if (bucket === "development") {
        const s = rDiamond * (isSelected ? SELECTED_SCALE : 1);
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = color;
        ctx.globalAlpha = isSelected ? 1 : 0.75;
        ctx.fillRect(-s, -s, s * 2, s * 2);
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(sx, sy, rRing * (isSelected ? SELECTED_SCALE : 1), 0, Math.PI * 2);
        ctx.strokeStyle = color;
        ctx.lineWidth = (isSelected ? 2 : 1.2) * sk;
        ctx.globalAlpha = isSelected ? 1 : 0.8;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // Pulse-ring animation around the selected point — scales out and fades,
    // looping, paused while zooming/panning (mirrors the old CSS map-ping keyframes).
    if (selected) {
      const p = proj([selected.lon, selected.lat]);
      if (p) {
        const sx = p[0] * t.k * sk + tx;
        const sy = p[1] * t.k * sk + ty;
        const bucket = statusBucket(selected.status);
        const baseR = (bucket === "development" ? rDiamond : rCircle) * 1.4;

        const phase = (pulseElapsedRef.current % PULSE_DURATION_MS) / PULSE_DURATION_MS;
        const eased = easeOutQuad(phase);
        const pulseR = baseR * (1 + eased * (PULSE_MAX_SCALE - 1));
        const pulseOpacity = PULSE_START_OPACITY * (1 - eased);

        ctx.beginPath();
        ctx.arc(sx, sy, pulseR, 0, Math.PI * 2);
        ctx.strokeStyle = pointColor(selected, mode);
        ctx.lineWidth = 1.5 * sk;
        ctx.globalAlpha = pulseOpacity;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
  }, []);

  const resizeCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const dpr = window.devicePixelRatio || 1;
    const { width, height } = container.getBoundingClientRect();
    canvas.width  = Math.round(width  * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width  = `${width}px`;
    canvas.style.height = `${height}px`;
    drawPoints();
  }, [drawPoints]);

  // Mouse position (CSS px, relative to container) → nearest asset via quadtree
  const hitTest = useCallback((clientX: number, clientY: number): Asset | null => {
    const container = containerRef.current;
    const qtree = qtreeRef.current;
    if (!container || !qtree) return null;
    const rect = container.getBoundingClientRect();
    const { scale, ox, oy } = viewBoxMetrics(rect);
    const t = transformRef.current;
    // screen → viewBox coords → un-zoomed projection coords
    const vx = (clientX - rect.left - ox) / scale;
    const vy = (clientY - rect.top  - oy) / scale;
    const [gx, gy] = t.invert([vx, vy]);
    const radius = HIT_RADIUS_PX / (scale * t.k);
    return qtree.find(gx, gy, radius) ?? null;
  }, []);

  // Mount once: load world atlas, build projection, wire up zoom
  useEffect(() => {
    const svg = d3.select(svgRef.current!);
    const g   = d3.select(gRef.current!);

    fetch("/world-110m.json")
      .then((r) => r.json())
      .then((world) => {
        const geo = topojson.feature(world, world.objects.countries) as unknown as GeoJSON.FeatureCollection;
        const proj = d3.geoNaturalEarth1().fitSize([VIEW_W, VIEW_H], geo);
        projRef.current = proj;

        const path = d3.geoPath().projection(proj);
        g.select(".countries")
          .selectAll("path")
          .data(geo.features)
          .join("path")
          .attr("d", path as never)
          .attr("fill", "oklch(93% 0.006 250)")
          .attr("stroke", "oklch(87% 0.006 250)")
          .attr("stroke-width", 0.6);

        let zoomEndTimer: ReturnType<typeof setTimeout> | null = null;

        const zoom = d3.zoom<SVGSVGElement, unknown>()
          .scaleExtent([1, 16])
          .on("start", () => {
            svgRef.current?.classList.add("is-grabbing");
          })
          .on("end", () => {
            svgRef.current?.classList.remove("is-grabbing");
          })
          .on("zoom", (event) => {
            const { x, y, k } = event.transform;
            transformRef.current = event.transform;
            g.attr("transform", `translate(${x},${y}) scale(${k})`);
            g.select(".countries").selectAll("path").attr("stroke-width", 0.6 / k);
            drawPoints();

            // Pause the pulse animation while panning/zooming, resume 200ms after stopping
            isZoomingRef.current = true;
            if (zoomEndTimer) clearTimeout(zoomEndTimer);
            zoomEndTimer = setTimeout(() => {
              isZoomingRef.current = false;
            }, 200);
          });

        zoomRef.current = zoom;
        svg.call(zoom);
        setProjReady(true);
      });
  }, [drawPoints]);

  // Size the canvas on mount + window resize
  useEffect(() => {
    resizeCanvas();
    window.addEventListener("resize", resizeCanvas);
    return () => window.removeEventListener("resize", resizeCanvas);
  }, [resizeCanvas]);

  // Rebuild the hit-test quadtree when assets change (projection coords)
  useEffect(() => {
    const proj = projRef.current;
    if (!proj) return;
    qtreeRef.current = d3.quadtree<Asset>()
      .x((d) => proj([d.lon, d.lat])?.[0] ?? Number.NaN)
      .y((d) => proj([d.lon, d.lat])?.[1] ?? Number.NaN)
      .addAll(assets);
  }, [assets, projReady]);

  // Dismiss the asset card if the selected asset is no longer in the visible set
  useEffect(() => {
    if (clicked && !assets.some((a) => a.id === clicked.id)) {
      setClicked(null);
    }
  }, [assets, clicked]);

  // Redraw when assets, colorMode, or selection changes
  useEffect(() => {
    if (!projReady) return;
    drawPoints();
  }, [assets, colorMode, clicked, projReady, drawPoints]);

  // Drive the pulse-ring animation with rAF only while something is selected
  useEffect(() => {
    if (!clicked || !projReady) return;

    pulseElapsedRef.current = 0;
    pulseLastFrameRef.current = null;

    const tick = (now: number) => {
      if (pulseLastFrameRef.current !== null && !isZoomingRef.current) {
        pulseElapsedRef.current += now - pulseLastFrameRef.current;
      }
      pulseLastFrameRef.current = now;
      drawPoints();
      pulseRafRef.current = requestAnimationFrame(tick);
    };
    pulseRafRef.current = requestAnimationFrame(tick);

    return () => {
      if (pulseRafRef.current != null) cancelAnimationFrame(pulseRafRef.current);
      pulseRafRef.current = null;
    };
  }, [clicked, projReady, drawPoints]);

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    const asset = hitTest(e.clientX, e.clientY);
    setHovered(asset ? { asset, x: e.clientX, y: e.clientY } : null);
  }, [hitTest]);

  const handleClick = useCallback((e: React.MouseEvent) => {
    const asset = hitTest(e.clientX, e.clientY);
    setClicked((prev) => (asset && prev?.id === asset.id) ? null : asset);
  }, [hitTest]);

  const zoomBy = useCallback((factor: number) => {
    if (!svgRef.current || !zoomRef.current) return;
    d3.select(svgRef.current).transition().duration(180).call(zoomRef.current.scaleBy, factor);
  }, []);

  const zoomReset = useCallback(() => {
    if (!svgRef.current || !zoomRef.current) return;
    d3.select(svgRef.current).transition().duration(200).call(zoomRef.current.transform, d3.zoomIdentity);
  }, []);

  return (
    <div ref={containerRef} className="relative w-full h-full bg-surface overflow-hidden">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        className="absolute inset-0 w-full h-full cursor-grab [&.is-grabbing]:cursor-grabbing"
        style={{ background: "oklch(98% 0.004 250)", cursor: hovered ? "pointer" : undefined }}
        onClick={handleClick}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHovered(null)}
      >
        <rect width={VIEW_W} height={VIEW_H} fill="oklch(98% 0.004 250)" />
        <g ref={gRef}>
          <g className="countries" />
        </g>
      </svg>

      {/* Facility points — pure display layer; events fall through to the SVG */}
      <canvas
        ref={canvasRef}
        className="absolute inset-0 pointer-events-none"
      />

      {clicked && (
        <AssetCard asset={clicked} onClose={() => setClicked(null)} />
      )}

      {hovered && (
        <FacilityTooltip
          asset={hovered.asset}
          x={hovered.x}
          y={hovered.y}
        />
      )}

      <div className="absolute bottom-4 right-4 flex flex-col gap-1.5 z-20">
        {[
          { label: "+",   onClick: () => zoomBy(1.6) },
          { label: "−",   onClick: () => zoomBy(1 / 1.6) },
          { label: "RST", onClick: zoomReset },
        ].map(({ label, onClick }) => (
          <button
            key={label}
            onClick={onClick}
            className="w-8 h-8 rounded bg-white border border-rim text-md text-ink font-medium cursor-pointer flex items-center justify-center shadow-sm hover:bg-card transition-colors"
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
