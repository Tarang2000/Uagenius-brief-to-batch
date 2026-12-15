import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["ffmpeg-static"],
  outputFileTracingIncludes: {
    "/api/ad/[id]/render": ["./node_modules/ffmpeg-static/ffmpeg", "./assets/**/*"],
    "/api/scene/[id]/poll": ["./node_modules/ffmpeg-static/ffmpeg"],
    "/api/scene/[id]/run": ["./node_modules/ffmpeg-static/ffmpeg"],
  },
};

export default nextConfig;
