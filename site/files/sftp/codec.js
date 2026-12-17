// SFTP version 3's wire format (draft-ietf-secsh-filexfer-02): a packet is its length (uint32)
// and then its type (a byte) and its fields: uint32, uint64 and strings (a uint32 length and the
// bytes), all big-endian. Names are UTF-8, as pkg/sftp sends them.
const utf8 = new TextEncoder();
const fromUtf8 = new TextDecoder();

// Attribute flags (ATTRS) and the file type bits of the permissions.
const SIZE = 0x1, UIDGID = 0x2, PERMISSIONS = 0x4, ACMODTIME = 0x8, EXTENDED = 0x80000000;
const TYPE_BITS = 0o170000, DIRECTORY = 0o040000, REGULAR = 0o100000;

/** One packet to send, built field by field; `bytes()` gives it with its length in front. */
export class Writer {
  #parts = [];
  #size = 0;

  constructor(type) {
    this.u8(type);
  }

  #add(length, fill) {
    const part = new Uint8Array(length);
    fill(new DataView(part.buffer));
    this.#parts.push(part);
    this.#size += length;
    return this;
  }

  u8 = (value) => this.#add(1, (view) => view.setUint8(0, value));
  u32 = (value) => this.#add(4, (view) => view.setUint32(0, value));
  u64 = (value) => this.#add(8, (view) => view.setBigUint64(0, BigInt(value)));

  /** A string: text (written as UTF-8) or bytes as they are. */
  string(value) {
    const bytes = typeof value === "string" ? utf8.encode(value) : value;
    this.u32(bytes.length);
    this.#parts.push(bytes);
    this.#size += bytes.length;
    return this;
  }

  /** Attributes that set nothing: what open and mkdir send, so the PC's defaults apply. */
  noAttrs = () => this.u32(0);

  bytes() {
    const packet = new Uint8Array(4 + this.#size);
    new DataView(packet.buffer).setUint32(0, this.#size);
    let at = 4;
    for (const part of this.#parts) {
      packet.set(part, at);
      at += part.length;
    }
    return packet;
  }
}

/** One received packet (without its length), read field by field. */
export class Reader {
  #view;
  #at = 0;

  constructor(packet) {
    this.packet = packet;
    this.#view = new DataView(packet.buffer, packet.byteOffset, packet.byteLength);
  }

  #take(length) {
    if (this.#at + length > this.packet.length) throw new Error("SFTP packet too short");
    const at = this.#at;
    this.#at += length;
    return at;
  }

  u8 = () => this.#view.getUint8(this.#take(1));
  u32 = () => this.#view.getUint32(this.#take(4));
  u64 = () => Number(this.#view.getBigUint64(this.#take(8)));

  /** A string's bytes, a view into the packet. */
  bytes() {
    const length = this.u32();
    const at = this.#take(length);
    return this.packet.subarray(at, at + length);
  }

  string = () => fromUtf8.decode(this.bytes());

  /** {size, mtime (ms since 1970), dir, link}: what the browser shows; what was not sent is
   *  undefined. `link` is a link or a junction (pkg/sftp sends Go's "irregular" junction with no
   *  file type): a list tells of the link itself, not of what it leads to. */
  attrs() {
    const flags = this.u32();
    const attrs = {};
    if (flags & SIZE) attrs.size = this.u64();
    if (flags & UIDGID) this.#take(8);
    if (flags & PERMISSIONS) {
      const type = this.u32() & TYPE_BITS;
      attrs.dir = type === DIRECTORY;
      if (!attrs.dir && type !== REGULAR) attrs.link = true;
    }
    if (flags & ACMODTIME) {
      this.#take(4); // the last access, not shown
      attrs.mtime = this.u32() * 1000;
    }
    if (flags & EXTENDED) {
      for (let count = this.u32(); count > 0; count--) this.bytes(), this.bytes();
    }
    return attrs;
  }
}
