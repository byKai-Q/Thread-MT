import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const distDir = path.join(rootDir, "dist");

fs.mkdirSync(distDir, { recursive: true });

const args = new Set(process.argv.slice(2));
const doInstall = args.has("--install");

async function buildUi() {
  const result = await esbuild.build({
    entryPoints: [path.join(rootDir, "src", "ui", "main.tsx")],
    bundle: true,
    minify: true,
    format: "iife",
    target: ["es2020"],
    jsx: "automatic",
    jsxImportSource: "preact",
    write: false,
    loader: { ".css": "text" },
    define: {
      "process.env.NODE_ENV": '"production"',
    },
  });

  const jsCode =
    result.outputFiles.find((f) => f.path.endsWith(".js") || !f.path.endsWith(".css"))?.text ?? "";
  const cssBundle = result.outputFiles.find((f) => f.path.endsWith(".css"))?.text ?? "";
  const rawCssPath = path.join(rootDir, "src", "ui", "styles.css");
  const stylesCss = fs.existsSync(rawCssPath) ? fs.readFileSync(rawCssPath, "utf8") : "";

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Thread-MT</title>
  <style>${stylesCss}\n${cssBundle}</style>
</head>
<body>
  <div id="root"></div>
  <script>${jsCode}</script>
</body>
</html>
`;

  const outPath = path.join(distDir, "app.html");
  fs.writeFileSync(outPath, html, "utf8");
  const sizeKb = (Buffer.byteLength(html, "utf8") / 1024).toFixed(1);
  console.log(`[build:ui] ${outPath} (${sizeKb} KB)`);
}

async function buildServer() {
  const outPath = path.join(distDir, "server.cjs");
  await esbuild.build({
    entryPoints: [path.join(rootDir, "src", "server", "index.ts")],
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node20",
    outfile: outPath,
    sourcemap: false,
    logLevel: "info",
  });
  const sizeKb = (fs.statSync(outPath).size / 1024).toFixed(1);
  console.log(`[build:server] ${outPath} (${sizeKb} KB)`);
}

function buildWindowsOverlay() {
  if (process.platform !== "win32") {
    console.log("[build:overlay] Skipping Windows WPF overlay on non-Windows platform.");
    return;
  }

  const csPath = path.join(rootDir, "src", "overlay", "win", "ThreadMtOverlay.cs");
  const outExe = path.join(distDir, "thread-mt-overlay.exe");
  const fxDir = "C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319";
  const cscExe = path.join(fxDir, "csc.exe");
  const wpfDir = path.join(fxDir, "WPF");

  if (!fs.existsSync(cscExe)) {
    console.warn(`[build:overlay] csc.exe not found at ${cscExe}; skipping overlay build.`);
    return;
  }

  const refs = [
    path.join(wpfDir, "PresentationFramework.dll"),
    path.join(wpfDir, "PresentationCore.dll"),
    path.join(wpfDir, "WindowsBase.dll"),
    path.join(wpfDir, "UIAutomationClient.dll"),
    path.join(wpfDir, "UIAutomationTypes.dll"),
    path.join(fxDir, "System.Xaml.dll"),
    path.join(fxDir, "System.Web.Extensions.dll"),
  ];

  const cscArgs = [
    "/nologo",
    "/optimize+",
    "/target:winexe",
    `/out:${outExe}`,
    ...refs.map((r) => `/r:${r}`),
    csPath,
  ];

  execFileSync(cscExe, cscArgs, { stdio: "inherit" });
  const sizeKb = (fs.statSync(outExe).size / 1024).toFixed(1);
  console.log(`[build:overlay] ${outExe} (${sizeKb} KB)`);
}

function installToPluginsDir() {
  const pluginDir = path.join(os.homedir(), ".gemini", "config", "plugins", "thread-mt");
  const pluginDist = path.join(pluginDir, "dist");
  const pluginAssets = path.join(pluginDir, "assets");
  fs.mkdirSync(pluginDist, { recursive: true });
  fs.mkdirSync(pluginAssets, { recursive: true });

  const copyPairs = [
    ["plugin.json", "plugin.json"],
    ["mcp_config.json", "mcp_config.json"],
    ["README.md", "README.md"],
    ["assets/logo.svg", "assets/logo.svg"],
    ["dist/server.cjs", "dist/server.cjs"],
    ["dist/app.html", "dist/app.html"],
    ["dist/thread-mt-overlay.exe", "dist/thread-mt-overlay.exe"],
  ];

  for (const [srcRel, dstRel] of copyPairs) {
    const src = path.join(rootDir, srcRel);
    const dst = path.join(pluginDir, dstRel);
    if (fs.existsSync(src)) {
      try {
        fs.copyFileSync(src, dst);
      } catch (err) {
        // On Windows a running overlay exe may hold a file lock; fallback to rename-swap
        if (srcRel.endsWith(".exe") && fs.existsSync(dst)) {
          const oldPath = `${dst}.old`;
          try { fs.rmSync(oldPath, { force: true }); } catch {}
          fs.renameSync(dst, oldPath);
          fs.copyFileSync(src, dst);
        } else {
          throw err;
        }
      }
    }
  }
  console.log(`[install] Synced plugin bundle to ${pluginDir}`);
}

await (async () => {
  await buildUi();
  await buildServer();
  buildWindowsOverlay();
  if (doInstall) {
    installToPluginsDir();
  }
})();
