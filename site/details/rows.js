// The lines of a PC's details: its `info` answer (docs/protocol.md) and the MeshLess version it
// said it runs. Each line is [label, value], each of them a page text {key, values} or the PC's
// own words (a list of them for an adapter's addresses), shown as they came. What the PC could
// not read is left out.
const text = (key, values = {}) => ({ key, values });
const freeOf = ({ free, total }) => text("details.freeOf", { free, total });

export function detailRows(info, version) {
  const { cpu, memory } = info;
  const rows = [
    [text("details.computer"), info.computer],
    [text("details.windows"), info.windows],
    [text("details.user"), info.user || text("details.nobody")],
    [text("details.uptime"), info.uptimeSeconds > 0 && text("details.duration", { value: info.uptimeSeconds })],
    [text("details.cpu"), cpu?.model],
    [text("details.cores"), cpu?.cores > 0 && String(cpu.cores)],
    [text("details.load"), cpu && text("details.percent", { value: cpu.percent / 100 })],
    [text("details.memory"), memory?.total > 0 && freeOf({ free: memory.available, total: memory.total })],
    ...(info.disks ?? []).map((disk) => [text("details.disk", { path: disk.path }), disk.total > 0 && freeOf(disk)]),
    ...(info.network ?? []).map(({ name, addresses = [], mac }) => [name, [...addresses, mac].filter(Boolean)]),
    [text("details.version"), version || text("details.unknown")],
  ];
  return rows.filter(([, value]) => (Array.isArray(value) ? value.length : value));
}
