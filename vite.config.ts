import { defineConfig } from "vite";

// 本地开发与预览统一使用 README / docker-compose 约定的 8057 端口
export default defineConfig({
  server: {
    port: 8057,
    host: true,
    strictPort: false,
  },
  preview: {
    port: 8057,
    host: true,
    strictPort: false,
  },
});
