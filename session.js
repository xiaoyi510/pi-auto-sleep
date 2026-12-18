import fs from "node:fs";
import path from "node:path";

// Both backends validate at sleep and again immediately before reopening Pi.
export function sessionStamp(file, id, cwd) {
  if (!file || !path.isAbsolute(file) || !id) throw Error("会话尚未落盘");
  const fd = fs.openSync(file, "r");
  try {
    const stat = fs.fstatSync(fd, { bigint: true });
    if (!stat.isFile() || !stat.size) throw Error("无法校验会话文件");
    const buf = Buffer.alloc(65536);
    const n = fs.readSync(fd, buf, 0, buf.length, 0);
    const header = JSON.parse(buf.subarray(0, n).toString().split("\n", 1)[0]);
    if (header.type !== "session" || header.id !== id || header.cwd !== cwd)
      throw Error("会话标识或目录不匹配");
    return [stat.dev, stat.ino, stat.size, stat.mtimeNs].join("/");
  } finally {
    fs.closeSync(fd);
  }
}
