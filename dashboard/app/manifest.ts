import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "PrintHub",
    short_name: "PrintHub",
    lang: "ro",
    start_url: "/",
    display: "standalone",
    theme_color: "#141b31",
    background_color: "#141b31",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
