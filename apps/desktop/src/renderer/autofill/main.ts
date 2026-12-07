// The fill dropdown (its own small native view above the website): the logins
// for the field, a strong password on sign-up forms, and "Manage passwords…".
// Pick with the mouse, or with ↑ ↓ Enter typed in the page (main relays them).
import "./autofill.css";
import type { DropdownKey, PopupItem, PopupModel } from "../../shared/autofill";

interface PopupBridge {
  onModel(cb: (m: PopupModel) => void): void;
  onKey(cb: (k: DropdownKey) => void): void;
  pick(ref: string): void;
  size(height: number): void;
}
const bridge = (window as unknown as { w4popup: PopupBridge }).w4popup;
const root = document.getElementById("dropdown")!;

const ICONS: Record<PopupItem["icon"], string> = {
  key: '<path d="M2.6 12.4 8 7a4 4 0 1 1 1 1l-1.3 1.3 1.3 1.3-1.4 1.4-1.3-1.3-1.2 1.2 1.3 1.3-1.4 1.4-1.3-1.3-1.1 1.1z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><circle cx="11.6" cy="4.4" r="1" fill="currentColor"/>',
  spark: '<path d="M8 1.5 9.3 6.7 14.5 8 9.3 9.3 8 14.5 6.7 9.3 1.5 8 6.7 6.7z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>',
  gear: '<circle cx="8" cy="8" r="2.2" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M8 1.8v2M8 12.2v2M1.8 8h2M12.2 8h2M3.6 3.6 5 5M11 11l1.4 1.4M3.6 12.4 5 11M11 5l1.4-1.4" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
};

let items: PopupItem[] = [];
let selected = -1;

function row(item: PopupItem, index: number): HTMLElement {
  const el = document.createElement("div");
  el.className = "item";
  el.setAttribute("role", "option");
  el.dataset.index = String(index);
  const icon = document.createElement("span");
  icon.className = "icon";
  icon.innerHTML = `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">${ICONS[item.icon]}</svg>`;
  const text = document.createElement("span");
  text.className = "text";
  const label = document.createElement("div");
  label.className = "label";
  label.textContent = item.label;
  text.append(label);
  if (item.detail) {
    const detail = document.createElement("div");
    detail.className = "detail";
    detail.textContent = item.detail;
    text.append(detail);
  }
  el.append(icon, text);
  // mousedown, not click: picking shouldn't wait for the page to lose focus.
  el.addEventListener("mousedown", (e) => {
    e.preventDefault();
    bridge.pick(item.ref);
  });
  el.addEventListener("mousemove", () => select(index));
  return el;
}

function select(index: number): void {
  selected = index;
  root.querySelectorAll<HTMLElement>(".item").forEach((el) => el.classList.toggle("selected", Number(el.dataset.index) === index));
  root.querySelector(".selected")?.setAttribute("aria-selected", "true");
}

function render(model: PopupModel): void {
  root.replaceChildren();
  root.style.width = model.width ? `${model.width}px` : "";
  items = [...model.items, ...model.footer];
  if (model.title) {
    const title = document.createElement("div");
    title.className = "title";
    title.textContent = model.title;
    root.append(title);
  }
  model.items.forEach((item, i) => root.append(row(item, i)));
  if (model.footer.length) {
    const footer = document.createElement("div");
    footer.className = "footer";
    model.footer.forEach((item, i) => footer.append(row(item, model.items.length + i)));
    root.append(footer);
  }
  select(-1);
  bridge.size(Math.ceil(root.getBoundingClientRect().height) + 6);
}

bridge.onModel(render);
bridge.onKey((key) => {
  if (!items.length) return;
  if (key === "ArrowDown") select((selected + 1) % items.length);
  else if (key === "ArrowUp") select(selected <= 0 ? items.length - 1 : selected - 1);
  else if (key === "Enter" && selected >= 0) bridge.pick(items[selected]!.ref);
});
