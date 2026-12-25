/* 4STRO — motion and interaction: GSAP + ScrollTrigger + Draggable, Lenis smooth scroll.
   Without motion (reduced motion, or the libraries failed) the page is a still poster:
   everything still works, nothing moves on its own. */
(() => {
  window.__4stro = true;
  const root = document.documentElement;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const hasGsap = !!(window.gsap && window.ScrollTrigger);
  const motion = root.classList.contains("motion") && hasGsap && !!window.Lenis;
  if (!motion) root.classList.remove("motion", "has-intro");
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  const nav = $("[data-nav]");
  let lenis = null;
  let heroTl = null, heroST = null;

  /* ---------- Seeded random, so patterns stay the same on every visit ---------- */
  const rng = (seed) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  /* ---------- Film grain tile ---------- */
  {
    const c = document.createElement("canvas");
    c.width = c.height = 160;
    const g = c.getContext("2d");
    const img = g.createImageData(160, 160);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() * 255;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    root.style.setProperty("--grain", `url(${c.toDataURL()})`);
  }

  /* ---------- Spray-painted line pattern behind sections (painted once, when first near) ---------- */
  const sprayed = $$("[data-spray]");
  const sprayCanvas = (section) => {
    let canvas = section.querySelector(":scope > .spray-bg");
    if (!canvas) {
      canvas = document.createElement("canvas");
      canvas.className = "spray-bg";
      canvas.setAttribute("aria-hidden", "true");
      section.prepend(canvas);
    }
    return canvas;
  };
  const painted = new Map();
  const paintSpray = (section) => {
    const canvas = sprayCanvas(section);
    const W = section.offsetWidth, H = section.offsetHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);
    const color = getComputedStyle(section).getPropertyValue("--spray").trim() || "#1d1d1d";
    const r = rng(Number(section.dataset.spray) || 7);
    const gauss = () => (r() + r() + r() - 1.5) / 1.5;
    ctx.fillStyle = color;
    ctx.strokeStyle = color;

    // One stroke of spray paint: solid core, soft overspray, the odd drip.
    const stroke = (pts, w) => {
      const P = [];
      for (let i = 0; i < pts.length - 1; i++) {
        const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
        const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 2));
        for (let k = 0; k < n; k++) P.push([x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n]);
      }
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.globalAlpha = 0.92;
      ctx.lineWidth = w;
      ctx.beginPath();
      P.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
      for (const [x, y] of P) {
        for (let k = 0; k < 3; k++) {
          ctx.globalAlpha = 0.15 + r() * 0.45;
          const s = 0.8 + r() * 1.4;
          ctx.fillRect(x + gauss() * w * 1.3, y + gauss() * w * 1.3, s, s);
        }
        if (r() < 0.0035) {
          const len = 14 + r() * 70;
          let dw = w * 0.42;
          ctx.globalAlpha = 0.9;
          for (let d = 0; d < len; d += 1) {
            dw = Math.max(w * 0.2, dw - 0.02);
            ctx.fillRect(x - dw / 2, y + d, dw, 1.2);
          }
          ctx.beginPath();
          ctx.arc(x, y + len, w * 0.3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    };

    // Shapes, in a loose graffiti vocabulary.
    const shapes = {
      wave() {
        const y = r() * H, amp = 30 + r() * 90, f = 0.004 + r() * 0.008, ph = r() * 6;
        const pts = [];
        for (let x = -60; x <= W + 60; x += 10) pts.push([x, y + Math.sin(x * f + ph) * amp + Math.sin(x * f * 2.7) * amp * 0.25]);
        return [pts];
      },
      zigzag() {
        const x0 = r() * W, y0 = r() * H, n = 5 + Math.floor(r() * 6), len = 30 + r() * 40, amp = 20 + r() * 40, a = r() * Math.PI * 2;
        const pts = [];
        for (let i = 0; i <= n; i++) {
          const along = i * len, off = i % 2 ? amp : -amp;
          pts.push([x0 + Math.cos(a) * along - Math.sin(a) * off, y0 + Math.sin(a) * along + Math.cos(a) * off]);
        }
        return [pts];
      },
      loops() {
        const x0 = r() * W, y0 = r() * H, R = 18 + r() * 30, turns = 3 + Math.floor(r() * 4), step = R * (0.9 + r() * 0.8);
        const pts = [];
        for (let t = 0; t <= turns * Math.PI * 2; t += 0.15) pts.push([x0 + (t / (Math.PI * 2)) * step + Math.cos(t) * R, y0 + Math.sin(t) * R * 0.85]);
        return [pts];
      },
      arrow() {
        const x0 = r() * W, y0 = r() * H, len = 120 + r() * 160, a = r() * Math.PI * 2, bend = (r() - 0.5) * 120;
        const pts = [];
        for (let t = 0; t <= 1; t += 0.05) {
          const along = t * len, off = Math.sin(t * Math.PI) * bend;
          pts.push([x0 + Math.cos(a) * along - Math.sin(a) * off, y0 + Math.sin(a) * along + Math.cos(a) * off]);
        }
        const [ex, ey] = pts[pts.length - 1], [px, py] = pts[pts.length - 3];
        const ang = Math.atan2(ey - py, ex - px), h = 22 + r() * 14;
        return [pts, [[ex - Math.cos(ang - 0.6) * h, ey - Math.sin(ang - 0.6) * h], [ex, ey], [ex - Math.cos(ang + 0.6) * h, ey - Math.sin(ang + 0.6) * h]]];
      },
      cross() {
        const x = r() * W, y = r() * H, s = 14 + r() * 22;
        return [[[x - s, y - s], [x + s, y + s]], [[x + s, y - s], [x - s, y + s]]];
      },
      sparkle() {
        const x = r() * W, y = r() * H, s = 16 + r() * 22;
        return [[[x, y - s], [x, y + s]], [[x - s, y], [x + s, y]], [[x - s * 0.5, y - s * 0.5], [x + s * 0.5, y + s * 0.5]], [[x + s * 0.5, y - s * 0.5], [x - s * 0.5, y + s * 0.5]]];
      },
      circle() {
        const x = r() * W, y = r() * H, R = 24 + r() * 50, pts = [];
        for (let t = 0; t <= Math.PI * 2.15; t += 0.12) pts.push([x + Math.cos(t) * R * (1 + gauss() * 0.04), y + Math.sin(t) * R * (1 + gauss() * 0.04)]);
        return [pts];
      },
    };
    const kinds = ["wave", "wave", "zigzag", "loops", "arrow", "cross", "sparkle", "circle", "zigzag", "loops"];
    const count = Math.min(22, 4 + Math.round((W * H) / 160000));
    for (let i = 0; i < count; i++) {
      const kind = i < 2 ? "wave" : kinds[Math.floor(r() * kinds.length)];
      const w = kind === "wave" ? 6 + r() * 8 : 4 + r() * 5;
      shapes[kind]().forEach((pts) => stroke(pts, w));
    }
    painted.set(section, { w: W, h: H });
  };
  sprayed.forEach(sprayCanvas);
  {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting && !painted.has(e.target)) paintSpray(e.target); });
    }, { rootMargin: "120% 0px" });
    sprayed.forEach((s) => io.observe(s));
    // Repaint when a painted section changes size (rotation, open FAQ, fonts…)
    const pending = new Set();
    let timer;
    const ro = new ResizeObserver((entries) => {
      entries.forEach((e) => {
        const p = painted.get(e.target);
        if (p && (e.target.offsetWidth !== p.w || Math.abs(e.target.offsetHeight - p.h) > 80)) pending.add(e.target);
      });
      if (!pending.size) return;
      clearTimeout(timer);
      timer = setTimeout(() => { pending.forEach(paintSpray); pending.clear(); }, 200);
    });
    sprayed.forEach((s) => ro.observe(s));
  }

  /* ---------- Paint drips: off the graffiti tags, and over the edge between light and dark sections ---------- */
  const SVGNS = "http://www.w3.org/2000/svg";
  const svgEl = (tag, attrs = {}) => {
    const n = document.createElementNS(SVGNS, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    return n;
  };
  // A drip is a stem that runs down and a drop at its end. k = how far it has run (0–1).
  const makeDrip = (parent, x, y, w, len) => {
    const g = svgEl("g");
    const stem = svgEl("rect", { x: (x - w * 0.36).toFixed(1), y: y.toFixed(1), width: (w * 0.72).toFixed(1), height: 0, rx: (w * 0.36).toFixed(1) });
    const drop = svgEl("circle", { cx: x.toFixed(1), cy: y.toFixed(1), r: (w * 0.36).toFixed(1) });
    g.append(stem, drop);
    parent.append(g);
    return { stem, drop, y, w, len };
  };
  const setDrip = (d, k) => {
    d.stem.setAttribute("height", (d.len * k).toFixed(1));
    d.drop.setAttribute("cy", (d.y + d.len * k).toFixed(1));
    d.drop.setAttribute("r", (d.w * (0.36 + 0.26 * k)).toFixed(1));
  };
  const runDrips = (drips, { delay = 0, spread = 0.9, dur = [1.2, 2.6] } = {}) => {
    drips.forEach((d) => {
      if (!motion) return setDrip(d, 1);
      const o = { k: 0 };
      gsap.to(o, {
        k: 1, duration: gsap.utils.random(dur[0], dur[1]), delay: delay + Math.random() * spread,
        ease: "power2.inOut", onUpdate: () => setDrip(d, o.k),
      });
    });
  };

  // Where paint gathers on the tag's lower edges, in the logo's own pixels (1408 × 606): x, y, width.
  const TAG_DRIPS = [[55, 465, 22], [222, 571, 22], [393, 420, 18], [495, 594, 22], [777, 552, 20], [805, 416, 16], [948, 581, 22], [1119, 566, 20], [1224, 564, 22], [1298, 580, 20]];
  const tagDrips = {};
  $$("[data-tag-drips]").forEach((svg) => {
    const kind = svg.dataset.tagDrips;
    const r = rng(kind === "hero" ? 41 : 43);
    const [min, max] = kind === "hero" ? [44, 128] : [20, 56];
    tagDrips[kind] = TAG_DRIPS.map(([x, y, w]) => makeDrip(svg, x, y - 16, w, min + r() * (max - min)));
    if (!motion) tagDrips[kind].forEach((d) => setDrip(d, 1));
  });

  const buildSectionDrips = (info) => {
    const { box, section } = info;
    const W = box.offsetWidth, H = box.offsetHeight || 200;
    if (!W) return;
    const pad = parseFloat(getComputedStyle(section).paddingTop) || 64;
    const max = info.max || Math.min(150, Math.max(56, pad * 0.85));
    const r = rng(info.seed);
    box.textContent = "";
    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "none", "aria-hidden": "true", focusable: "false", fill: info.color });
    // a ragged line of paint along the edge…
    let d = `M0 0H${W}`;
    for (let x = W; x >= -16; x -= 16) d += `L${Math.max(0, x)} ${(1 + r() * 4).toFixed(1)}`;
    svg.append(svgEl("path", { d: d + "Z" }));
    // …and the drips running off it
    const n = Math.max(4, Math.round(W / 120));
    info.drips = [];
    for (let i = 0; i < n; i++) {
      if (r() < 0.18) continue;
      const x = (i + 0.15 + r() * 0.7) * (W / n), w = 5 + r() * 9;
      let len = max * (0.3 + r() * 0.7);
      if (r() < 0.3) len *= 0.35;
      info.drips.push(makeDrip(svg, x, 0, w, len));
    }
    box.append(svg);
    if (info.done || !motion) info.drips.forEach((dr) => setDrip(dr, 1));
    info.width = W;
  };
  const sectionDrips = $$(".drips[data-drips]").map((box) => {
    const section = box.parentElement;
    const prev = section.previousElementSibling;
    const info = {
      box, section, seed: Number(box.dataset.drips) || 1, max: Number(box.dataset.max) || 0, drips: [], done: false,
      color: prev ? getComputedStyle(prev).backgroundColor : "#0a0a0a",
    };
    buildSectionDrips(info);
    return info;
  });
  {
    let timer;
    window.addEventListener("resize", () => {
      clearTimeout(timer);
      timer = setTimeout(() => sectionDrips.forEach((i) => { if (i.box.offsetWidth !== i.width) buildSectionDrips(i); }), 250);
    });
  }

  /* ---------- Statement: words for the scroll reveal, with the sentence kept whole for screen readers ---------- */
  $$("[data-words]").forEach((el) => {
    const text = el.textContent.trim().replace(/\s+/g, " ");
    el.textContent = "";
    const whole = document.createElement("span");
    whole.className = "visually-hidden";
    whole.textContent = text;
    const shown = document.createElement("span");
    shown.setAttribute("aria-hidden", "true");
    text.split(" ").forEach((w, i) => {
      if (i) shown.append(" ");
      const s = document.createElement("span");
      s.className = "w";
      s.textContent = w;
      shown.append(s);
    });
    el.append(whole, shown);
  });

  /* ---------- Signup form: FormSubmit emails each sign-up to the owner ---------- */
  // Same setup as the old coming-soon page. FormSubmit emails an "Activate Form" link
  // on the first sign-up; nothing is delivered until it's clicked. To keep the address
  // out of the page, swap it for the random code FormSubmit gives you after activating.
  const SIGNUP_ENDPOINT = "https://formsubmit.co/ajax/manuelquesada2010@hotmail.com";
  const form = $("[data-signup]");
  const input = $("input[type=email]", form), btn = $("button", form), msg = $(".signup__msg", form), honey = $("[name=_honey]", form);
  const btnLabel = btn.textContent;
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (btn.disabled) return;
    const ok = input.checkValidity();
    input.setAttribute("aria-invalid", String(!ok));
    if (!ok) { msg.textContent = "✕ Please enter a valid email address."; input.focus(); return; }
    const done = "✓ You're on the list. See you at the drop.";
    if (honey.value) { msg.textContent = done; return; } // only bots fill the hidden field
    btn.disabled = true; btn.textContent = "Saving…"; msg.textContent = "";
    try {
      const r = await fetch(SIGNUP_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          email: input.value.trim().toLowerCase(),
          _subject: "New 4STRO sign-up", _template: "table", _captcha: "false",
          signed_up: new Date().toLocaleString("en-GB", { timeZone: "Europe/Madrid" }),
          page: location.href,
        }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || String(j.success) !== "true") throw new Error(j.message || "HTTP " + r.status);
      input.value = "";
      msg.textContent = done;
    } catch (err) {
      const m = String((err && err.message) || err);
      if (/activat/i.test(m)) msg.textContent = "Almost ready: sign-ups open very soon. Please try again later.";
      else { msg.textContent = "✕ Couldn't save your email. Please try again."; console.warn("Sign-up failed:", m); }
    } finally {
      btn.disabled = false; btn.textContent = btnLabel;
    }
  });

  /* ---------- Turn the goggle: drag, arrow keys, buttons or the ticks ---------- */
  const spin = $(".spin");
  const frames = $$(".spin__frame", spin);
  const ticks = $$("[data-tick]");
  const spinName = $("[data-spin-name]"), spinCount = $("[data-spin-count]");
  let frame = 0;
  const show = (i) => {
    frame = (i + frames.length) % frames.length;
    frames.forEach((f, k) => f.classList.toggle("is-active", k === frame));
    ticks.forEach((t, k) => t.classList.toggle("is-on", k === frame));
    const name = frames[frame].dataset.name;
    spin.setAttribute("aria-valuenow", String(frame + 1));
    spin.setAttribute("aria-valuetext", name);
    spinName.textContent = name;
    spinCount.textContent = `${frame + 1} / ${frames.length}`;
  };
  const touched = () => spin.classList.add("is-touched");
  show(0);
  $$(".product [data-step]").forEach((b) => b.addEventListener("click", () => { show(frame + Number(b.dataset.step)); touched(); }));
  ticks.forEach((t) => t.addEventListener("click", () => { show(Number(t.dataset.tick)); touched(); }));
  spin.addEventListener("keydown", (e) => {
    const k = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (k) show(frame + k);
    else if (e.key === "Home") show(0);
    else if (e.key === "End") show(frames.length - 1);
    else return;
    e.preventDefault();
    touched();
  });
  {
    let startX = null, startFrame = 0;
    spin.addEventListener("pointerdown", (e) => { startX = e.clientX; startFrame = frame; spin.setPointerCapture(e.pointerId); touched(); });
    spin.addEventListener("pointermove", (e) => {
      if (startX === null) return;
      const step = Math.round((startX - e.clientX) / 60);
      if ((startFrame + step - frame) % frames.length !== 0) show(startFrame + step);
    });
    const end = () => { startX = null; };
    spin.addEventListener("pointerup", end);
    spin.addEventListener("pointercancel", end);
  }

  /* ---------- Stickers: drag them around, or shuffle the wall (works with motion off too) ---------- */
  const stickers = $$(".sticker");
  const wall = $(".stickers__wall");
  let stickerZ = 10;
  if (window.gsap && window.Draggable) {
    gsap.registerPlugin(Draggable);
    if (window.InertiaPlugin) gsap.registerPlugin(InertiaPlugin);
    Draggable.create(stickers, {
      bounds: wall,
      inertia: motion && !!window.InertiaPlugin,
      edgeResistance: 0.8,
      onPress() { this.target.style.zIndex = ++stickerZ; this.target.classList.add("is-lifted"); if (motion) gsap.to(this.target, { scale: 1.08, duration: 0.2 }); },
      onRelease() { this.target.classList.remove("is-lifted"); if (motion) gsap.to(this.target, { scale: 1, duration: 0.35, ease: "back.out(3)" }); },
    });
  }
  const shuffleBtn = $("[data-shuffle]");
  if (window.gsap) {
    shuffleBtn.addEventListener("click", () => {
      // one sticker per cell of a 3 × 3 grid, jittered, so they spread out instead of piling up
      const ww = wall.clientWidth, wh = wall.clientHeight;
      const cells = gsap.utils.shuffle([...Array(9).keys()]);
      stickers.forEach((s, i) => {
        const cell = cells[i % 9], w = s.offsetWidth, h = s.offsetHeight;
        const cx = ((cell % 3) + 0.5 + (Math.random() - 0.5) * 0.5) * (ww / 3);
        const cy = (Math.floor(cell / 3) + 0.5 + (Math.random() - 0.5) * 0.5) * (wh / 3);
        // keep the whole tilted sticker on the wall: the box of a rotated sticker is wider and taller
        const rotation = gsap.utils.random(-14, 14), a = (rotation * Math.PI) / 180;
        const cos = Math.abs(Math.cos(a)), sin = Math.abs(Math.sin(a));
        const padX = (w * cos + h * sin - w) / 2, padY = (w * sin + h * cos - h) / 2;
        const fit = (v, lo, hi) => (hi < lo ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));
        const vars = {
          x: fit(cx - w / 2, padX, ww - w - padX) - s.offsetLeft,
          y: fit(cy - h / 2, padY, wh - h - padY) - s.offsetTop,
          rotation,
        };
        s.style.zIndex = ++stickerZ;
        const sync = () => { const d = window.Draggable && Draggable.get(s); if (d) d.update(); };
        if (motion) gsap.to(s, { ...vars, duration: 0.75, ease: "back.out(1.3)", delay: i * 0.03, onComplete: sync });
        else { gsap.set(s, vars); sync(); }
      });
    });
  } else {
    shuffleBtn.hidden = true;
  }

  /* ---------- Every angle: swipe carousel (phones, tablets, still page) or pinned track (desktop, motion) ---------- */
  const angles = $(".angles"), track = $(".angles__track", angles), angleItems = $$(".angle", track);
  const angleCount = $("[data-angle-count]"), angleBar = $("[data-angle-bar]");
  const [anglePrev, angleNext] = $$("[data-angle-step]", angles);
  let angleST = null; // set while the desktop track is pinned
  const setAngleProgress = (p) => {
    p = Math.min(1, Math.max(0, p));
    const n = angleItems.length, i = Math.round(p * (n - 1));
    angleCount.textContent = String(i + 1).padStart(2, "0");
    angleBar.style.setProperty("--p", (1 + p * (n - 1)) / n);
    anglePrev.disabled = p < 0.01;
    angleNext.disabled = p > 0.99;
  };
  const carouselProgress = () => {
    const max = track.scrollWidth - track.clientWidth;
    return max > 0 ? track.scrollLeft / max : 0;
  };
  track.addEventListener("scroll", () => { if (!angleST) setAngleProgress(carouselProgress()); }, { passive: true });
  [anglePrev, angleNext].forEach((b) => b.addEventListener("click", () => {
    const dir = Number(b.dataset.angleStep);
    const n = angleItems.length;
    if (angleST && lenis) {
      const i = Math.min(n - 1, Math.max(0, Math.round(angleST.progress * (n - 1)) + dir));
      lenis.scrollTo(angleST.start + (i / (n - 1)) * (angleST.end - angleST.start), { duration: 0.9 });
    } else {
      const step = angleItems[1].offsetLeft - angleItems[0].offsetLeft;
      track.scrollBy({ left: dir * step, behavior: motion ? "smooth" : "auto" });
    }
  }));
  track.tabIndex = 0; // swipe area: arrow keys scroll it
  setAngleProgress(0);

  /* ---------- Full-screen menu (phones) ---------- */
  const menu = $("#menu"), menuBtn = $(".nav__menu");
  const canDialog = typeof menu.showModal === "function";
  let menuAnim = null;
  const openMenu = () => {
    if (menu.open) return;
    if (canDialog) menu.showModal(); else menu.setAttribute("open", "");
    menuBtn.setAttribute("aria-expanded", "true");
    if (lenis) lenis.stop();
    if (motion) {
      if (menuAnim) menuAnim.kill();
      menuAnim = gsap.timeline()
        .fromTo(menu, { clipPath: "circle(0% at 100% 0%)" }, { clipPath: "circle(150% at 100% 0%)", duration: 0.7, ease: "power3.inOut" })
        .fromTo($$(".menu__links li, .menu__cta", menu), { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: 0.6, stagger: 0.06, ease: "power3.out" }, 0.2);
    }
  };
  const afterMenuClosed = () => {
    menuBtn.setAttribute("aria-expanded", "false");
    if (lenis) lenis.start();
    if (window.gsap) gsap.set(menu, { clearProps: "clipPath" });
  };
  const closeMenu = (after) => {
    if (!menu.open) { if (after) after(); return; }
    const done = () => {
      if (canDialog) menu.close(); else menu.removeAttribute("open");
      afterMenuClosed();
      menuBtn.focus({ preventScroll: true });
      if (after) after();
    };
    if (motion) {
      if (menuAnim) menuAnim.kill();
      menuAnim = gsap.to(menu, { clipPath: "circle(0% at 100% 0%)", duration: 0.45, ease: "power3.in", onComplete: done });
    } else done();
  };
  menuBtn.addEventListener("click", openMenu);
  $("[data-menu-close]", menu).addEventListener("click", () => closeMenu());
  menu.addEventListener("cancel", (e) => { e.preventDefault(); closeMenu(); });
  menu.addEventListener("close", afterMenuClosed);
  window.matchMedia("(min-width: 761px)").addEventListener("change", (e) => { if (e.matches && menu.open) closeMenu(); });

  /* ---------- In-page links: smooth scroll with Lenis, then move focus to the section ---------- */
  const goTo = (id) => {
    const target = document.getElementById(id);
    if (!target) return;
    const focusIt = () => target.focus({ preventScroll: true });
    if (!lenis) { target.scrollIntoView(); focusIt(); return; }
    let y;
    if (id === "top" || id === "main") y = 0;
    else if (id === "lens" && heroST) y = heroST.start + 0.9 * (heroST.end - heroST.start);
    else y = target.getBoundingClientRect().top + window.scrollY + (id === "faq" ? -96 : 0);
    const dist = Math.abs(y - window.scrollY);
    lenis.scrollTo(y, { duration: Math.min(2.4, 0.9 + dist / 4000), onComplete: focusIt });
  };
  document.addEventListener("click", (e) => {
    const a = e.target.closest && e.target.closest('a[href^="#"]');
    if (!a) return;
    const id = a.getAttribute("href").slice(1);
    if (!id || !document.getElementById(id)) return;
    const inMenu = !!a.closest(".menu");
    if (!lenis && !inMenu) return; // still page: the browser jumps there itself
    e.preventDefault();
    if (inMenu) closeMenu(() => goTo(id));
    else goTo(id);
  });

  /* ---------- Nav: solid once scrolled, light over dark sections, progress line, current section ---------- */
  const lensEl = $(".lens");
  const darkSections = $$(".theme-dark").filter((s) => !s.closest("dialog"));
  const spyLinks = $$(".nav__links a, .menu__links a");
  const spyRanges = [
    ["lens", lensEl, $(".band")],
    ["build", $("#build"), $(".clear")],
    ["angles", $("#angles"), $(".stickers")],
    ["goggle", $("#goggle"), $(".band--outline")],
    ["faq", $("#faq"), null],
  ];
  let currentSpy;
  const updateSpy = () => {
    const mid = window.innerHeight * 0.5;
    const passed = (el) => el.getBoundingClientRect().top <= mid;
    let id = null;
    for (const [key, start, end] of spyRanges) {
      const began = key === "lens" && heroST ? heroST.progress >= 0.45 : passed(start);
      if (began && !(end && passed(end))) id = key;
    }
    if (id === currentSpy) return;
    currentSpy = id;
    spyLinks.forEach((a) => {
      if (id && a.getAttribute("href") === "#" + id) a.setAttribute("aria-current", "true");
      else a.removeAttribute("aria-current");
    });
  };
  const updateNav = () => {
    const y = window.scrollY;
    nav.classList.toggle("is-scrolled", y > 8);
    const mid = nav.offsetHeight / 2;
    const under = (s) => { const r = s.getBoundingClientRect(); return r.top <= mid && r.bottom >= mid; };
    const dark = darkSections.some((s) => under(s) && (s !== lensEl || !motion || parseFloat(getComputedStyle(s).opacity) > 0.5));
    nav.classList.toggle("is-dark", dark);
    const max = root.scrollHeight - window.innerHeight;
    nav.style.setProperty("--p", max > 0 ? Math.min(1, y / max).toFixed(4) : 0);
    updateSpy();
  };

  /* ---------- Inside the lens: a white line spray-painted down the slope ---------- */
  const SkiLine = (() => {
    const canvas = $(".lens__line"), ctx = canvas.getContext("2d");
    let P = [], widths = [], dots = [], drips = [], W = 0, H = 0, progress = 0;
    const draw = (p) => {
      progress = p;
      if (!W || P.length < 2) return;
      ctx.clearRect(0, 0, W, H);
      const n = Math.floor(P.length * Math.min(1, Math.max(0, p)));
      if (n < 2) return;
      ctx.fillStyle = ctx.strokeStyle = "#fff";
      ctx.lineCap = ctx.lineJoin = "round";
      ctx.globalAlpha = 0.95;
      for (let i = 0; i < n - 1; i += 6) {
        const j = Math.min(n - 1, i + 6);
        ctx.lineWidth = widths[i];
        ctx.beginPath();
        ctx.moveTo(P[i][0], P[i][1]);
        for (let k = i + 1; k <= j; k++) ctx.lineTo(P[k][0], P[k][1]);
        ctx.stroke();
      }
      for (let i = 0; i < n; i++) {
        const [x, y] = P[i];
        for (const [ox, oy, sz, a] of dots[i]) { ctx.globalAlpha = a; ctx.fillRect(x + ox, y + oy, sz, sz); }
      }
      // paint running from the heavier spots
      ctx.globalAlpha = 0.9;
      for (const d of drips) {
        if (d.i >= n) continue;
        const k = Math.min(1, (n - d.i) / 90), [x, y] = P[d.i], w = widths[d.i] * 0.45, len = d.len * k;
        ctx.fillRect(x - w / 2, y, w, len);
        ctx.beginPath();
        ctx.arc(x, y + len, w * 0.75, 0, Math.PI * 2);
        ctx.fill();
      }
      // the can itself: fresh paint at the tip
      if (p < 1) {
        const [x, y] = P[n - 1], w = widths[n - 1];
        for (let k = 0; k < 24; k++) {
          const a = Math.random() * Math.PI * 2, d = Math.random() * Math.random() * w * 3;
          ctx.globalAlpha = 0.3 + Math.random() * 0.5;
          ctx.fillRect(x + Math.cos(a) * d, y + Math.sin(a) * d, 1.5, 1.5);
        }
      }
      ctx.globalAlpha = 1;
    };
    const build = () => {
      W = canvas.offsetWidth;
      H = canvas.offsetHeight;
      if (!W || !H) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // The ridges' viewBox is 1600 × 900, "xMidYMax slice": map those units to pixels.
      const s = Math.max(W / 1600, H / 900), ox = (W - 1600 * s) / 2, oy = H - 900 * s;
      // S-turns from the near peak down its left flank, widening as they come closer
      const x0 = 972, y0 = 614, x1 = 360, y1 = 940;
      const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy), nx = -dy / L, ny = dx / L;
      const raw = [];
      for (let t = 0; t <= 1.0001; t += 0.0025) {
        const amp = 6 + 62 * t * t, turn = Math.sin(t * Math.PI * 2 * 3.25);
        raw.push([ox + (x0 + dx * t + nx * turn * amp) * s, oy + (y0 + dy * t + ny * turn * amp) * s]);
      }
      P = [];
      for (let i = 0; i < raw.length - 1; i++) {
        const [ax, ay] = raw[i], [bx, by] = raw[i + 1];
        const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 2));
        for (let k = 0; k < n; k++) P.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]);
      }
      const r = rng(29), g = () => (r() + r() + r() - 1.5) / 1.5;
      const w0 = Math.max(3, 7 * s);
      widths = P.map((_, i) => w0 * (0.4 + i / P.length));
      dots = P.map((_, i) => [0, 1, 2].map(() => [g() * widths[i] * 1.4, g() * widths[i] * 1.4, 0.8 + r() * 1.4, 0.12 + r() * 0.45]));
      drips = [0.22, 0.47, 0.71, 0.93].map((f) => ({ i: Math.floor(f * P.length), len: (10 + r() * 22) * Math.max(0.6, s) }));
      draw(progress);
    };
    new ResizeObserver(build).observe(canvas);
    return { build, draw };
  })();

  /* ---------- Build: marker notes on the photo, following the spec rows ---------- */
  const anno = $(".anno"), specsEl = $(".specs"), specRows = $$(".spec", specsEl);
  const callouts = $$("[data-c]", anno);
  const focusCallouts = (row) => {
    const keys = row ? row.dataset.c.split(" ") : null;
    anno.classList.toggle("is-focus", !!keys);
    specsEl.classList.toggle("is-focus", !!keys);
    specRows.forEach((r) => r.classList.toggle("is-on", r === row));
    callouts.forEach((c) => {
      const on = !!keys && keys.includes(c.dataset.c);
      if (on && motion && !c.classList.contains("is-on") && c.tagName.toLowerCase() === "g") {
        gsap.fromTo($$("path", c), { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.5, stagger: 0.12, ease: "power2.out" });
      }
      c.classList.toggle("is-on", on);
    });
  };

  /* ---------- Clear view: wipe the fog off the lens (mouse, finger or the button) ---------- */
  {
    const box = $(".clear__goggle"), canvas = $(".clear__fog", box), ctx = canvas.getContext("2d");
    const btn = $("[data-fog]"), status = $("[data-fog-status]"), line = $(".clear__line", box);
    const lensPath = new Path2D($("#clear-lens path").getAttribute("d"));
    const VW = 1675, VH = 810, CELL = 25, BRUSH = 66; // in the sticker's own pixels
    // a coarse grid over the lens, to tell how much of it has been wiped
    const cols = Math.ceil(VW / CELL), rows = Math.ceil(VH / CELL);
    const isLens = new Uint8Array(cols * rows), wiped = new Uint8Array(cols * rows);
    let lensCells = 0;
    {
      const probe = document.createElement("canvas").getContext("2d");
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        if (probe.isPointInPath(lensPath, (c + 0.5) * CELL, (r + 0.5) * CELL)) { isLens[r * cols + c] = 1; lensCells++; }
      }
    }
    let foggy = true, painted = false, wipedCells = 0, scale = 1, last = null, paintedW = 0;
    const paint = () => {
      const w = box.clientWidth;
      if (!w) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(box.clientHeight * dpr);
      scale = canvas.width / VW;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.save();
      ctx.clip(lensPath);
      const g = ctx.createLinearGradient(0, 40, 0, 780);
      g.addColorStop(0, "rgba(238,240,241,.94)");
      g.addColorStop(1, "rgba(204,208,211,.96)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, VW, VH);
      // condensation: lots of small drops, each with a dark rim and a bright spot
      const r = rng(61);
      for (let i = 0; i < 1100; i++) {
        const x = 210 + r() * 1260, y = 45 + r() * 720, rad = r() < 0.08 ? 3.5 + r() * 5 : 0.8 + r() * 2.2;
        ctx.globalAlpha = 0.3 + r() * 0.4;
        ctx.fillStyle = "#979ca1";
        ctx.beginPath();
        ctx.arc(x, y + rad * 0.25, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.arc(x - rad * 0.3, y - rad * 0.3, rad * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      // a note written in the fog with a finger
      ctx.globalCompositeOperation = "destination-out";
      ctx.globalAlpha = 0.9;
      ctx.font = '400 128px "Permanent Marker", cursive';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.save();
      ctx.translate(833, 405);
      ctx.rotate(-0.07);
      ctx.fillText("wipe me", 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 0.55;
      ctx.strokeStyle = "#7d8287";
      ctx.lineWidth = 5;
      ctx.lineJoin = "round";
      ctx.strokeText("wipe me", 0, 0);
      ctx.restore();
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
      wiped.fill(0);
      wipedCells = 0;
      painted = true;
      paintedW = w;
    };
    const dab = (x, y) => {
      const g = ctx.createRadialGradient(x, y, BRUSH * 0.3, x, y, BRUSH);
      g.addColorStop(0, "rgba(0,0,0,1)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, BRUSH, 0, Math.PI * 2);
      ctx.fill();
      const R = BRUSH * 0.7;
      const c0 = Math.max(0, Math.floor((x - R) / CELL)), c1 = Math.min(cols - 1, Math.floor((x + R) / CELL));
      const r0 = Math.max(0, Math.floor((y - R) / CELL)), r1 = Math.min(rows - 1, Math.floor((y + R) / CELL));
      for (let rr = r0; rr <= r1; rr++) for (let cc = c0; cc <= c1; cc++) {
        const i = rr * cols + cc;
        if (isLens[i] && !wiped[i] && Math.hypot((cc + 0.5) * CELL - x, (rr + 0.5) * CELL - y) <= R) { wiped[i] = 1; wipedCells++; }
      }
    };
    const clearFog = (instant) => {
      if (!foggy) return;
      foggy = false;
      btn.textContent = "Fog it up again";
      status.textContent = "Lens cleared: snowy peaks, pine trees and a ski line down the slope.";
      if (motion && !instant) {
        gsap.to(canvas, { opacity: 0, duration: 0.9, ease: "power2.out" });
        gsap.fromTo(line, { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 1.5, ease: "power2.inOut", delay: 0.35 });
      } else {
        canvas.style.opacity = "0";
        line.style.strokeDashoffset = "0";
      }
    };
    // once a good part of the lens is wiped, the rest clears by itself
    const wipe = (x0, y0, x1, y1) => {
      if (!foggy || !painted) return;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.globalCompositeOperation = "destination-out";
      const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (BRUSH * 0.25)));
      for (let k = 1; k <= n; k++) dab(x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n);
      ctx.globalCompositeOperation = "source-over";
      if (wipedCells / lensCells > 0.42) clearFog();
    };
    const fogUp = () => {
      if (motion) gsap.killTweensOf([canvas, line]);
      foggy = true;
      paint();
      line.style.strokeDashoffset = "1";
      if (motion) gsap.fromTo(canvas, { opacity: 0 }, { opacity: 1, duration: 0.6, ease: "power2.out" });
      else canvas.style.opacity = "1";
      btn.textContent = "Clear the fog";
      status.textContent = "Lens fogged up.";
    };
    // the button wipes it in one zigzag
    const ZIG = [[260, 230], [470, 650], [640, 170], [800, 560], [980, 150], [1150, 640], [1300, 200], [1420, 520]];
    const autoWipe = () => {
      if (!motion) { clearFog(true); return; }
      const o = { t: 0 }, segs = ZIG.length - 1;
      let prev = ZIG[0];
      gsap.to(o, {
        t: 1, duration: 1.1, ease: "power1.inOut",
        onUpdate: () => {
          const f = o.t * segs, i = Math.min(segs - 1, Math.floor(f)), k = f - i;
          const pt = [ZIG[i][0] + (ZIG[i + 1][0] - ZIG[i][0]) * k, ZIG[i][1] + (ZIG[i + 1][1] - ZIG[i][1]) * k];
          wipe(prev[0], prev[1], pt[0], pt[1]);
          prev = pt;
        },
        onComplete: () => clearFog(),
      });
    };
    btn.hidden = false;
    btn.addEventListener("click", () => (foggy ? autoWipe() : fogUp()));
    // the mouse wipes as it moves; a finger or a pen while it touches
    const at = (e) => {
      const b = canvas.getBoundingClientRect();
      return { x: ((e.clientX - b.left) / b.width) * VW, y: ((e.clientY - b.top) / b.height) * VH, id: e.pointerId };
    };
    const move = (e) => {
      if (!e.isPrimary) return;
      const pt = at(e);
      if (last && last.id === pt.id) wipe(last.x, last.y, pt.x, pt.y);
      else wipe(pt.x, pt.y, pt.x, pt.y);
      last = pt;
    };
    canvas.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse" || e.buttons || e.pressure) move(e); });
    canvas.addEventListener("pointerdown", move);
    ["pointerup", "pointerleave", "pointercancel"].forEach((t) => canvas.addEventListener(t, () => { last = null; }));
    // the ski line is drawn once the lens is clear
    line.style.strokeDashoffset = "1";
    // paint the fog when the section gets near, once the marker font is ready
    new IntersectionObserver((entries, io) => {
      if (!entries[0].isIntersecting) return;
      io.disconnect();
      const go = () => { if (!painted) paint(); };
      setTimeout(go, 1500);
      if (document.fonts) document.fonts.load('128px "Permanent Marker"').then(go, go);
      else go();
    }, { rootMargin: "150% 0px" }).observe(box);
    new ResizeObserver(() => {
      if (painted && foggy && Math.abs(box.clientWidth - paintedW) > 1) paint();
    }).observe(box);
  }

  /* =============================== Still page =============================== */
  if (!motion) {
    SkiLine.draw(1);
    window.addEventListener("scroll", updateNav, { passive: true });
    window.addEventListener("resize", updateNav);
    updateNav();
    return;
  }

  /* ======================= Motion from here on ======================= */
  gsap.registerPlugin(ScrollTrigger);
  ScrollTrigger.config({ ignoreMobileResize: true });

  // Lenis smooth scroll, driven by GSAP's ticker.
  lenis = new Lenis({ lerp: 0.1 });
  lenis.on("scroll", () => { ScrollTrigger.update(); updateNav(); });
  gsap.ticker.add((t) => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
  const velocity = () => lenis.velocity || 0;

  // Spray-on reveal for the graffiti logo: a left-to-right wipe that comes into focus.
  const spray = (el, vars = {}, blur = 8) => gsap.fromTo(el,
    { clipPath: "inset(-10% 100% -10% 0%)", filter: `blur(${blur}px)` },
    { clipPath: "inset(-10% 0% -10% 0%)", filter: "blur(0px)", duration: 1.1, ease: "power2.inOut", ...vars });

  /* ---------- Hero plays in: tag sprays on and drips, the goggle sticker slaps on ---------- */
  const heroIn = () => gsap.timeline({ defaults: { ease: "power3.out" } })
    .add(spray(".hero__tag .tag", { clearProps: "filter" }, 6), 0)
    .add(() => runDrips(tagDrips.hero, { spread: 1.2, dur: [1.4, 2.8] }), 0.85)
    .fromTo(".hero__sticker", { opacity: 0, scale: 1.2, rotation: -6, y: -30 }, { opacity: 1, scale: 1, rotation: 0, y: 0, duration: 0.9, ease: "back.out(1.6)" }, 0.4)
    .fromTo(".hero__model", { opacity: 0, scale: 2.4, rotation: -18 }, { opacity: 1, scale: 1, rotation: 7, duration: 0.5, ease: "back.out(2.2)" }, 1.15)
    .fromTo(".hero__bar > *", { opacity: 0, y: 28 }, { opacity: 1, y: 0, duration: 0.9, stagger: 0.1 }, 0.7);

  /* ---------- 0 · Tag intro (first visit) ---------- */
  const intro = $("#intro");
  if (root.classList.contains("has-intro")) {
    lenis.stop();
    intro.style.animation = "none";
    const finish = () => {
      try { localStorage.setItem("4stro-intro", "1"); } catch (e) {}
      root.classList.remove("has-intro");
      lenis.start();
      heroIn();
    };
    const tl = gsap.timeline({ onComplete: finish })
      .add(spray(".intro__tag", { duration: 1 }))
      .to(".intro__tag", { scale: 1.06, duration: 0.5, ease: "power1.inOut" }, "+=0.15")
      .to(".intro__tag", { opacity: 0, scale: 0.92, duration: 0.35, ease: "power2.in" })
      .to(".intro__half--top", { yPercent: -100, duration: 0.8, ease: "power4.inOut" }, "-=0.1")
      .to(".intro__half--bottom", { yPercent: 100, duration: 0.8, ease: "power4.inOut" }, "<")
      .to(".intro__skip", { opacity: 0, duration: 0.2 }, "<");
    const skip = () => tl.progress(1);
    $(".intro__skip").addEventListener("click", skip);
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && root.classList.contains("has-intro")) skip(); });
  } else {
    heroIn();
  }

  /* ---------- 1 · One shot: fly into the lens, mountains rise, the line gets painted ---------- */
  const heroPin = $(".hero__pin"), gWrap = $(".hero__goggles"), tagEl = $(".hero__tag"), heroBar = $(".hero__bar");
  const heroSticker = $(".hero__sticker"), heroMirror = $(".hero__mirror");
  const offsetIn = (el, ancestor) => {
    let x = 0, y = 0;
    for (let n = el; n && n !== ancestor; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
    return { x, y };
  };
  // Centre of the lens (in the sticker's own pixels: 834, 439 of 1675 × 810)
  const lensCentre = () => {
    const o = offsetIn(gWrap, heroPin);
    return { x: o.x + gWrap.offsetWidth * 0.498, y: o.y + gWrap.offsetHeight * 0.542 };
  };
  // Scale at which the solid black of the lens (about ±340 × ±150 px of the sticker) fills the screen
  const zoomScale = () => {
    const f = gWrap.offsetWidth / 1675;
    return Math.max(window.innerWidth / (2 * 340 * f), window.innerHeight / (2 * 150 * f)) * 1.12;
  };
  const lineState = { p: 0 };
  heroTl = gsap.timeline({
    defaults: { ease: "none" },
    scrollTrigger: {
      trigger: ".hero", start: "top top", pin: true, scrub: 0.6, anticipatePin: 1, invalidateOnRefresh: true,
      end: () => "+=" + Math.round(window.innerHeight * (window.innerWidth < 760 ? 2.2 : 2.6)),
    },
  })
    .to(heroBar, { opacity: 0, y: 40, duration: 0.14 }, 0)
    .to(heroMirror, { autoAlpha: 0, duration: 0.3 }, 0.04)
    .fromTo(gWrap, { x: 0, y: 0, scale: 1 }, {
      x: () => window.innerWidth / 2 - lensCentre().x,
      y: () => window.innerHeight / 2 - lensCentre().y,
      scale: zoomScale, ease: "power2.in", duration: 1,
    }, 0)
    .to(tagEl, { scale: 1.25, opacity: 0, y: () => (window.innerHeight / 2 - lensCentre().y) * 0.5, ease: "power1.in", duration: 0.55 }, 0)
    .to(lensEl, { opacity: 1, duration: 0.25 }, 0.75)
    .fromTo(".lens__inner", { opacity: 0, y: 48 }, { opacity: 1, y: 0, ease: "power2.out", duration: 0.25 }, 1)
    .add(spray(".lens__mark", { duration: 0.3 }), 1)
    .fromTo(".lens__ridges .ridge, .lens__ridges .ridge__crest", { y: 70, opacity: 0 }, { y: 0, opacity: 1, ease: "power2.out", duration: 0.4, stagger: 0.08 }, 1.05)
    .to(lineState, { p: 1, duration: 0.7, onUpdate: () => SkiLine.draw(lineState.p) }, 1.25)
    .to({}, { duration: 0.15 });
  heroST = heroTl.scrollTrigger;
  heroST.vars.onUpdate = updateNav;

  /* ---------- Hero sticker: a glint runs across the mirror lens; the goggle turns toward the mouse ---------- */
  {
    const glint = $(".hero__glint", heroMirror), reflect = $(".hero__reflect", heroMirror);
    const shine = gsap.fromTo(glint, { x: -120 }, { x: 1900, duration: 1.5, ease: "power2.inOut", repeat: -1, repeatDelay: 3.4, delay: 1.8, paused: true });
    new IntersectionObserver(([e]) => (e.isIntersecting ? shine.play() : shine.pause())).observe(heroPin);
    if (finePointer) {
      gsap.set(heroSticker, { transformPerspective: 900 });
      const tilt = { x: 0, y: 0 };
      const apply = () => {
        const k = Math.max(0, 1 - heroTl.time() * 5); // flat again once the zoom gets going
        gsap.set(heroSticker, { rotationY: tilt.x * k, rotationX: tilt.y * k });
        gsap.set(reflect, { x: -tilt.x * 4, y: tilt.y * 2 }); // the reflection slides the other way
      };
      const to = (x, y, d) => gsap.to(tilt, { x, y, duration: d, ease: "power3.out", overwrite: true, onUpdate: apply });
      heroPin.addEventListener("pointermove", (e) => {
        if (e.pointerType !== "mouse") return;
        to((e.clientX / window.innerWidth - 0.5) * 14, (0.5 - e.clientY / window.innerHeight) * 10, 0.9);
      });
      heroPin.addEventListener("pointerleave", () => to(0, 0, 1.2));
      heroTl.eventCallback("onUpdate", apply);
    }
  }

  /* ---------- Snow: a 3D field you fall through. Pushing into the lens streaks it past you ---------- */
  {
    const canvas = $(".snow"), ctx = canvas.getContext("2d");
    const NEAR = 0.22, FAR = 4;
    let W = 0, H = 0, F = 1, flakes = [], running = false, last = 0, t = 0, push = 0, lastZoom = 0, cx = 0, cy = 0;
    const sprite = (soft) => {
      const s = 64, c = document.createElement("canvas");
      c.width = c.height = s;
      const g = c.getContext("2d"), grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      const stops = soft
        ? [[0, "rgba(255,255,255,.8)"], [0.4, "rgba(255,255,255,.45)"], [0.75, "rgba(200,200,200,.12)"], [1, "rgba(200,200,200,0)"]]
        : [[0, "rgba(255,255,255,1)"], [0.45, "rgba(255,255,255,.95)"], [0.7, "rgba(160,160,160,.3)"], [1, "rgba(160,160,160,0)"]];
      stops.forEach(([o, col]) => grd.addColorStop(o, col));
      g.fillStyle = grd;
      g.fillRect(0, 0, s, s);
      return c;
    };
    const crisp = sprite(false), soft = sprite(true);
    const place = (f, z, sx, sy) => { f.z = z; f.x = ((sx - cx) / F) * z; f.y = ((sy - cy) / F) * z; f.px = null; };
    const size = () => {
      W = heroPin.offsetWidth;
      H = heroPin.offsetHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      F = Math.max(W, H) * 0.55;
      cx = W / 2;
      cy = H / 2;
      const n = Math.round(Math.min(260, Math.max(90, (W * H) / 6000)));
      flakes = Array.from({ length: n }, () => {
        const f = { v: 0.05 + Math.random() * 0.07, ph: Math.random() * 6.28 };
        place(f, NEAR + 0.1 + Math.random() * (FAR - NEAR - 0.1), Math.random() * W, Math.random() * H);
        return f;
      });
    };
    size();
    {
      let lastW = window.innerWidth, timer;
      window.addEventListener("resize", () => {
        clearTimeout(timer);
        timer = setTimeout(() => { if (window.innerWidth !== lastW || Math.abs(heroPin.offsetHeight - H) > 120) { lastW = window.innerWidth; size(); } }, 200);
      });
    }
    const zoomAmount = () => { const p = Math.min(1, Math.max(0, heroTl.time())); return p * p; };
    const tick = (now) => {
      if (!running) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      t += dt;
      const z = zoomAmount();
      push += (((z - lastZoom) / dt) * 6 - push) * 0.25;
      lastZoom = z;
      // the vanishing point is the centre of the lens
      const gr = gWrap.getBoundingClientRect(), cr = canvas.getBoundingClientRect();
      cx = gr.left - cr.left + gr.width * 0.498;
      cy = gr.top - cr.top + gr.height * 0.542;
      ctx.clearRect(0, 0, W, H);
      ctx.strokeStyle = "#fff";
      ctx.lineCap = "round";
      const pushing = Math.abs(push) > 0.3;
      for (const f of flakes) {
        f.y += f.v * dt;
        f.x += Math.sin(t * 0.7 + f.ph) * 0.01 * dt;
        f.z -= push * dt;
        if (f.z < NEAR) { place(f, FAR - Math.random() * 0.6, Math.random() * W, Math.random() * H); continue; }
        if (f.z > FAR) { place(f, NEAR + 0.05 + Math.random() * 0.4, Math.random() * W, Math.random() * H); continue; }
        const sx = cx + (f.x / f.z) * F, sy = cy + (f.y / f.z) * F;
        if (sx < -40 || sx > W + 40 || sy > H + 24) {
          if (pushing) place(f, FAR - Math.random() * 0.6, Math.random() * W, Math.random() * H);
          else if (sy > H + 24) place(f, f.z, Math.random() * W, -16);
          else place(f, f.z, sx < -40 ? W + 30 : -30, sy);
          continue;
        }
        const r = Math.min(16, (2.2 * F) / 800 / f.z);
        const near = f.z < 0.65;
        const fade = Math.min(1, (FAR - f.z) / 1.2) * (near ? 0.7 : 1);
        if (pushing && f.px !== null) {
          ctx.globalAlpha = fade * Math.min(0.85, Math.abs(push) / 3);
          ctx.lineWidth = Math.max(1, r * 0.8);
          ctx.beginPath();
          ctx.moveTo(f.px, f.py);
          ctx.lineTo(sx, sy);
          ctx.stroke();
        }
        ctx.globalAlpha = fade;
        const d = r * (near ? 3.2 : 2.2);
        ctx.drawImage(near ? soft : crisp, sx - d / 2, sy - d / 2, d, d);
        f.px = sx;
        f.py = sy;
      }
      ctx.globalAlpha = 1;
      requestAnimationFrame(tick);
    };
    new IntersectionObserver(([e]) => {
      running = e.isIntersecting;
      if (running) { last = performance.now(); requestAnimationFrame(tick); }
    }).observe(heroPin);
  }

  /* ---------- Light sweeping across the lens ---------- */
  $$(".glare-wrap").forEach((wrap) => {
    const glare = $(".glare", wrap);
    const state = { gx: 120 };
    const apply = () => glare.style.setProperty("--gx", state.gx + "%");
    const sweep = gsap.to(state, { gx: -20, duration: 1.6, ease: "power2.inOut", repeat: -1, repeatDelay: 3.2, onUpdate: apply, paused: true });
    ScrollTrigger.create({ trigger: wrap, start: "top bottom", end: "bottom top", onToggle: (s) => (s.isActive ? sweep.play() : sweep.pause()) });
    if (finePointer) {
      wrap.addEventListener("pointermove", (e) => {
        sweep.pause();
        const r = wrap.getBoundingClientRect();
        gsap.to(state, { gx: 120 - ((e.clientX - r.left) / r.width) * 140, duration: 0.4, ease: "power2.out", onUpdate: apply });
      });
      wrap.addEventListener("pointerleave", () => { state.gx = 120; apply(); sweep.restart(true); });
    }
  });

  /* ---------- Spray patterns: sprayed on left to right as each section arrives ---------- */
  sprayed.forEach((section) => {
    gsap.fromTo(sprayCanvas(section), { clipPath: "inset(0% 100% 0% 0%)" }, {
      clipPath: "inset(0% 0% 0% 0%)", ease: "none",
      scrollTrigger: { trigger: section, start: "top 90%", end: "top 10%", scrub: 0.8 },
    });
  });

  /* ---------- Drips run over each light/dark edge as it comes into view ---------- */
  sectionDrips.forEach((info) => {
    ScrollTrigger.create({
      trigger: info.section, start: "top 88%", once: true,
      onEnter: () => { info.done = true; runDrips(info.drips, { spread: 0.9 }); },
    });
  });

  /* ---------- Statement: outlined words fill in as you scroll ---------- */
  gsap.to(".statement__text .w", {
    "--f": 1, stagger: 0.08, ease: "none",
    scrollTrigger: { trigger: ".statement", start: "top 75%", end: "bottom 60%", scrub: true },
  });

  /* ---------- Headings spray on as they arrive ---------- */
  $$(".build__head .h1, .clear__head .h1, .angles__title .h1, .stickers__head .h1, .faq .h2").forEach((h) => {
    spray(h, { duration: 1, clearProps: "clipPath,filter", scrollTrigger: { trigger: h, start: "top 85%" } }, 10);
  });

  /* ---------- Marker scribbles draw themselves: a circle round the price, a line under "mark." ---------- */
  $$(".scribble").forEach((svg) => {
    gsap.fromTo($$("path", svg), { strokeDashoffset: 1 }, {
      strokeDashoffset: 0, duration: 0.7, stagger: 0.25, ease: "power2.inOut",
      delay: svg.classList.contains("scribble--circle") ? 0.7 : 1,
      scrollTrigger: { trigger: svg.parentElement, start: "top 80%" },
    });
  });

  /* ---------- Banners: always moving while on screen, faster and tilted with scroll speed ---------- */
  $$(".band").forEach((band) => {
    let visible = false;
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(band);
    $$(".band__row", band).forEach((row) => {
      const inner = $(".band__inner", row);
      inner.innerHTML += inner.innerHTML; // two copies for a seamless loop
      const dir = Number(row.dataset.dir) || 1;
      let x = 0, skew = 0;
      gsap.ticker.add(() => {
        if (!visible) return;
        const v = velocity();
        const half = inner.scrollWidth / 2;
        x -= (1 + Math.min(Math.abs(v) * 0.6, 30)) * dir;
        if (x <= -half) x += half;
        if (x > 0) x -= half;
        skew += (Math.max(-12, Math.min(12, v * -0.5)) - skew) * 0.12;
        inner.style.transform = `translate3d(${x}px,0,0)`;
        row.style.transform = `skewX(${skew}deg)`;
      });
    });
  });

  /* ---------- Build ---------- */
  gsap.from(".build__head > *", { y: 40, opacity: 0, duration: 1, stagger: 0.1, ease: "power3.out", scrollTrigger: { trigger: ".build__head", start: "top 80%" } });
  specRows.forEach((row) => gsap.from(row, { x: 48, opacity: 0, duration: 0.9, ease: "power3.out", clearProps: "opacity,transform", scrollTrigger: { trigger: row, start: "top 85%" } }));
  gsap.fromTo(anno, { scale: 1.08, rotate: -2 }, { scale: 1, rotate: 0, ease: "none", scrollTrigger: { trigger: ".build__grid", start: "top bottom", end: "bottom top", scrub: true } });
  gsap.timeline({ scrollTrigger: { trigger: ".build__media", start: "top 70%" } })
    .fromTo(".anno__lines path", { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.5, stagger: 0.06, ease: "power2.out" })
    .from(".anno__label", { opacity: 0, scale: 0.6, duration: 0.45, stagger: 0.08, ease: "back.out(2.5)", clearProps: "opacity,transform" }, 0.2);
  const mm = gsap.matchMedia();
  mm.add("(min-width: 861px)", () => {
    const rowTriggers = specRows.map((row) => ScrollTrigger.create({
      trigger: row, start: "top 58%", end: "bottom 58%",
      onToggle: () => {
        const active = rowTriggers.find((t) => t.isActive);
        focusCallouts(active ? active.trigger : null);
      },
    }));
    return () => focusCallouts(null);
  });

  /* ---------- Every angle: pinned sideways track on wide screens ---------- */
  mm.add("(min-width: 1024px)", () => {
    angles.classList.add("is-track");
    track.removeAttribute("tabindex");
    track.scrollLeft = 0;
    const dist = () => track.scrollWidth - window.innerWidth;
    const tween = gsap.to(track, {
      x: () => -dist(), ease: "none",
      scrollTrigger: {
        trigger: angles, start: "top top", end: () => "+=" + dist(), pin: true, scrub: 0.6, invalidateOnRefresh: true,
        onUpdate: (s) => setAngleProgress(s.progress),
      },
    });
    angleST = tween.scrollTrigger;
    setAngleProgress(0);
    return () => { angles.classList.remove("is-track"); angleST = null; track.tabIndex = 0; setAngleProgress(carouselProgress()); };
  });
  mm.add("(max-width: 1023px)", () => {
    gsap.from(angleItems, { x: 60, opacity: 0, duration: 0.9, stagger: 0.08, ease: "power3.out", clearProps: "opacity,transform", scrollTrigger: { trigger: track, start: "top 85%" } });
  });

  /* ---------- Sticker wall: slapped on as the section arrives ---------- */
  gsap.from(".stickers__head > *", { y: 32, opacity: 0, duration: 0.9, stagger: 0.08, ease: "power3.out", scrollTrigger: { trigger: ".stickers", start: "top 75%" } });
  gsap.from(stickers, {
    scale: 1.9, opacity: 0, rotation: () => gsap.utils.random(-25, 25), duration: 0.45, ease: "back.out(2.4)",
    stagger: { each: 0.09, from: "random" },
    scrollTrigger: { trigger: wall, start: "top 75%" },
  });

  /* ---------- The goggle: one quick turn as a hint the first time it's seen ---------- */
  ScrollTrigger.create({
    trigger: spin, start: "top 70%", once: true,
    onEnter: () => {
      const o = { f: 0 };
      gsap.to(o, { f: frames.length, duration: 1.4, ease: "power1.inOut", onUpdate: () => show(Math.floor(o.f) % frames.length), onComplete: () => show(0) });
    },
  });
  gsap.from(".product__info > *", { y: 24, opacity: 0, duration: 0.8, stagger: 0.07, ease: "power3.out", clearProps: "opacity,transform", scrollTrigger: { trigger: ".product", start: "top 65%" } });

  /* ---------- List ---------- */
  gsap.timeline({ scrollTrigger: { trigger: ".list", start: "top 70%" } })
    .add(spray(".list__mark", { duration: 0.7 }))
    .from(".list .display, .list__lede, .signup", { y: 32, opacity: 0, duration: 0.9, stagger: 0.1, ease: "power3.out" }, "-=0.3");

  /* ---------- First chair: the chairlift rides up the cable as you scroll, and swings ---------- */
  {
    const svg = $(".lift"), chair = $(".lift__chair", svg);
    const cableY = (x) => { const u = x / 1600; return 124 - 84 * u + 120 * u * (1 - u); };
    const ride = { p: 0 };
    gsap.to(ride, { p: 1, ease: "none", scrollTrigger: { trigger: ".list", start: "top bottom", end: "bottom top", scrub: 1 } });
    let visible = false, lastX = null, vx = 0, angle = 0, swing = 0;
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; lastX = null; vx = angle = swing = 0; }).observe(svg);
    gsap.ticker.add((time, deltaTime) => {
      if (!visible) return;
      // the viewBox is cropped at the sides on narrow screens: ride across the part that shows
      const w = svg.clientWidth, h = svg.clientHeight, s = Math.max(w / 1600, h / 300), half = w / s / 2;
      const a = 800 - half + 70, b = 800 + half - 70, x = a + (b - a) * ride.p;
      const dt = Math.min(0.05, Math.max(0.001, deltaTime / 1000));
      if (lastX !== null) {
        const pv = vx;
        vx += ((x - lastX) / dt - vx) * 0.3;
        const acc = Math.max(-4000, Math.min(4000, (vx - pv) / dt));
        // a pendulum: gravity pulls it straight, speeding up or slowing down swings it
        swing += (-40 * angle - 3 * swing + acc * 0.08) * dt;
        angle = Math.max(-22, Math.min(22, angle + swing * dt));
      }
      lastX = x;
      chair.setAttribute("transform", `translate(${x.toFixed(1)} ${cableY(x).toFixed(1)}) rotate(${angle.toFixed(2)}) scale(.78) translate(-70 -7)`);
    });
  }

  /* ---------- Footer tag sprays on, then drips ---------- */
  gsap.set(".footer__tag .tag", { clipPath: "inset(-10% 100% -10% 0%)" });
  ScrollTrigger.create({
    trigger: ".footer", start: "top 75%", once: true,
    onEnter: () => { spray(".footer__tag .tag", { duration: 1.3 }); runDrips(tagDrips.footer, { delay: 0.9, spread: 1, dur: [1, 2] }); },
  });

  /* ---------- Spray-can cursor on dark sections + click sparks (mouse only) ---------- */
  if (finePointer) {
    const c = $(".spray-cursor"), ctx = c.getContext("2d");
    const size = () => { c.width = window.innerWidth; c.height = window.innerHeight; };
    size();
    window.addEventListener("resize", size);
    let active = 0, last = null, running = false;
    const sparks = [];
    const loop = () => {
      ctx.globalCompositeOperation = "destination-out";
      ctx.fillStyle = "rgba(0,0,0,0.07)";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.globalCompositeOperation = "source-over";
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.t += 1 / 24;
        if (s.t >= 1) { sparks.splice(i, 1); continue; }
        ctx.strokeStyle = s.color;
        ctx.globalAlpha = 1 - s.t;
        ctx.lineWidth = 2;
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2, r0 = 8 + s.t * 26, r1 = r0 + 10 * (1 - s.t);
          ctx.beginPath();
          ctx.moveTo(s.x + Math.cos(a) * r0, s.y + Math.sin(a) * r0);
          ctx.lineTo(s.x + Math.cos(a) * r1, s.y + Math.sin(a) * r1);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }
      if (performance.now() - active < 2500 || sparks.length) requestAnimationFrame(loop);
      else { ctx.clearRect(0, 0, c.width, c.height); running = false; }
    };
    const wake = () => { active = performance.now(); if (!running) { running = true; requestAnimationFrame(loop); } };
    window.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse") return;
      const onDark = e.target.closest && e.target.closest(".theme-dark") && !e.target.closest(".sticker, a, button, input, summary, dialog, .clear__goggle");
      if (!onDark) { last = null; return; }
      const speed = last ? Math.hypot(e.clientX - last.x, e.clientY - last.y) : 0;
      last = { x: e.clientX, y: e.clientY };
      const n = Math.min(40, 6 + speed * 1.2), spread = 6 + Math.min(speed, 30) * 0.5;
      ctx.fillStyle = "#fff";
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, d = Math.random() * Math.random() * spread;
        ctx.globalAlpha = 0.25 + Math.random() * 0.5;
        const s = Math.random() < 0.85 ? 1.2 : 2.2;
        ctx.fillRect(e.clientX + Math.cos(a) * d, e.clientY + Math.sin(a) * d, s, s);
      }
      ctx.globalAlpha = 1;
      wake();
    });
    window.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "mouse" || (e.target.closest && e.target.closest(".sticker, .spin, dialog, .clear__goggle"))) return;
      const dark = e.target.closest && e.target.closest(".theme-dark");
      sparks.push({ x: e.clientX, y: e.clientY, t: 0, color: dark ? "#fff" : "#0a0a0a" });
      wake();
    });

    /* Magnetic buttons: they lean toward the pointer */
    $$(".btn").forEach((btn) => {
      const st = { x: 0, y: 0 };
      const apply = () => { btn.style.translate = `${st.x.toFixed(2)}px ${st.y.toFixed(2)}px`; };
      const qx = gsap.quickTo(st, "x", { duration: 0.45, ease: "power3.out", onUpdate: apply });
      const qy = gsap.quickTo(st, "y", { duration: 0.45, ease: "power3.out", onUpdate: apply });
      btn.addEventListener("pointermove", (e) => {
        if (e.pointerType !== "mouse") return;
        const r = btn.getBoundingClientRect();
        qx((e.clientX - (r.left + r.width / 2)) * 0.28);
        qy((e.clientY - (r.top + r.height / 2)) * 0.4);
      });
      btn.addEventListener("pointerleave", () => { qx(0); qy(0); });
    });
  }

  /* ---------- Keyboard users: keep the focused control in view ---------- */
  document.addEventListener("focusin", (e) => {
    const el = e.target;
    if (el.tabIndex < 0 || el.closest(".intro, dialog")) return;
    const r = el.getBoundingClientRect();
    if (r.height > window.innerHeight * 0.8) return;
    if (r.top < 80 || r.bottom > window.innerHeight) lenis.scrollTo(el, { offset: -window.innerHeight / 3, immediate: true });
  });

  updateNav();
  window.addEventListener("load", () => ScrollTrigger.refresh());
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => ScrollTrigger.refresh());
})();
