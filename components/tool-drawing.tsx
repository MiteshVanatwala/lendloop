import type { Category } from "@/convex/lib/constants";

/** Each drawing is a set of flat shapes, so one source gives the tool and its outline. */
const SHAPES: Record<Category, string[]> = {
  "power tools": [
    "M8 13h28a5 5 0 0 1 5 5v8a5 5 0 0 1-5 5h-6l3 15H20l-4-15H8a3 3 0 0 1-3-3V16a3 3 0 0 1 3-3z",
    "M43 18h6v8h-6z",
    "M51 20.500h9v3h-9z",
    "M17 48h20v9H17z",
  ],
  "hand tools": [
    "M12 9h23c10 0 16 4 18 12-6-3-11-3-15-3v6H12z",
    "M20 26h9v29a4.500 4.500 0 0 1-9 0z",
  ],
  garden: [
    "M22 5h20v6H22z",
    "M29.500 13h5v19h-5z",
    "M19 34h26v9c0 8-7 12-13 16-6-4-13-8-13-16z",
  ],
  kitchen: [
    "M28 11h8v6h-8z",
    "M13 19h38v6H13z",
    "M13 27h38v19a7 7 0 0 1-7 7H20a7 7 0 0 1-7-7z",
    "M4 30h7v7H4z",
    "M53 30h7v7h-7z",
  ],
  camping: ["M32 9 61 54H41L32 38l-9 16H3z"],
  cleaning: [
    "M14 7h26v8H14z",
    "M44 7h7v3h-7z",
    "M44 12h7v3h-7z",
    "M21 17h12v8H21z",
    "M20 27h14l8 9v17a4 4 0 0 1-4 4H16a4 4 0 0 1-4-4V36z",
  ],
  other: [
    "M24 11h16a5 5 0 0 1 5 5v6h-6v-5H25v5h-6v-6a5 5 0 0 1 5-5z",
    "M8 24h48a3 3 0 0 1 3 3v9H5v-9a3 3 0 0 1 3-3z",
    "M5 38h54v13a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3z",
  ],
};

/** Solid while the tool is on the wall, only its painted outline while it is away. */
export function ToolDrawing({
  category,
  away = false,
  className = "",
}: {
  category: Category;
  away?: boolean;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 64 64"
      aria-hidden="true"
      className={className}
      fill={away ? "none" : "currentColor"}
      stroke={away ? "currentColor" : "none"}
      strokeWidth="1.75"
      strokeDasharray="3 2.5"
      strokeLinejoin="round"
    >
      {SHAPES[category].map((d) => (
        <path key={d} d={d} vectorEffect="non-scaling-stroke" />
      ))}
    </svg>
  );
}

/** A small square of wall with one tool on it. */
export function ToolTile({ category, away }: { category: Category; away?: boolean }) {
  return (
    <div className="wall flex size-16 shrink-0 items-center justify-center rounded-lg">
      <ToolDrawing
        category={category}
        away={away}
        className={`size-10 ${away ? "text-wall-muted" : "text-tool"}`}
      />
    </div>
  );
}
