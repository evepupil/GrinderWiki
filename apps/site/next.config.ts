import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 静态导出：全部页面在本机构建成文件后上传，线上不需要 Node 服务器。
  output: "export",
  // 产品图在导出数据时已压成 WebP，不走 Next.js 的在线图片处理。
  images: { unoptimized: true },
};

export default nextConfig;
