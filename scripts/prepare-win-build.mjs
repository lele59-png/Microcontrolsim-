import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = process.cwd();
const buildDir = path.join(root, 'build');
const binDir = path.join(buildDir, 'bin');
const icoPath = path.join(buildDir, 'icon.ico');

fs.mkdirSync(buildDir, { recursive: true });
fs.mkdirSync(binDir, { recursive: true });

// Ensure build/bin is non-empty so electron-builder extraResources never fails locally
const binEntries = fs.readdirSync(binDir);
if (binEntries.length === 0) {
  fs.writeFileSync(path.join(binDir, '.gitkeep'), '', 'utf8');
}

function isValidIco(filePath) {
  try {
    if (!fs.existsSync(filePath)) return false;
    const buf = fs.readFileSync(filePath);
    if (buf.length < 22) return false;
    const reserved = buf.readUInt16LE(0);
    const type = buf.readUInt16LE(2);
    const count = buf.readUInt16LE(4);
    return reserved === 0 && type === 1 && count >= 1;
  } catch {
    return false;
  }
}

function findSourcePng() {
  const candidates = [
    path.join(root, 'public', 'icon-512.png'),
    path.join(root, 'assets', 'icon-only.png'),
    path.join(root, 'public', 'icon-192.png'),
  ];
  return candidates.find((p) => fs.existsSync(p) && fs.statSync(p).size > 0) || null;
}

function findAppBuilderBinary() {
  const platformDir =
    process.platform === 'win32'
      ? path.join('win', process.arch === 'arm64' ? 'arm64' : 'x64', 'app-builder.exe')
      : process.platform === 'darwin'
      ? path.join('mac', process.arch === 'arm64' ? 'arm64' : 'x64', 'app-builder')
      : path.join('linux', process.arch === 'arm64' ? 'arm64' : 'x64', 'app-builder');
  const candidate = path.join(root, 'node_modules', 'app-builder-bin', platformDir);
  return fs.existsSync(candidate) ? candidate : null;
}

function writePngWrappedIco(pngPath, outIcoPath) {
  const pngBuf = fs.readFileSync(pngPath);
  const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (pngBuf.length < 24 || !pngBuf.subarray(0, 8).equals(pngSig)) {
    throw new Error(`Invalid PNG icon source: ${pngPath}`);
  }
  const w = pngBuf.readUInt32BE(16);
  const h = pngBuf.readUInt32BE(20);

  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);

  const entry = Buffer.alloc(16);
  entry.writeUInt8(w >= 256 ? 0 : w, 0);
  entry.writeUInt8(h >= 256 ? 0 : h, 1);
  entry.writeUInt8(0, 2);
  entry.writeUInt8(0, 3);
  entry.writeUInt16LE(1, 4);
  entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(pngBuf.length, 8);
  entry.writeUInt32LE(22, 12);

  fs.writeFileSync(outIcoPath, Buffer.concat([header, entry, pngBuf]));
}

if (!isValidIco(icoPath)) {
  const srcPng = findSourcePng();
  if (!srcPng) {
    console.warn('[prepare-win-build] No PNG source icon found for build/icon.ico');
    process.exit(0);
  }

  let generated = false;
  const appBuilder = findAppBuilderBinary();
  if (appBuilder) {
    const tmpDir = path.join(buildDir, '.icon-tmp');
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      execFileSync(appBuilder, ['icon', '--format', 'ico', '--root', root, '--out', tmpDir, '--input', srcPng], {
        stdio: 'pipe',
      });
      const builtIco = path.join(tmpDir, 'icon.ico');
      if (isValidIco(builtIco)) {
        fs.copyFileSync(builtIco, icoPath);
        generated = true;
      }
    } catch {
      // Fall back to pure-Node PNG-in-ICO below
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }

  if (!generated) {
    writePngWrappedIco(srcPng, icoPath);
  }

  if (isValidIco(icoPath)) {
    console.log(`[prepare-win-build] Generated valid Windows icon: ${icoPath}`);
  } else {
    throw new Error('Failed to generate valid build/icon.ico');
  }
}
