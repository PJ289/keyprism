/** ZIP sin comprimir: casi todo lo que lleva son PNG y texto cifrado, que no encogen. */

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (const x of b) c = TABLE[(c ^ x) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const LOCAL = 0x04034b50;
const CENTRAL = 0x02014b50;
const END = 0x06054b50;
/** Los nombres van en UTF-8. */
const UTF8 = 0x0800;

export async function zip(files: File[], name: string, when = new Date()): Promise<File> {
  const time = (when.getHours() << 11) | (when.getMinutes() << 5) | (when.getSeconds() >> 1);
  const day = ((when.getFullYear() - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate();
  const parts: Uint8Array<ArrayBuffer>[] = [];
  const central: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;
  /** Cabecera con campos de 2 o 4 bytes, en el orden en que se pasan. */
  const header = (...fields: [size: 2 | 4, value: number][]): Uint8Array<ArrayBuffer> => {
    const out = new Uint8Array(fields.reduce((n, [s]) => n + s, 0));
    const view = new DataView(out.buffer);
    let at = 0;
    for (const [size, value] of fields) {
      if (size === 2) view.setUint16(at, value, true);
      else view.setUint32(at, value, true);
      at += size;
    }
    return out;
  };
  for (const f of files) {
    const data = new Uint8Array(await f.arrayBuffer());
    const path = new TextEncoder().encode(f.name);
    const common: [2 | 4, number][] = [
      [2, 20],
      [2, UTF8],
      [2, 0],
      [2, time],
      [2, day],
      [4, crc32(data)],
      [4, data.length],
      [4, data.length],
      [2, path.length],
      [2, 0],
    ];
    parts.push(header([4, LOCAL], ...common), path, data);
    central.push(header([4, CENTRAL], [2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]), path);
    offset += 30 + path.length + data.length;
  }
  const size = central.reduce((n, p) => n + p.length, 0);
  const end = header([4, END], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, size], [4, offset], [2, 0]);
  return new File([...parts, ...central, end], name, { type: "application/zip" });
}
