"use client";

import { useState } from "react";

const avatarColors = [
  { background: "#FCE7D8", foreground: "#9A3412" },
  { background: "#DCEBFF", foreground: "#1D4ED8" },
  { background: "#E7DDFC", foreground: "#6B21A8" },
  { background: "#D9F3E5", foreground: "#166534" },
  { background: "#FCE7F3", foreground: "#9D174D" },
  { background: "#FEF3C7", foreground: "#92400E" },
  { background: "#DDF4F7", foreground: "#155E75" },
  { background: "#E5E7EB", foreground: "#374151" },
];

function getInitials(name?: string | null) {
  const words = name?.trim().split(/\s+/).filter(Boolean) ?? [];
  return words.slice(0, 2).map((word) => word[0]).join("").toUpperCase() || "?";
}

function getAvatarColors(name?: string | null) {
  const normalizedName = name?.trim().toLowerCase() || "user";
  let hash = 0;

  for (let index = 0; index < normalizedName.length; index += 1) {
    hash = (hash * 31 + normalizedName.charCodeAt(index)) >>> 0;
  }

  return avatarColors[hash % avatarColors.length];
}

interface UserAvatarProps {
  name?: string | null;
  imageUrl?: string | null;
  alt?: string;
  className?: string;
  textClassName?: string;
  roundedClassName?: string;
}

export default function UserAvatar({
  name,
  imageUrl,
  alt,
  className = "",
  textClassName = "",
  roundedClassName = "rounded-full",
}: UserAvatarProps) {
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null);
  const url = imageUrl?.trim();
  const colors = getAvatarColors(name);
  const label = alt || (name ? `${name} avatar` : "User avatar");

  return (
    <span
      role="img"
      aria-label={label}
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden font-semibold ${roundedClassName} ${className}`}
      style={{ backgroundColor: colors.background, color: colors.foreground }}
    >
      {url && failedImageUrl !== url ? (
        <img
          src={url}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 h-full w-full object-cover"
          onError={() => setFailedImageUrl(url)}
        />
      ) : (
        <span aria-hidden="true" className={textClassName} style={{ color: colors.foreground }}>
          {getInitials(name)}
        </span>
      )}
    </span>
  );
}
