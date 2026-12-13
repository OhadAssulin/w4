import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { applyBrand, loadBrand } from "./core/brand";
import { applyTheme } from "./core/theme";
import "./styles/index.css";

applyTheme();
// The cached brand before first paint; then the server's (it may have changed).
applyBrand();
void loadBrand();
const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
