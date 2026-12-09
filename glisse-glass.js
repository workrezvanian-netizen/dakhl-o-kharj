/* =========================================================================
   glisse-glass.js — Authentic iOS 26 Liquid Glass Optical Engine
   Adapted directly from 0kzh/glisse (https://github.com/0kzh/glisse)
   - Snell's-law squircle bezel refraction (SVG feDisplacementMap + RGB dispersion)
   - Procedural DPR specular rim light maps (alongRimMap & rimMap)
   - Analytical damped harmonic spring physics (REST / DRAG)
   - iOS 26 TabBar press-and-drag lift-into-refractive-crystal-lens (RTL-safe)
   ========================================================================= */
(function () {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";
  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
  const erf = (x) => Math.tanh(1.7724538509 * x);

  const refractsBackdrop = () => /Chrom(?:e|ium)\//.test(navigator.userAgent);
  const boxUnits = () => /AppleWebKit\//.test(navigator.userAgent) && !refractsBackdrop();
  const prefersReducedMotion = () =>
    typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const prefersReducedTransparency = () =>
    typeof matchMedia === "function" &&
    matchMedia("(prefers-reduced-transparency: reduce), (prefers-contrast: more)").matches;

  /* ---------- SVG Filter Container ---------- */
  let svgRoot = null;
  function svgContainer() {
    if (svgRoot && svgRoot.isConnected) return svgRoot;
    svgRoot = document.createElementNS(SVG_NS, "svg");
    svgRoot.setAttribute("id", "glisse-svg-defs");
    svgRoot.setAttribute("aria-hidden", "true");
    svgRoot.style.cssText =
      "position:fixed;width:0;height:0;overflow:hidden;pointer-events:none;z-index:-1;";
    (document.body || document.documentElement).appendChild(svgRoot);
    return svgRoot;
  }

  function svgEl(tag, attrs) {
    const el = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      for (const k in attrs) el.setAttribute(k, String(attrs[k]));
    }
    return el;
  }

  /* ---------- Exact Glisse SDF & Snell's-Law Bezel Refraction LUT ---------- */
  const BEZEL = (function () {
    const samples = new Float32Array(256);
    let most = 0;
    for (let i = 0; i < samples.length; i++) {
      const t = Math.max(0.004, i / (samples.length - 1));
      const surface = Math.pow(1 - Math.pow(1 - t, 4), 0.25);
      const incident = Math.atan(Math.pow(1 - t, 3) / Math.pow(surface, 3));
      const refracted = Math.asin(Math.sin(incident) / 1.5);
      samples[i] = Math.tan(incident - refracted) * (0.6 + surface);
      if (samples[i] > most) most = samples[i];
    }
    for (let i = 0; i < samples.length; i++) samples[i] /= most || 1;
    return samples;
  })();

  function sampleBezel(t) {
    const at = clamp(t, 0, 1) * (BEZEL.length - 1);
    const lo = Math.floor(at);
    const a = BEZEL[lo];
    const b = BEZEL[Math.min(lo + 1, BEZEL.length - 1)];
    return a + (b - a) * (at - lo);
  }

  function edgeOf(x, y, hw, hh, r, out) {
    const qx = Math.abs(x) - hw + r;
    const qy = Math.abs(y) - hh + r;
    if (qx > 0 && qy > 0) {
      const len = Math.hypot(qx, qy) || 1;
      out.distance = len - r;
      out.x = qx / len;
      out.y = qy / len;
    } else if (qx > qy) {
      out.distance = qx - r;
      out.x = 1;
      out.y = 0;
    } else {
      out.distance = qy - r;
      out.x = 0;
      out.y = 1;
    }
  }

  function distRounded(x, y, hw, hh, r) {
    const qx = Math.abs(x) - hw + r;
    const qy = Math.abs(y) - hh + r;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
  }

  function shapeOf(el) {
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    if (!w || !h) return null;
    const cs = getComputedStyle(el);
    const raw = cs.borderTopLeftRadius || "0px";
    const r = Math.min(
      w / 2,
      h / 2,
      raw.endsWith("%") ? (Math.min(w, h) * parseFloat(raw)) / 100 : parseFloat(raw) || 0
    );
    return { width: w, height: h, radius: r };
  }

  function depthOf(shape, opts) {
    const d = opts.depth * (opts.relative ? Math.min(shape.width, shape.height) : 1);
    return opts.maxDepth !== undefined ? Math.min(d, opts.maxDepth) : d;
  }

  /* ---------- Glisse Procedural Rim Light Maps (rimMap & alongRimMap) ---------- */
  const RIM_WIDTH = 1.22;
  const EDGE_WIDTH = 0.5;
  const GLOW = 0.31;
  const GLOW_FALL = 2.1;
  const GLOW_REACH = 7;

  const rimCache = new Map();

  function rimMap(shape, shine, density, edge) {
    const { width, height, radius } = shape;
    const cols = Math.max(1, Math.round(width * density));
    const rows = Math.max(1, Math.round(height * density));
    const data = new Uint8ClampedArray(cols * rows * 4);
    const hw = width / 2;
    const hh = height / 2;
    const corner = clamp(radius, 0, Math.min(hw, hh));
    const half = 0.5 / density;
    const at = { distance: 0, x: 0, y: 0 };
    const band = 2 * RIM_WIDTH + 2 / density;

    for (let row = 0; row < rows; row++) {
      const y = ((row + 0.5) / rows) * height - hh;
      const down = hh - Math.abs(y);
      const inner = down > band ? hw - Math.max(band, down < corner ? corner : 0) : 0;
      const from = inner > 0 ? Math.ceil(((hw - inner) / width) * cols) : cols;
      const to = cols - from;
      for (let col = 0; col < cols; col++) {
        if (col === from && to > from) col = to;
        const x = ((col + 0.5) / cols) * width - hw;
        edgeOf(x, y, hw, hh, corner, at);
        const depth = -at.distance;
        if (depth < -half || depth > 2 * RIM_WIDTH) continue;
        const nx = Math.sign(x) * at.x;
        const ny = Math.sign(y) * at.y;
        const facing = Math.abs(nx + ny);
        const along = Math.max(0, depth) / (RIM_WIDTH * Math.sqrt(Math.max(1, facing)));
        const cover = clamp((depth + half) * density, 0, 1);
        const lined = clamp((Math.min(EDGE_WIDTH, depth + half) - Math.max(0, depth - half)) * density, 0, 1);
        const light = along < 1 ? shine * Math.pow(Math.min(1, facing), 1.5) * (1 - Math.pow(along, 1.5)) * cover : 0;
        const line = edge[3] * lined * (1 - light);
        const alpha = light + line;
        if (alpha <= 0) continue;
        const idx = (row * cols + col) * 4;
        for (let c = 0; c < 3; c++) {
          data[idx + c] = Math.round((255 * light + edge[c] * line) / alpha);
        }
        data[idx + 3] = Math.round(255 * alpha);
      }
    }
    return { cols, rows, data };
  }

  function alongRimMap(shape, shine, density) {
    const { width, height, radius } = shape;
    const cols = Math.max(1, Math.round(width * density));
    const rows = Math.max(1, Math.round(height * density));
    const data = new Uint8ClampedArray(cols * rows * 4);
    const hw = width / 2;
    const hh = height / 2;
    const corner = clamp(radius, 0, Math.min(hw, hh));
    const half = 0.5 / density;
    const at = { distance: 0, x: 0, y: 0 };
    const band = GLOW_REACH + 2 / density;

    for (let row = 0; row < rows; row++) {
      const y = ((row + 0.5) / rows) * height - hh;
      if (hh - Math.abs(y) > band) continue;
      for (let col = 0; col < cols; col++) {
        const x = ((col + 0.5) / cols) * width - hw;
        edgeOf(x, y, hw, hh, corner, at);
        const depth = -at.distance;
        if (depth < -half || depth > GLOW_REACH) continue;
        const facing = at.y;
        if (facing <= 0) continue;
        const inside = Math.max(0, depth);
        const along = inside / RIM_WIDTH;
        const line = along < 1 ? 1 - Math.pow(along, 1.5) : 0;
        const glow = GLOW * Math.exp(-inside / GLOW_FALL) * (1 - inside / GLOW_REACH);
        const alpha = shine * Math.pow(facing, 3) * Math.max(line, glow) * clamp((depth + half) * density, 0, 1);
        if (alpha <= 0) continue;
        const idx = (row * cols + col) * 4;
        data[idx] = data[idx + 1] = data[idx + 2] = 255;
        data[idx + 3] = Math.round(255 * alpha);
      }
    }
    return { cols, rows, data };
  }

  function rimDataUrl(shape, mode, shine, edge) {
    const density = Math.min(window.devicePixelRatio || 1, 2);
    const key = [shape.width, shape.height, Math.round(shape.radius), mode, shine.toFixed(2), edge ? edge.join(",") : "", density].join("|");
    if (rimCache.has(key)) return rimCache.get(key);
    const map = mode === "along" ? alongRimMap(shape, shine, density) : rimMap(shape, shine, density, edge || [0, 0, 0, 0.08]);
    const canvas = document.createElement("canvas");
    canvas.width = map.cols;
    canvas.height = map.rows;
    const ctx = canvas.getContext("2d");
    if (!ctx) return "";
    const img = ctx.createImageData(map.cols, map.rows);
    img.data.set(map.data);
    ctx.putImageData(img, 0, 0);
    const url = canvas.toDataURL();
    rimCache.set(key, url);
    return url;
  }

  /* ---------- Glisse Displacement Lens Map & SVG Filter Graph ---------- */
  const mapCache = new Map();
  const backdropFilterCache = new Map();
  let filterSeq = 0;

  function makePuller(shape, opts) {
    const hw = shape.width / 2;
    const hh = shape.height / 2;
    const radius = clamp(shape.radius, 0, Math.min(hw, hh));
    const depth = depthOf(shape, opts);

    if (opts.bezel) {
      const round = clamp(Math.max(radius, depth), 0, Math.min(hw, hh));
      return function (x, y, pull) {
        pull.edge = distRounded(x, y, hw, hh, radius);
        pull.x = 0;
        pull.y = 0;
        pull.amount = 0;
        if (pull.edge >= 0 || depth <= 0 || -pull.edge >= depth) return;
        const qx = Math.abs(x) - hw + round;
        const qy = Math.abs(y) - hh + round;
        if (qx > 0 && qy > 0) {
          const len = Math.hypot(qx, qy) || 1;
          pull.x = (Math.sign(x) * qx) / len;
          pull.y = (Math.sign(y) * qy) / len;
        } else if (qx > qy) {
          pull.x = Math.sign(x);
        } else {
          pull.y = Math.sign(y);
        }
        pull.amount = sampleBezel(-pull.edge / depth);
      };
    }

    const innerW = Math.max(0, hw - depth);
    const innerH = Math.max(0, hh - depth);
    const innerR = clamp(radius, 0, Math.min(innerW, innerH));
    const ramp = depth > 0 ? 1 / (depth * Math.SQRT2) : 1e6;
    return function (x, y, pull) {
      pull.edge = distRounded(x, y, hw, hh, radius);
      pull.x = 0;
      pull.y = 0;
      pull.amount = 0;
      if (pull.edge >= 0) return;
      pull.x = clamp(x / hw, -1, 1);
      pull.y = clamp(y / hh, -1, 1);
      pull.amount = 0.5 * (1 + erf(distRounded(x, y, innerW, innerH, innerR) * ramp));
    };
  }

  function encodeLensMaps(shape, opts) {
    const isTouch = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
    const density = isTouch ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    const key = [
      shape.width,
      shape.height,
      Math.round(shape.radius),
      density,
      opts.bezel ? 1 : 0,
      opts.depth,
      opts.maxDepth || 0,
      opts.relative ? 1 : 0,
    ].join("|");
    if (mapCache.has(key)) return mapCache.get(key);

    const { width, height } = shape;
    const hw = width / 2;
    const hh = height / 2;
    const cols = Math.max(1, Math.round(width * density));
    const rows = Math.max(1, Math.round(height * density));
    const across = new Uint8ClampedArray(cols * rows * 4);
    const down = new Uint8ClampedArray(cols * rows * 4);
    const light = new Uint8ClampedArray(cols * rows * 4);
    const shapeMask = new Uint8ClampedArray(cols * rows * 4);
    const pullAt = makePuller(shape, opts);
    const pull = { edge: 0, x: 0, y: 0, amount: 0 };

    const setG = (arr, i, v, a) => {
      arr[i] = arr[i + 1] = arr[i + 2] = v;
      arr[i + 3] = a;
    };

    for (let row = 0; row < rows; row++) {
      const y = ((row + 0.5) / rows) * height - hh;
      for (let col = 0; col < cols; col++) {
        const x = ((col + 0.5) / cols) * width - hw;
        const i = (row * cols + col) * 4;
        pullAt(x, y, pull);
        const inside = Math.round(255 * clamp(-pull.edge, 0, 1));
        if (pull.edge >= 0) {
          setG(shapeMask, i, 0, inside);
          setG(across, i, 128, 255);
          setG(down, i, 128, 255);
          setG(light, i, 128, 0);
          continue;
        }
        const f = pull.amount;
        setG(shapeMask, i, Math.round(255 * f), inside);
        setG(across, i, Math.round((0.5 - 0.5 * pull.x * f) * 255), 255);
        setG(down, i, Math.round((0.5 - 0.5 * pull.y * f) * 255), 255);
        const bends = Math.min(1, f * 20, -pull.edge);
        setG(light, i, 128, Math.round(255 * Math.max(0, bends)));
      }
    }

    const canvas = document.createElement("canvas");
    canvas.width = cols;
    canvas.height = rows;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const img = ctx.createImageData(cols, rows);
    const toPng = (arr) => {
      img.data.set(arr);
      ctx.putImageData(img, 0, 0);
      return canvas.toDataURL();
    };
    const res = {
      across: toPng(across),
      down: toPng(down),
      light: toPng(light),
      shape: toPng(shapeMask),
    };
    mapCache.set(key, res);
    return res;
  }

  const CHANNELS = [
    "1 0 0 0 0  0 0 0 0 0  0 0 0 0 0",
    "0 0 0 0 0  0 1 0 0 0  0 0 0 0 0",
    "0 0 0 0 0  0 0 0 0 0  0 0 1 0 0",
  ];

  function buildRefractionGraph(maps, hasBlur) {
    const filter = svgEl("filter", {
      filterUnits: "userSpaceOnUse",
      primitiveUnits: "userSpaceOnUse",
      "color-interpolation-filters": "sRGB",
    });

    const imgAcross = svgEl("feImage", { href: maps.across, preserveAspectRatio: "none", result: "across-0" });
    const imgDown = svgEl("feImage", { href: maps.down, preserveAspectRatio: "none", result: "down-0" });
    const imgRaw = svgEl("feImage", { href: maps.light, preserveAspectRatio: "none", result: "raw" });
    const neutral = svgEl("feFlood", { "flood-color": "rgb(128, 128, 128)", result: "neutral-0" });
    const boxed = [imgAcross, imgDown, imgRaw, neutral];
    filter.append(...boxed);

    for (const dir of ["across", "down"]) {
      const comp = svgEl("feComposite", { in: `${dir}-0`, in2: "neutral-0", operator: "over", result: `${dir}-grey` });
      const half = svgEl("feComponentTransfer", { in: `${dir}-grey`, result: `${dir}-pull` });
      half.append(svgEl("feFuncA", { type: "linear", slope: 0, intercept: 0.5 }));
      filter.append(comp, half);
    }

    const rays = CHANNELS.map((_, i) => {
      const a = svgEl("feDisplacementMap", {
        in: "SourceGraphic",
        in2: "across-pull",
        xChannelSelector: "R",
        yChannelSelector: "A",
        result: `across-ray-${i}`,
      });
      const d = svgEl("feDisplacementMap", {
        in: `across-ray-${i}`,
        in2: "down-pull",
        xChannelSelector: "A",
        yChannelSelector: "R",
        result: `ray-${i}`,
      });
      boxed.push(a);
      filter.append(a, d);
      return [a, d];
    });

    // RGB chromatic dispersion recombination (spread)
    CHANNELS.forEach((ch, i) => {
      filter.append(
        svgEl("feColorMatrix", { in: `ray-${i}`, type: "matrix", values: `${ch}  0 0 0 0.3333 0`, result: `l-${i}` })
      );
    });
    filter.append(
      svgEl("feComposite", { in: "l-0", in2: "l-1", operator: "arithmetic", k2: 1, k3: 1, result: "l-01" }),
      svgEl("feComposite", { in: "l-01", in2: "l-2", operator: "arithmetic", k2: 1, k3: 1, result: "spread" }),
      svgEl("feColorMatrix", {
        in: "spread",
        type: "matrix",
        values: "3 0 0 0 0  0 3 0 0 0  0 0 3 0 0  0 0 0 1 0",
        result: "bent",
      })
    );

    let soften = null;
    let bentOut = "bent";
    if (hasBlur) {
      soften = svgEl("feGaussianBlur", { in: "bent", stdDeviation: "0.01", result: "soft" });
      const weight = svgEl("feImage", { href: maps.shape, preserveAspectRatio: "none", result: "weight" });
      boxed.push(weight);
      filter.append(
        weight,
        svgEl("feColorMatrix", {
          in: "weight",
          type: "matrix",
          values: "0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1 0 0 0 0",
          result: "bends-m",
        }),
        soften,
        svgEl("feComposite", { in: "soft", in2: "bends-m", operator: "in", result: "soft-in" }),
        svgEl("feComposite", { in: "bent", in2: "bends-m", operator: "out", result: "sharp" }),
        svgEl("feComposite", { in: "soft-in", in2: "sharp", operator: "arithmetic", k2: 1, k3: 1, result: "softened" })
      );
      bentOut = "softened";
    }

    filter.append(
      svgEl("feComposite", { in: bentOut, in2: "raw", operator: "in", result: "inside" }),
      svgEl("feComposite", { in: "SourceGraphic", in2: "raw", operator: "out", result: "outside" }),
      svgEl("feComposite", { in: "inside", in2: "outside", operator: "arithmetic", k2: 1, k3: 1 })
    );

    return { filter, boxed, rays, soften };
  }

  function placeGraph(g, width, height, reach, dispersion, blur) {
    g.filter.setAttribute("x", "0");
    g.filter.setAttribute("y", "0");
    g.filter.setAttribute("width", String(width));
    g.filter.setAttribute("height", String(height));
    const spectrum = [1 + 0.2 * dispersion, 1 + 0.1 * dispersion, 1];
    g.rays.forEach(([a, d], i) => {
      const s = String(reach * spectrum[i]);
      a.setAttribute("scale", s);
      d.setAttribute("scale", s);
    });
    if (g.soften) {
      g.soften.setAttribute("stdDeviation", String(Math.max(blur || 0, 0.01)));
    }
    for (const el of g.boxed) {
      el.setAttribute("x", "0");
      el.setAttribute("y", "0");
      el.setAttribute("width", String(width));
      el.setAttribute("height", String(height));
    }
  }

  /* ---------- Fit Static Glisse Glass Pane (Bar Pill & Detached + Orb) ---------- */
  const GLASS_BAR_OPTS = { strength: 2.0, dispersion: 0.65, depth: 0.3, maxDepth: 34, relative: true, bezel: true };
  const GLASS_ORB_OPTS = { strength: 2.15, dispersion: 0.75, depth: 0.36, maxDepth: 26, relative: true, bezel: true };

  function fitGlassElement(el, opts, rimMode, rimShine, rimEdge) {
    if (!el || prefersReducedTransparency()) return;
    const shape = shapeOf(el);
    if (!shape) return;

    // 1. Procedural specular rim highlight
    const rimUrl = rimDataUrl(shape, rimMode, rimShine, rimEdge);
    if (rimUrl) {
      el.style.setProperty("--lg-rim", `url("${rimUrl}")`);
      el.setAttribute("data-rim", "");
    }

    // 2. Real SVG bezel refraction on Chromium
    if (!refractsBackdrop()) return;
    const maps = encodeLensMaps(shape, opts);
    if (!maps) return;
    const reach = opts.strength * depthOf(shape, opts);
    const cacheKey = `${shape.width}|${shape.height}|${Math.round(shape.radius)}|${reach.toFixed(1)}|${opts.dispersion}`;
    let id = backdropFilterCache.get(cacheKey);
    if (!id) {
      const g = buildRefractionGraph(maps, false);
      placeGraph(g, shape.width, shape.height, reach, opts.dispersion, 0);
      id = `glisse-backdrop-${++filterSeq}`;
      g.filter.id = id;
      svgContainer().appendChild(g.filter);
      backdropFilterCache.set(cacheKey, id);
    }
    el.style.setProperty("--lg-filter", `url("#${id}") var(--lg-finish, brightness(1.02) saturate(1.95))`);
  }

  /* ---------- Dynamic Backdrop Lens for Lifted Tab Droplet ---------- */
  const LENS_OPTS = { strength: 0.24, dispersion: 3.4, depth: 5, relative: false, bezel: false, blur: 1.8 };

  function createBackdropLens(el, opts) {
    const name = `glisse-lens-${++filterSeq}`;
    let g = null;
    let shape = null;
    let reachMax = 0;
    let amount = -1;
    let ver = 0;

    function draw() {
      if (!g || !shape) return;
      const reach = reachMax * amount;
      placeGraph(g, shape.width, shape.height, reach, opts.dispersion, (opts.blur || 0) * amount);
      g.filter.id = `${name}-${++ver}`;
      el.style.setProperty("--lg-filter", `url("#${g.filter.id}") saturate(1.45)`);
    }

    return {
      refit() {
        if (!refractsBackdrop() || prefersReducedTransparency()) return;
        const s = shapeOf(el);
        if (!s) return;
        shape = s;
        reachMax = opts.strength * Math.min(s.width, s.height);
        const maps = encodeLensMaps(s, opts);
        if (!maps) return;
        if (g) g.filter.remove();
        g = buildRefractionGraph(maps, !!opts.blur);
        svgContainer().appendChild(g.filter);
        if (amount > 0) draw();
      },
      update(next) {
        if (!g) return;
        const q = Math.round(clamp(next, 0, 1) * 20) / 20;
        if (q === amount) return;
        amount = q;
        if (amount <= 0) {
          el.style.removeProperty("--lg-filter");
          return;
        }
        draw();
      },
      destroy() {
        if (g) g.filter.remove();
        g = null;
        el.style.removeProperty("--lg-filter");
      },
    };
  }

  /* ---------- Exact Glisse Analytical Damped Harmonic Spring ---------- */
  const movingSprings = new Set();
  let springFrame = 0;
  let springLast = 0;

  function advanceSpring(s, dt) {
    const x = s.value - s.target;
    const v = s.velocity;
    const half = s.damping / 2;
    const disc = half * half - s.stiffness;
    if (Math.abs(disc) < 1e-4) {
      const decay = Math.exp(-half * dt);
      const b = v + half * x;
      s.value = s.target + decay * (x + b * dt);
      s.velocity = decay * (v - half * b * dt);
    } else if (disc > 0) {
      const root = Math.sqrt(disc);
      const r1 = -half + root;
      const r2 = -half - root;
      const a = (v - r2 * x) / (r1 - r2);
      const b = x - a;
      s.value = s.target + a * Math.exp(r1 * dt) + b * Math.exp(r2 * dt);
      s.velocity = a * r1 * Math.exp(r1 * dt) + b * r2 * Math.exp(r2 * dt);
    } else {
      const omega = Math.sqrt(-disc);
      const decay = Math.exp(-half * dt);
      const cos = Math.cos(omega * dt);
      const sin = Math.sin(omega * dt);
      s.value = s.target + decay * (x * cos + ((v + half * x) / omega) * sin);
      s.velocity = decay * (v * cos - ((half * v + s.stiffness * x) / omega) * sin);
    }
  }

  function tickSprings(now) {
    springFrame = 0;
    const dt = Math.min(0.1, Math.max(0, (now - springLast) / 1000));
    springLast = now;
    for (const s of [...movingSprings]) {
      advanceSpring(s, dt);
      if (Math.abs(s.value - s.target) < 1e-3 && Math.abs(s.velocity) < 1e-2) {
        s.value = s.target;
        s.velocity = 0;
        movingSprings.delete(s);
      }
      s.paint(s.value);
    }
    if (movingSprings.size) springFrame = requestAnimationFrame(tickSprings);
  }

  function createSpring(initial, stiffness, damping, paint) {
    const s = { value: initial, target: initial, velocity: 0, stiffness, damping, paint };
    return {
      get value() {
        return s.value;
      },
      set(target, instant) {
        s.target = target;
        if (instant || document.hidden || prefersReducedMotion()) {
          s.value = target;
          s.velocity = 0;
          movingSprings.delete(s);
          paint(target);
          return;
        }
        movingSprings.add(s);
        if (!springFrame) {
          springLast = performance.now();
          springFrame = requestAnimationFrame(tickSprings);
        }
      },
      tune(stiff, damp) {
        s.stiffness = stiff;
        s.damping = damp;
      },
      stop() {
        movingSprings.delete(s);
      },
    };
  }

  /* ---------- Glisse iOS 26 Tab Bar Controller (RTL-Aware) ---------- */
  const REST = [1024, 58.9, 676, 47.8];
  const DRAG = [2500, 94, 576, 44.2];
  const UNDER = 0.45;

  function initGlisseDock() {
    const nav = document.getElementById("bottomNav");
    const bead = document.getElementById("navBead");
    const addBtn = document.getElementById("dockAddBtn");
    if (!nav || !bead || nav._glisseInit) return;
    nav._glisseInit = true;
    nav._meniscusDrag = true; // Prevent legacy script.js drag from double-binding

    // 1. Inject dedicated optical glass backing inside #bottomNav
    let glassBg = nav.querySelector(".lg-tab-bar-glass");
    if (!glassBg) {
      glassBg = document.createElement("span");
      glassBg.className = "lg-glass lg-tab-bar-glass";
      glassBg.setAttribute("aria-hidden", "true");
      nav.insertBefore(glassBg, nav.firstChild);
    }

    // 2. Upgrade #navBead into Glisse lifted crystal lens with procedural rim child
    bead.classList.add("lg-glass", "lg-tab-lens");
    let lensRim = bead.querySelector(".lg-tab-rim");
    if (!lensRim) {
      lensRim = document.createElement("span");
      lensRim.className = "lg-tab-rim";
      lensRim.setAttribute("aria-hidden", "true");
      bead.appendChild(lensRim);
    }

    if (addBtn) {
      addBtn.classList.add("lg-glass", "lg-dock-orb");
    }

    const getTabs = () => Array.from(nav.querySelectorAll(".nav-btn"));
    let slots = []; // [{ el, tab, x, w }] in nav-local left coordinates (works identically in RTL & LTR)
    let minX = 4;
    let maxX = 4;
    let beadW = 64;
    let beadH = 52;
    let activeTab = "dashboard";
    let shown = false;
    let gesture = null;
    let suppressClick = false;
    let lastHoverTab = null;
    let tapPulseTimer = 0;

    const state = { x: 4, lift: 0 };
    const growX = 20;
    const growY = 12;

    const lensBackdrop = createBackdropLens(bead, LENS_OPTS);

    function measureSlots() {
      const navRect = nav.getBoundingClientRect();
      if (navRect.width < 20) return false;
      const tabs = getTabs();
      slots = tabs.map((el) => {
        const r = el.getBoundingClientRect();
        const w = Math.max(48, Math.round(r.width - 2));
        const x = Math.round(r.left - navRect.left + 1);
        return { el, tab: el.dataset.tab, x, w };
      });
      if (!slots.length) return false;
      beadW = slots[0].w;
      beadH = Math.max(42, nav.offsetHeight - 8);
      minX = Math.min(...slots.map((s) => s.x));
      maxX = Math.max(...slots.map((s) => s.x));
      bead.style.width = beadW + "px";
      bead.style.left = "0px";
      bead.style.marginLeft = "0px";
      bead.style.marginTop = "0px";
      return true;
    }

    function refitOptics() {
      fitGlassElement(glassBg, GLASS_BAR_OPTS, "along", 0.56, null);
      if (addBtn) {
        fitGlassElement(addBtn, GLASS_ORB_OPTS, "rim", 0.55, [255, 255, 255, 0.24]);
      }
      // Bright crystal specular rim on the lifted lens droplet
      const lensShape = shapeOf(bead);
      if (lensShape) {
        const rimUrl = rimDataUrl(lensShape, "rim", 0.68, [255, 255, 255, 0.25]);
        if (rimUrl) {
          bead.style.setProperty("--lg-rim-bright", `url("${rimUrl}")`);
        }
      }
      lensBackdrop.refit();
    }

    function paint() {
      const x = state.x;
      const lift = state.lift;
      const sx = 1 + (growX / Math.max(beadW, 1)) * lift;
      const sy = 1 + (growY / Math.max(beadH, 1)) * lift;
      const clLift = clamp(lift, 0, 1);
      const restAlpha = clamp(1 - lift / UNDER, 0, 1);
      const underAlpha = clamp((lift - UNDER) / (1 - UNDER), 0, 1);

      bead.style.setProperty(
        "transform",
        `translate3d(${x.toFixed(2)}px, 0, 0) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`,
        "important"
      );
      bead.style.setProperty("--lg-lift", clLift.toFixed(3));
      bead.style.setProperty("--lg-lift-y", sy.toFixed(3));
      bead.style.setProperty("--lg-rest", restAlpha.toFixed(3));
      bead.style.setProperty("--lg-under", underAlpha.toFixed(3));

      const isRefracting = lift > 0.015 || !!gesture;
      nav.toggleAttribute("data-refracting", isRefracting);
      nav.toggleAttribute("data-under", lift > UNDER);
      lensBackdrop.update(underAlpha);
    }

    const xSpring = createSpring(4, REST[0], REST[1], (v) => {
      state.x = v;
      paint();
    });
    const liftSpring = createSpring(0, REST[2], REST[3], (v) => {
      state.lift = v;
      paint();
    });

    function moveSpring(targetX, lifted, instant) {
      const [xs, xd, ls, ld] = gesture ? DRAG : REST;
      xSpring.tune(xs, xd);
      liftSpring.tune(ls, ld);
      xSpring.set(targetX, instant);
      liftSpring.set(lifted ? 1 : 0, instant);
    }

    function slotForTab(tabName) {
      return slots.find((s) => s.tab === tabName) || null;
    }

    function nearestSlot(clientX) {
      const navRect = nav.getBoundingClientRect();
      const localX = clientX - navRect.left;
      let best = slots[0];
      let bestDist = Infinity;
      for (const s of slots) {
        const cx = s.x + s.w / 2;
        const d = Math.abs(cx - localX);
        if (d < bestDist) {
          bestDist = d;
          best = s;
        }
      }
      return best;
    }

    function updateLight(clientX, navRect) {
      const pct = clamp(((clientX - navRect.left) / Math.max(navRect.width, 1)) * 100, 0, 100);
      glassBg.style.setProperty("--lg-x", `${pct.toFixed(1)}%`);
    }

    function setTab(tabName, instant) {
      activeTab = tabName || "dashboard";
      if (!slots.length) measureSlots();
      const target = slotForTab(activeTab);
      if (!target) {
        nav.classList.add("bead-hidden");
        return true;
      }
      nav.classList.remove("bead-hidden");
      bead.style.width = target.w + "px";
      beadW = target.w;
      bead.classList.add("is-ready");

      if (gesture) return true;

      // Subtle iOS 26 liquid lens swell when gliding to a different tab on tap
      const dist = Math.abs(state.x - target.x);
      if (shown && !instant && dist > 10 && !prefersReducedMotion()) {
        clearTimeout(tapPulseTimer);
        xSpring.tune(REST[0], REST[1]);
        liftSpring.tune(REST[2], REST[3]);
        xSpring.set(target.x, false);
        liftSpring.set(0.72, false);
        tapPulseTimer = setTimeout(() => {
          if (!gesture) liftSpring.set(0, false);
        }, 125);
      } else {
        moveSpring(target.x, false, !!instant || !shown);
      }
      shown = true;
      return true;
    }

    /* ---------- Pointer Press & Drag (Authentic iOS 26 Lift-Into-Lens) ---------- */
    nav.addEventListener("pointerdown", (e) => {
      if (!e.isPrimary || (e.button != null && e.button !== 0)) return;
      const btn = e.target.closest(".nav-btn");
      if (!btn || !nav.contains(btn)) return;
      if (!measureSlots()) return;

      clearTimeout(tapPulseTimer);
      const navRect = nav.getBoundingClientRect();
      const hit = slotForTab(btn.dataset.tab) || slots[0];
      gesture = {
        id: e.pointerId,
        startX: e.clientX,
        anchorX: hit.x,
        moved: false,
        navRect,
      };
      suppressClick = false;
      lastHoverTab = hit.tab;
      nav.setAttribute("data-lifted", "");
      bead.setAttribute("data-pressed", "");
      bead.classList.add("is-ready");
      nav.classList.remove("bead-hidden");
      updateLight(e.clientX, navRect);
      moveSpring(hit.x, true, !shown);
      shown = true;
    });

    window.addEventListener("pointermove", (e) => {
      if (!gesture || e.pointerId !== gesture.id) return;
      if (!gesture.moved && Math.abs(e.clientX - gesture.startX) > 6) {
        gesture.moved = true;
        bead.classList.add("is-dragging");
        try {
          nav.setPointerCapture(e.pointerId);
        } catch (_) {}
      }
      if (gesture.moved) {
        const nextX = clamp(gesture.anchorX + (e.clientX - gesture.startX), minX, maxX);
        moveSpring(nextX, true, false);
        const near = nearestSlot(e.clientX);
        slots.forEach((s) => s.el.classList.toggle("is-drag-target", s === near));
        if (near && near.tab !== lastHoverTab) {
          lastHoverTab = near.tab;
          try {
            if (typeof window.triggerHaptic === "function") window.triggerHaptic();
          } catch (_) {}
        }
      }
      updateLight(e.clientX, gesture.navRect);
    });

    function endGesture(e) {
      if (!gesture || e.pointerId !== gesture.id) return;
      if (e.type === "lostpointercapture" && e.target !== nav) return;
      const g = gesture;
      gesture = null;
      nav.removeAttribute("data-lifted");
      bead.removeAttribute("data-pressed");
      bead.classList.remove("is-dragging");
      slots.forEach((s) => s.el.classList.remove("is-drag-target"));
      try {
        if (nav.hasPointerCapture(g.id)) nav.releasePointerCapture(g.id);
      } catch (_) {}

      const near = nearestSlot(e.clientX || g.startX);
      const nearY = e.clientY >= g.navRect.top - 28 && e.clientY <= g.navRect.bottom + 28;
      if (e.type === "pointerup" && near && (g.moved || nearY)) {
        suppressClick = true;
        if (near.tab !== activeTab && typeof window.switchTab === "function") {
          window.switchTab(near.tab);
        } else {
          setTab(activeTab, false);
        }
      } else {
        suppressClick = g.moved;
        setTab(activeTab, false);
      }
    }

    window.addEventListener("pointerup", endGesture);
    window.addEventListener("pointercancel", endGesture);
    nav.addEventListener("lostpointercapture", endGesture);

    nav.addEventListener(
      "click",
      (e) => {
        if (suppressClick) {
          suppressClick = false;
          e.preventDefault();
          e.stopPropagation();
        }
      },
      true
    );

    // Keep optics & slot measurements synced on resize / orientation change (incl. iOS PWA launch expand)
    let resizeT = 0;
    const onResize = () => {
      clearTimeout(resizeT);
      resizeT = setTimeout(() => {
        if (measureSlots()) {
          setTab(activeTab, true);
          refitOptics();
        }
      }, 60);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(nav);
    if (addBtn) ro.observe(addBtn);
    window.addEventListener("resize", onResize, { passive: true });
    window.addEventListener("orientationchange", onResize, { passive: true });

    // Initial fit
    requestAnimationFrame(() => {
      measureSlots();
      const cur = nav.querySelector(".nav-btn.active");
      setTab(cur ? cur.dataset.tab : "dashboard", true);
      refitOptics();
      // Second pass after fonts/layout settle
      setTimeout(() => {
        measureSlots();
        const c = nav.querySelector(".nav-btn.active");
        setTab(c ? c.dataset.tab : activeTab, true);
        refitOptics();
      }, 240);
    });

    window.GlisseDock = {
      setTab,
      refit: refitOptics,
    };
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initGlisseDock);
  } else {
    initGlisseDock();
  }
})();
