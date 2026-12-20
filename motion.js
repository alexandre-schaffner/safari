// Motion conveys state only: which screen is open, where the nav selection
// moved, and when the price changed. Every effect is skipped under reduced motion.
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const ease = "cubic-bezier(.22, 1, .36, 1)";
let pill = null;
let view = "";
let price = "";

const box = (el) => ({
  x: el.offsetLeft,
  y: el.offsetTop,
  w: el.offsetWidth,
  h: el.offsetHeight,
});
const frame = (b) => ({
  translate: `${b.x}px ${b.y}px`,
  width: b.w + "px",
  height: b.h + "px",
});

export function beforeRender() {
  const active = document.querySelector("header nav .active");
  pill = active ? box(active) : null;
}

// screen names the open list or quote, pane the tab inside it.
export function afterRender(screen, pane) {
  glide();
  const next = screen + "|" + pane;
  if (view && next !== view && !calm.matches) {
    const main = document.querySelector("main");
    const fresh = screen !== view.split("|")[0];
    if (fresh)
      main.animate([{ opacity: 0.4 }, { opacity: 1 }], {
        duration: 220,
        easing: ease,
      });
    for (const el of main.querySelectorAll(
      fresh
        ? ".top, .page, .grid > *, .grid section, main > article"
        : ".grid section",
    ))
      el.animate(
        [
          { opacity: fresh ? 1 : 0.3, translate: "0 8px" },
          { opacity: 1, translate: "0 0" },
        ],
        { duration: 320, easing: ease },
      );
  }
  view = next;
  tickPrice();
}

function glide() {
  const nav = document.querySelector("header nav");
  const active = nav?.querySelector(".active");
  if (!active) return;
  const shape = document.createElement("i");
  shape.className = "glide";
  shape.setAttribute("aria-hidden", "true");
  nav.append(shape);
  const to = box(active);
  Object.assign(shape.style, frame(to));
  if (pill && !calm.matches && (pill.x !== to.x || pill.y !== to.y))
    shape.animate([frame(pill), frame(to)], { duration: 360, easing: ease });
}

// Layout changes (breakpoints, late fonts) move the active item without a render.
function settle() {
  const nav = document.querySelector("header nav");
  const active = nav?.querySelector(".active");
  const shape = nav?.querySelector(".glide");
  if (active && shape) Object.assign(shape.style, frame(box(active)));
}
addEventListener("resize", settle);
document.fonts?.ready.then(settle);

export function tickPrice() {
  const big = document.querySelector(".hero .big");
  if (!big) return (price = "");
  const text = big.textContent;
  if (price && text !== price && !calm.matches)
    big.animate(
      [
        { opacity: 0.35, translate: "0 6px", filter: "blur(3px)" },
        { opacity: 1, translate: "0 0", filter: "blur(0)" },
      ],
      { duration: 380, easing: ease },
    );
  price = text;
}

let hide;
export function toast(el, msg) {
  clearTimeout(hide);
  el.textContent = msg;
  el.classList.add("show");
  hide = setTimeout(() => {
    el.classList.remove("show");
    hide = setTimeout(() => (el.textContent = ""), 260);
  }, 3600);
}
