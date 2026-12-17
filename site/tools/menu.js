// What a connected PC's menu offers first (manage/actions.js): its terminal, its details, a
// message on its screen, and restarting, shutting down or sleeping it.
import { showDetails } from "../details/details.js";
import { goTerminal } from "../lib/route.js";
import { showMessage } from "../message/message.js";
import { showPower } from "../power/power.js";

export const TOOLS = [
  ["tools.menu.terminal", (device) => goTerminal(device.id)],
  ["tools.menu.details", showDetails],
  ["tools.menu.message", showMessage],
  ["tools.menu.power", showPower],
];
