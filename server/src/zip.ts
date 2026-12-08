// Kleines ZIP ohne Kompression (für das Fusion-Skript und Exporte), keine Abhängigkeit nötig.
const TABLE = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
export function crc32(buf: Buffer) { let c = 0xffffffff; for (const b of buf) c = TABLE[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

export function makeZip(files: { name: string; data: Buffer }[], date = new Date()): Buffer {
  const dosTime = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
  const dosDate = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  const locals: Buffer[] = [], centrals: Buffer[] = [];
  let offset = 0;
  for (const f of files) {
    const name = Buffer.from(f.name, 'utf8'), crc = crc32(f.data);
    const head = (sig: number, central: boolean) => {
      const h = Buffer.alloc(central ? 46 : 30);
      let o = 0;
      h.writeUInt32LE(sig, o); o += 4;
      if (central) { h.writeUInt16LE(20, o); o += 2; }
      h.writeUInt16LE(20, o); h.writeUInt16LE(0x0800, o + 2); h.writeUInt16LE(0, o + 4); // Version, UTF-8, gespeichert
      h.writeUInt16LE(dosTime, o + 6); h.writeUInt16LE(dosDate, o + 8);
      h.writeUInt32LE(crc, o + 10); h.writeUInt32LE(f.data.length, o + 14); h.writeUInt32LE(f.data.length, o + 18);
      h.writeUInt16LE(name.length, o + 22);
      if (central) h.writeUInt32LE(offset, 42);
      return h;
    };
    centrals.push(head(0x02014b50, true), name);
    const local = Buffer.concat([head(0x04034b50, false), name, f.data]);
    locals.push(local);
    offset += local.length;
  }
  const central = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(central.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, central, end]);
}
