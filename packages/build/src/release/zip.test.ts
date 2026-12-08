import { crc32, inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { createZipArchive } from "./zip.js";

interface ParsedZipEntry {
  readonly name: string;
  readonly flags: number;
  readonly method: number;
  readonly crc: number;
  readonly content: Buffer;
}

/** 从生成的 ZIP 缓冲区逐个读取中央目录与本地条目，确认完全符合 PKZIP 规范。 */
function parseZipArchive(archive: Buffer): ParsedZipEntry[] {
  const eocdOffset = archive.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  expect(eocdOffset).toBeGreaterThanOrEqual(0);
  const entryCount = archive.readUInt16LE(eocdOffset + 10);
  const centralSize = archive.readUInt32LE(eocdOffset + 12);
  const centralOffset = archive.readUInt32LE(eocdOffset + 16);
  expect(centralOffset + centralSize).toBe(eocdOffset);

  const entries: ParsedZipEntry[] = [];
  let cursor = centralOffset;
  for (let index = 0; index < entryCount; index += 1) {
    expect(archive.readUInt32LE(cursor)).toBe(0x02014b50);
    const flags = archive.readUInt16LE(cursor + 8);
    const method = archive.readUInt16LE(cursor + 10);
    const crc = archive.readUInt32LE(cursor + 16);
    const compressedSize = archive.readUInt32LE(cursor + 20);
    const uncompressedSize = archive.readUInt32LE(cursor + 24);
    const nameLen = archive.readUInt16LE(cursor + 28);
    const extraLen = archive.readUInt16LE(cursor + 30);
    const commentLen = archive.readUInt16LE(cursor + 32);
    const localOffset = archive.readUInt32LE(cursor + 42);
    const name = archive.subarray(cursor + 46, cursor + 46 + nameLen).toString("utf8");

    expect(archive.readUInt32LE(localOffset)).toBe(0x04034b50);
    const localNameLen = archive.readUInt16LE(localOffset + 26);
    const localExtraLen = archive.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const compressed = archive.subarray(dataStart, dataStart + compressedSize);
    const content = inflateRawSync(compressed);

    expect(content.byteLength).toBe(uncompressedSize);
    expect(crc32(content) >>> 0).toBe(crc);
    entries.push({ name, flags, method, crc, content });
    cursor += 46 + nameLen + extraLen + commentLen;
  }
  expect(cursor).toBe(eocdOffset);
  return entries;
}

describe("createZipArchive", () => {
  it("packs UTF-8 files, empty files and binary data into a valid deterministic ZIP archive", () => {
    const sample = [
      { name: "llms.txt", data: Buffer.from("# Test\nHello 世界\n", "utf8") },
      { name: "empty.txt", data: Buffer.alloc(0) },
      { name: "data.csv", data: Buffer.from("\uFEFFslug,name\na,Mahlkönig\n", "utf8") },
    ];
    const archiveA = createZipArchive(sample);
    const archiveB = createZipArchive([...sample].reverse());
    expect(archiveA.equals(archiveB)).toBe(true);

    const parsed = parseZipArchive(archiveA);
    expect(parsed.map((entry) => entry.name)).toEqual(["data.csv", "empty.txt", "llms.txt"]);
    expect(parsed.every((entry) => entry.flags === 0x0800 && entry.method === 8)).toBe(true);
    expect(parsed[0]?.content.toString("utf8")).toBe("\uFEFFslug,name\na,Mahlkönig\n");
    expect(parsed[1]?.content.byteLength).toBe(0);
    expect(parsed[2]?.content.toString("utf8")).toBe("# Test\nHello 世界\n");
  });

  it("rejects duplicate, empty or traversal entry names", () => {
    expect(() =>
      createZipArchive([
        { name: "a.txt", data: Buffer.from("1") },
        { name: "a.txt", data: Buffer.from("2") },
      ]),
    ).toThrow(/重名/);
    expect(() => createZipArchive([{ name: "", data: Buffer.from("1") }])).toThrow(/不能为空/);
    expect(() => createZipArchive([{ name: "../escape.txt", data: Buffer.from("1") }])).toThrow(/不合法/);
    expect(() => createZipArchive([{ name: "/abs.txt", data: Buffer.from("1") }])).toThrow(/不合法/);
  });
});
