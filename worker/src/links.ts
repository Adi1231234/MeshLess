// The hub's sockets to devices, as the parts that act on a device need them.
export interface DeviceLinks {
  send(id: string, message: object): void;
  /** Ends a device's open connection, if it has one. */
  close(id: string, reason: string): void;
}
