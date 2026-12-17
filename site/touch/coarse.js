// Whether the page is used with a finger (a phone or a tablet) rather than a mouse.
export const touchScreen = () => matchMedia("(pointer: coarse)").matches;
