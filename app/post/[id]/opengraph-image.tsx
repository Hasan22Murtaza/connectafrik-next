import { ImageResponse } from "next/og";
import { getPostSeoData } from "@/lib/seo";
import { getSeoSiteUrl } from "@/lib/seo/config";
import { isPublicPostVisibility } from "@/lib/seo/robots-policy";

export const alt = "CribsTalk shared post preview";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";
export const revalidate = 300;

type ImageProps = {
  params: Promise<{ id: string }>;
};

function getImageUrl(urls: string[] | null): string | null {
  if (!urls?.length) return null;
  const image = urls.find((url) => /\.(avif|gif|jpe?g|png|webp)(\?|$)/i.test(url));
  if (!image) return null;

  const storageUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!storageUrl) return null;

  try {
    if (new URL(image).origin === new URL(storageUrl).origin) return image;
  } catch {
    return null;
  }

  return null;
}

export default async function OpenGraphImage({ params }: ImageProps) {
  const { id } = await params;
  const post = await getPostSeoData(id);
  const publicPost =
    post && isPublicPostVisibility(post.visibility ?? post.author?.post_visibility)
      ? post
      : null;
  const content = (publicPost?.content || "").replace(/[*_~`#]/g, "").trim();
  const lines = content.split(/\n+/).filter(Boolean);
  const title = lines[0]?.slice(0, 80) || "A post on CribsTalk";
  const preview =
    lines.length > 1
      ? lines.slice(1).join(" ").replace(/\s+/g, " ").trim()
      : content.slice(title.length).trim();
  const description =
    preview.length > 170 ? `${preview.slice(0, 167).trimEnd()}…` : preview;
  const author =
    publicPost?.author?.full_name?.trim() ||
    publicPost?.author?.username?.trim() ||
    "CribsTalk member";
  const logoUrl = new URL("/assets/logo.png", getSeoSiteUrl()).toString();
  const imageUrl = publicPost ? getImageUrl(publicPost.media_urls) : null;
  const isVideo = publicPost?.media_type === "video";

  return new ImageResponse(
    (
      <div
        style={{
          display: "flex",
          width: "100%",
          height: "100%",
          padding: 38,
          background: "#fff5ef",
          fontFamily: "Arial, sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            flex: 1,
            overflow: "hidden",
            border: "2px solid #f1d4c6",
            borderRadius: 28,
            background: "#ffffff",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "20px 30px",
              borderBottom: "1px solid #f3e5de",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <img src={logoUrl} width="48" height="48" alt="" />
              <span style={{ fontSize: 28, fontWeight: 700, color: "#222222" }}>
                Cribs<span style={{ color: "#f97316" }}>Talk</span>
              </span>
            </div>
            <span
              style={{
                border: "1px solid #f4d0bd",
                borderRadius: 999,
                padding: "8px 18px",
                color: "#c2410c",
                background: "#fff7f2",
                fontSize: 18,
              }}
            >
              Shared Post
            </span>
          </div>

          <div
            style={{
              display: "flex",
              flex: 1,
              alignItems: "center",
              gap: 28,
              padding: "28px 30px",
            }}
          >
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                justifyContent: "center",
                flex: 1,
                minWidth: 0,
              }}
            >
              <div
                style={{
                  marginBottom: 14,
                  color: "#667781",
                  fontSize: 18,
                }}
              >
                {author}
              </div>
              <div
                style={{
                  overflow: "hidden",
                  color: "#202124",
                  fontSize: 34,
                  fontWeight: 700,
                  lineHeight: 1.2,
                }}
              >
                {title}
              </div>
              <div
                style={{
                  overflow: "hidden",
                  marginTop: 16,
                  color: "#5f6368",
                  fontSize: 22,
                  lineHeight: 1.35,
                }}
              >
                {description || "Open this post to see more on CribsTalk."}
              </div>
            </div>

            <div
              style={{
                display: "flex",
                position: "relative",
                alignItems: "center",
                justifyContent: "center",
                width: 500,
                height: 330,
                overflow: "hidden",
                borderRadius: 20,
                background: isVideo ? "#1f2937" : "#f4e8e1",
              }}
            >
              {imageUrl ? (
                <img
                  src={imageUrl}
                  width="500"
                  height="330"
                  alt=""
                  style={{ width: "100%", height: "100%", objectFit: "cover" }}
                />
              ) : (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    width: "100%",
                    height: "100%",
                    background: "#fff5ef",
                  }}
                >
                  <img src={logoUrl} width="190" height="190" alt="" />
                </div>
              )}
              {isVideo ? (
                <div
                  style={{
                    display: "flex",
                    position: "absolute",
                    alignItems: "center",
                    justifyContent: "center",
                    width: 76,
                    height: 76,
                    borderRadius: 999,
                    background: "#ffffff",
                    color: "#c2410c",
                    fontSize: 38,
                  }}
                >
                  ▶
                </div>
              ) : null}
            </div>
          </div>

          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              padding: "14px 30px",
              borderTop: "1px solid #f3e5de",
              background: "#fffaf7",
              color: "#c2410c",
              fontSize: 18,
            }}
          >
            <span>View Original Post</span>
            <span>CribsTalk</span>
          </div>
        </div>
      </div>
    ),
    size
  );
}
