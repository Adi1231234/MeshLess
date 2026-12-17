// Not a test of its own: a PC's SFTP server for the tests, with its files in memory. Its answers
// come in reverse order and as a stream cut at odd places, as the pipe's bridge may send them.
import { Reader, Writer } from "./codec.js";
import { SftpClient } from "./client.js";

const STATUS = 101, HANDLE = 102, DATA = 103, NAME = 104, ATTRS = 105;
const EOF = 1, NO_SUCH_FILE = 2, FAILURE = 4, UNSUPPORTED = 8;
const MTIME = 1_700_000_000;

// A junction ({link: path}) has no file type, as pkg/sftp sends Go's irregular files.
const TYPE = (node) => (node.link ? 0 : node.data ? 0o100644 : 0o040755);
const attrs = (w, node) => w.u32(0x1 | 0x4 | 0x8).u64(node.data?.length ?? 0).u32(TYPE(node)).u32(MTIME).u32(MTIME);
const parent = (path) => path.slice(0, path.lastIndexOf("/")) || "/";
const inside = (folder) => (path) => path !== folder && parent(path) === folder;

export class FakePc {
  files = new Map([["/", { dir: true }]]); // path: {dir: true}, {data} or {link: path}
  handles = new Map(); // handle: {path} or {dir, done}
  asked = []; // the type of every request, in order
  #out = [];

  constructor({ readCap = 32 * 1024, cut = 7000 } = {}) {
    Object.assign(this, { readCap, cut });
    this.client = new SftpClient((packet) => queueMicrotask(() => this.#take(packet)));
  }

  #status = (id, code, text = "") => new Writer(STATUS).u32(id).u32(code).string(text).string("");

  #take(packet) {
    const r = new Reader(packet.subarray(4));
    const type = r.u8();
    this.asked.push(type);
    this.#send(type === 1 ? new Writer(2).u32(3) : this.#answer(type, r.u32(), r));
  }

  #send(writer) {
    this.#out.push(writer.bytes());
    if (this.#out.length > 1) return;
    setTimeout(() => {
      const all = Buffer.concat(this.#out.reverse());
      this.#out = [];
      for (let at = 0; at < all.length; at += this.cut) this.client.receive(all.subarray(at, at + this.cut));
    });
  }

  #handle(id, state) {
    const handle = `h${this.handles.size + 1}`;
    this.handles.set(handle, state);
    return new Writer(HANDLE).u32(id).string(handle);
  }

  #names(id, state) {
    if (state.done) return this.#status(id, EOF);
    state.done = true;
    const paths = [...this.files.keys()].filter(inside(state.dir));
    const w = new Writer(NAME).u32(id).u32(paths.length + 2);
    for (const name of [".", ".."]) w.string(name).string("").u32(0);
    for (const path of paths) attrs(w.string(path.slice(path.lastIndexOf("/") + 1)).string(""), this.files.get(path));
    return w;
  }

  #move(id, from, to, over) {
    if (!this.files.has(from) || (!over && this.files.has(to))) return this.#status(id, FAILURE);
    this.files.set(to, this.files.get(from));
    this.files.delete(from);
    return this.#status(id, 0);
  }

  #write(id, node, offset, data) {
    const grown = new Uint8Array(Math.max(node.data.length, offset + data.length));
    grown.set(node.data);
    grown.set(data, offset);
    node.data = grown;
    return this.#status(id, 0);
  }

  #read(id, node, offset, length) {
    if (offset >= node.data.length) return this.#status(id, EOF);
    return new Writer(DATA).u32(id).string(node.data.subarray(offset, offset + Math.min(length, this.readCap)));
  }

  #open(id, path, flags) {
    if (flags & 0x20 && this.files.has(path)) return this.#status(id, FAILURE);
    if (flags & 0x8) this.files.set(path, { data: new Uint8Array(0) });
    return this.files.get(path)?.data ? this.#handle(id, { path }) : this.#status(id, NO_SUCH_FILE);
  }

  #answer(type, id, r) {
    const node = () => this.files.get(this.handles.get(new TextDecoder().decode(r.bytes())).path);
    const result = (done) => this.#status(id, done ? 0 : FAILURE);
    const at = type === 4 || type === 5 || type === 6 || type === 12 || type === 200 ? null : r.string();
    switch (type) {
      case 3: return this.#open(id, at, r.u32());
      case 4: return this.#status(id, 0);
      case 5: return this.#read(id, node(), r.u64(), r.u32());
      case 6: return this.#write(id, node(), r.u64(), r.bytes());
      case 11: return this.files.get(at)?.dir ? this.#handle(id, { dir: at }) : this.#status(id, NO_SUCH_FILE);
      case 12: return this.#names(id, this.handles.get(new TextDecoder().decode(r.bytes())));
      case 13: return result(Boolean(this.files.get(at)?.data || this.files.get(at)?.link) && this.files.delete(at));
      case 14: return result(!this.files.has(at) && this.files.get(parent(at))?.dir && this.files.set(at, { dir: true }));
      case 15: return result(this.files.get(at)?.dir && ![...this.files.keys()].some(inside(at)) && this.files.delete(at));
      case 16: return new Writer(NAME).u32(id).u32(1).string(at).string("").u32(0);
      case 17: {
        const node = this.files.get(this.files.get(at)?.link ?? at); // stat follows a link
        return node ? attrs(new Writer(ATTRS).u32(id), node) : this.#status(id, NO_SUCH_FILE);
      }
      case 18: return this.#move(id, at, r.string(), false);
      case 200: return r.string() === "posix-rename@openssh.com" ? this.#move(id, r.string(), r.string(), true) : this.#status(id, UNSUPPORTED);
    }
    return this.#status(id, UNSUPPORTED);
  }
}
