// Something here changed the list of PCs (a new name, a removal, a new PC): the page reloads it.
export const DEVICES_CHANGED = "devices-changed";

export const changed = () => dispatchEvent(new Event(DEVICES_CHANGED));
