// A small SFTP version 3 client: only the requests the file browser makes. It sends whole packets
// through `send` and is given what comes back through `receive`; requests may be answered in any
// order, each by its id.
import { Reader, Writer } from "./codec.js";
import { framer } from "./framer.js";

const INIT = 1, VERSION = 2, OPEN = 3, CLOSE = 4, READ = 5, WRITE = 6, OPENDIR = 11, READDIR = 12;
const REMOVE = 13, MKDIR = 14, RMDIR = 15, REALPATH = 16, STAT = 17, RENAME = 18, EXTENDED = 200;
const STATUS = 101, HANDLE = 102, DATA = 103, NAME = 104, ATTRS = 105;
const OK = 0, EOF = 1;

/** Open flags. */
export const READ_ONLY = 0x01;
export const CREATE_NEW = 0x02 | 0x08 | 0x10 | 0x20; // write, create, truncate, and fail if it is there

/** A refusal from the PC: `code` is SFTP's status (2 no such file, 3 no permission, 4 failure). */
export class SftpError extends Error {
  constructor(code, message) {
    super(message || `SFTP status ${code}`);
    this.code = code;
  }
}

export class SftpClient {
  #send;
  #next = 1;
  #waiting = new Map(); // id: {resolve, reject}
  #ended = null;
  #version = null;

  constructor(send) {
    this.#send = send;
    this.receive = framer((packet) => this.#answer(new Reader(packet)));
  }

  /** Says hello; resolves once the PC answered with its version. */
  init() {
    const answered = new Promise((resolve, reject) => (this.#version = { resolve, reject }));
    this.#send(new Writer(INIT).u32(3).bytes());
    return answered;
  }

  /** The channel ended: every request still waiting fails with `error`, and every later one. */
  end(error) {
    this.#ended = error;
    this.#version?.reject(error);
    for (const { reject } of this.#waiting.values()) reject(error);
    this.#waiting.clear();
  }

  #answer(reader) {
    const type = reader.u8();
    if (type === VERSION) return this.#version?.resolve(reader.u32());
    const id = reader.u32();
    const waiting = this.#waiting.get(id);
    this.#waiting.delete(id);
    waiting?.resolve({ type, reader });
  }

  // Sends a request; resolves with the answer's {type, reader}.
  #ask(type, fill) {
    if (this.#ended) return Promise.reject(this.#ended);
    const id = this.#next;
    this.#next = (this.#next % 0xffffffff) + 1;
    const writer = new Writer(type).u32(id);
    fill(writer);
    return new Promise((resolve, reject) => {
      this.#waiting.set(id, { resolve, reject });
      this.#send(writer.bytes());
    });
  }

  // Sends a request and reads the answer it should have (`expected`, read by `read`); a status
  // answer other than OK fails.
  async #request(type, fill, expected, read) {
    const { type: got, reader } = await this.#ask(type, fill);
    if (got === expected && got !== STATUS) return read(reader);
    if (got !== STATUS) throw new Error(`SFTP answer of type ${got}`);
    const code = reader.u32();
    if (expected === STATUS && code === OK) return undefined;
    if (code === EOF && (type === READ || type === READDIR)) return null; // the end of a file or a list
    throw new SftpError(code, reader.string());
  }

  #status = (type, fill) => this.#request(type, fill, STATUS);

  realpath = (path) => this.#request(REALPATH, (w) => w.string(path), NAME, (r) => (r.u32(), r.string()));

  stat = (path) => this.#request(STAT, (w) => w.string(path), ATTRS, (r) => r.attrs());

  open = (path, flags) => this.#request(OPEN, (w) => w.string(path).u32(flags).noAttrs(), HANDLE, (r) => r.bytes().slice());

  close = (handle) => this.#status(CLOSE, (w) => w.string(handle));

  /** Up to `length` bytes from `offset`; null at the end of the file. */
  read = (handle, offset, length) =>
    this.#request(READ, (w) => w.string(handle).u64(offset).u32(length), DATA, (r) => r.bytes());

  write = (handle, offset, data) => this.#status(WRITE, (w) => w.string(handle).u64(offset).string(data));

  /** A folder's entries, "." and ".." left out: [{name, size, mtime, dir}]. */
  async list(path) {
    const handle = await this.#request(OPENDIR, (w) => w.string(path), HANDLE, (r) => r.bytes().slice());
    const entries = [];
    try {
      for (;;) {
        const names = await this.#request(READDIR, (w) => w.string(handle), NAME, readNames);
        if (!names) break;
        entries.push(...names.filter(({ name }) => name !== "." && name !== ".."));
      }
    } finally {
      await this.close(handle).catch(() => {});
    }
    return entries;
  }

  remove = (path) => this.#status(REMOVE, (w) => w.string(path));

  rmdir = (path) => this.#status(RMDIR, (w) => w.string(path));

  mkdir = (path) => this.#status(MKDIR, (w) => w.string(path).noAttrs());

  /** Renames; fails when `to` is there already. */
  rename = (from, to) => this.#status(RENAME, (w) => w.string(from).string(to));

  /** Renames over whatever is at `to` (OpenSSH's extension, which pkg/sftp serves). */
  replace = (from, to) =>
    this.#status(EXTENDED, (w) => w.string("posix-rename@openssh.com").string(from).string(to));
}

function readNames(reader) {
  const names = [];
  for (let count = reader.u32(); count > 0; count--) {
    const name = reader.string();
    reader.bytes(); // the long name, as `ls -l` would print it
    names.push({ name, ...reader.attrs() });
  }
  return names;
}
