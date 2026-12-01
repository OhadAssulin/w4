// Web4 app styles: design tokens + component classes, injected into every app document.
import { W4_TOKENS_CSS } from "./tokens.js";
import { W4_COMPONENTS_CSS } from "./components.js";

export { W4_TOKENS_CSS, W4_COMPONENTS_CSS };
export const W4_APP_CSS = W4_TOKENS_CSS + W4_COMPONENTS_CSS;
