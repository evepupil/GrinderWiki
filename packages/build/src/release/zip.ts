import { crc32, deflateRawSync } from "node:zlib";

// 最小 PKZIP 打包器：用 Node 内置 zlib（DEFLATE + CRC-32）把内存里的文件打成标准 .zip，
// 不依赖外部压缩软件，也不走命令行解释器；固定时间戳让内容不变时产出完全一致的字节流。

export interface ZipEntry {
  readonly name: string;
  readonly data: Uint8Array;
}

/** 固定用 ZIP 规范起点时间（1980-01-01 00:00:00），保证同样内容每次打出的压缩包哈希一致。 */
const DOS_TIME = 0;
const DOS_DATE = 0x0021;
const UTF8_FLAG = 0x0800;
const METHOD_DEFLATE = 8;
const VERSION_NEEDED = 20;
const VERSION_MADE_BY = (3 << 8) | VERSION_NEEDED;
const REGULAR_FILE_ATTR = (0o100644 << 16) >>> 0;
const MAX_UINT16 = 0xffff;
const MAX_UINT32 = 0xffffffff;

function compareCodePoints(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function validateEntryName(name: string): void {
  if (name.length === 0) throw new Error("压缩包里的文件名不能为空");
  if (name.startsWith("/") || name.includes("\\") || name.split("/").includes("..")) {
    throw new Error(`压缩包里的文件名不合法：${name}`);
  }
}

export function createZipArchive(entries: readonly ZipEntry[]): Buffer {
  if (entries.length > MAX_UINT16) {
    throw new Error(`压缩包条目超过 ${String(MAX_UINT16)} 个上限`);
  }

  const sorted = [...entries].sort((a, b) => compareCodePoints(a.name, b.name));
  const seen = new Set<string>();
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of sorted) {
    validateEntryName(entry.name);
    if (seen.has(entry.name)) throw new Error(`压缩包里有重名文件：${entry.name}`);
    seen.add(entry.name);

    const nameBytes = Buffer.from(entry.name, "utf8");
    const raw = Buffer.from(entry.data.buffer, entry.data.byteOffset, entry.data.byteLength);
    const compressed = deflateRawSync(raw);
    const crc = crc32(raw) >>> 0;

    if (raw.byteLength > MAX_UINT32 || compressed.byteLength > MAX_UINT32) {
      throw new Error(`文件过大，超出标准 ZIP 体积上限：${entry.name}`);
    }

    const localHeader = Buffer.allocUnsafe(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(VERSION_NEEDED, 4);
    localHeader.writeUInt16LE(UTF8_FLAG, 6);
    localHeader.writeUInt16LE(METHOD_DEFLATE, 8);
    localHeader.writeUInt16LE(DOS_TIME, 10);
    localHeader.writeUInt16LE(DOS_DATE, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.byteLength, 18);
    localHeader.writeUInt32LE(raw.byteLength, 22);
    localHeader.writeUInt16LE(nameBytes.byteLength, 26);
    localHeader.writeUInt16LE(0, 28);

    const centralHeader = Buffer.allocUnsafe(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(VERSION_MADE_BY, 4);
    centralHeader.writeUInt16LE(VERSION_NEEDED, 6);
    centralHeader.writeUInt16LE(UTF8_FLAG, 8);
    centralHeader.writeUInt16LE(METHOD_DEFLATE, 10);
    centralHeader.writeUInt16LE(DOS_TIME, 12);
    centralHeader.writeUInt16LE(DOS_DATE, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.byteLength, 20);
    centralHeader.writeUInt32LE(raw.byteLength, 24);
    centralHeader.writeUInt16LE(nameBytes.byteLength, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(REGULAR_FILE_ATTR, 38);
    centralHeader.writeUInt32LE(offset, 42);

    localParts.push(localHeader, nameBytes, compressed);
    centralParts.push(centralHeader, nameBytes);
    offset += localHeader.byteLength + nameBytes.byteLength + compressed.byteLength;
    if (offset > MAX_UINT32) throw new Error("压缩包总大小超出标准 ZIP 上限");
  }

  const centralDirectory = Buffer.concat(centralParts);
  const eocd = Buffer.allocUnsafe(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(sorted.length, 8);
  eocd.writeUInt16LE(sorted.length, 10);
  eocd.writeUInt32LE(centralDirectory.byteLength, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDirectory, eocd]);
}
