"use client";

import { useState } from "react";
import type { ZoneKey } from "@/lib/types";

const gradients = [
  "from-orange-400 via-rose-400 to-fuchsia-500",
  "from-sky-400 via-indigo-400 to-violet-500",
  "from-emerald-400 via-teal-400 to-cyan-500",
  "from-amber-300 via-orange-400 to-red-500",
  "from-fuchsia-400 via-purple-400 to-indigo-500",
  "from-lime-300 via-emerald-400 to-teal-500",
  "from-rose-300 via-pink-400 to-purple-500",
  "from-cyan-300 via-sky-400 to-blue-500",
];

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** Exhibitor image with a generated gradient placeholder when no image is available (or it fails to load). */
export function Cover({
  id,
  name,
  src,
  zone,
  className = "",
  imgClassName = "",
  fit = "cover",
  priority = false,
}: {
  id: string;
  name: string;
  src?: string;
  zone?: ZoneKey;
  className?: string;
  imgClassName?: string;
  fit?: "cover" | "contain";
  priority?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const initial = [...name.normalize("NFKC").replace(/^(株式会社|有限会社|合同会社|\(株\)|（株）)\s*/, "").trim()][0] ?? "?";
  const g = gradients[hash(id) % gradients.length];
  return (
    <div className={`relative overflow-hidden ${className}`}>
      {src && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={name}
          loading={priority ? "eager" : "lazy"}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className={`size-full ${fit === "cover" ? "object-cover" : "object-contain"} ${imgClassName}`}
        />
      ) : (
        <div className={`grid size-full place-items-center bg-gradient-to-br ${g} ${zone === "adult" ? "saturate-50" : ""}`}>
          <span className="text-5xl font-black text-white/90 drop-shadow-sm select-none">{initial}</span>
          <svg className="absolute inset-0 size-full opacity-20 mix-blend-overlay" aria-hidden>
            <defs>
              <pattern id={`p-${id}`} width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(30)">
                <rect width="8" height="16" fill="white" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill={`url(#p-${id})`} />
          </svg>
        </div>
      )}
    </div>
  );
}
