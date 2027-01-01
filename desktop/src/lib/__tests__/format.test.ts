import { describe, expect, it } from "vitest";
import { basename, dirname, formatBytes, stripArchiveExtension } from "../format";

describe("format helpers", () => {
  it("formats byte sizes cleanly", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(1024)).toBe("1.0 KB");
    expect(formatBytes(1024 * 1024)).toBe("1.0 MB");
  });

  it("extracts basename and dirname on Windows & POSIX paths", () => {
    expect(basename("C:\\Users\\demo\\Hội thi 2027.zip")).toBe("Hội thi 2027.zip");
    expect(dirname("C:\\Users\\demo\\Hội thi 2027.zip")).toBe("C:\\Users\\demo");
    expect(basename("/tmp/archive.tar.xz")).toBe("archive.tar.xz");
  });

  it("strips compound and simple archive extensions", () => {
    expect(stripArchiveExtension("backup.tar.gz")).toBe("backup");
    expect(stripArchiveExtension("bundle.zip")).toBe("bundle");
  });
});
