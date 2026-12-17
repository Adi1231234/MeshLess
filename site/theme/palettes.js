// The palettes the page can be drawn in, in the order the switcher offers them. Only names live
// here: each one's colours are its own file in palettes/, read by `[data-theme="<id>"]`.
export const PALETTES = [
  { id: "navy", name: "כחול כהה", description: "אפורים קרירים והדגשה בכחול כהה." },
  { id: "graphite", name: "גרפיט", description: "אפורים נקיים בלי גוון, והדגשה בדיו שחורה." },
  { id: "paper", name: "נייר", description: "דיו על נייר חם, והדגשה בצבע חלודה." },
  { id: "sage", name: "מרווה", description: "אפורים ירקרקים רגועים, והדגשה בירוק עמוק." },
  { id: "clay", name: "חרס", description: "אפורים חמים כמו חול, והדגשה בטרקוטה." },
  { id: "gruvbox", name: "גרובוקס", description: "קרם וחום בסגנון רטרו, ערכה ותיקה של מתכנתים." },
];

// Light, dark, or whatever the computer is set to, with the sprite icon each one shows.
export const MODES = [
  { id: "light", name: "בהיר", icon: "i-sun" },
  { id: "dark", name: "כהה", icon: "i-moon" },
  { id: "system", name: "לפי המחשב", icon: "i-monitor" },
];
