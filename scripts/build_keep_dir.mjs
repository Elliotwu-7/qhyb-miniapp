// `uni build` 走 vite 的 emptyDir，会把输出目录里的子目录整个 rmSync 掉。
// 微信开发者工具监听的是这些子目录，目录一删监听就失效，工具继续显示旧包，
// 表现为改了代码却看不到变化、详情页空白。这里先把内容清空（目录本身保留，
// 监听不丢），再调 uni build。vite 的 emptyDir 只删内容、不删 outDir 根目录。
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, readdirSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "dist", "build", "mp-weixin");
const customTabBarSrc = path.join(root, "src", "custom-tab-bar");
const customTabBarDest = path.join(outDir, "custom-tab-bar");

try {
  if (statSync(outDir).isDirectory()) {
    for (const name of readdirSync(outDir)) {
      rmSync(path.join(outDir, name), { recursive: true, force: true });
    }
  }
} catch (err) {
  if (err.code !== "ENOENT") throw err;
}

const uniCli = path.join(root, "node_modules", "@dcloudio", "vite-plugin-uni", "bin", "uni.js");
const result = spawnSync(process.execPath, [uniCli, "build", "-p", "mp-weixin", ...process.argv.slice(2)], {
  cwd: root,
  stdio: "inherit",
  env: { ...process.env, PATH: `${path.dirname(process.execPath)}${path.delimiter}${process.env.PATH ?? ""}` },
});
if ((result.status ?? 1) === 0 && existsSync(customTabBarSrc)) {
  cpSync(customTabBarSrc, customTabBarDest, { recursive: true, force: true });
}
process.exit(result.status ?? 1);
