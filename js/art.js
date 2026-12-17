/**
 * Benny's Race Tracks — paper-craft art kit.
 *
 * Every model is built procedurally out of chunky, flat-shaded primitives with
 * a shared paper-fibre texture, which is what sells the folded-paper diorama
 * look without shipping a single asset file.
 *
 * Two rules run through all of it:
 *   1. Big, round, saturated shapes — toy-like rather than realistic.
 *   2. Anything the player must react to (obstacles, pickups, the vehicle, the
 *      gap markers) gets a dark ink outline. It reads as craft-paper edging and
 *      it is the cheapest way to buy the contrast Ben's low vision needs.
 */
RT.art = (function () {
  'use strict';

  const U = RT.util;

  /* ── Shared texture ───────────────────────────────────────────────────── */

  let PAPER = null;

  /** Near-white so material.color can tint it freely. */
  /**
   * Art direction, in one place.
   *
   * `outlineScenery` is the interesting one. Outlines are an ACCESSIBILITY
   * feature on anything the player must react to — art.js's own note calls
   * them the cheapest way to buy the contrast Ben's low vision needs — so
   * they stay on the boat, the rod, the bobber, the cast marker and the fish
   * however the environment is styled. On crates, banks and lamp posts they
   * were only ever selling the paper look, so they come off there.
   */
  const STYLE = {
    outlineScenery: false,
    detailRepeat: 5.5,        // how tight the surface grain is
    roughDefault: 0.9
  };

  function paperTexture() {
    if (PAPER) return PAPER;
    const size = 256;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    const r = U.rng(90210);

    /* The ORIGINAL sheet: warm cream, near white, with a light fibre grain.
       A mid-grey version of this was tried to keep hues honest, and it took
       every surface in the game down to sixty per cent - the shop, the boards
       and the boats all read as charcoal. Brightness lives here; hue is the
       material's colour. */
    g.fillStyle = '#f7f2e8';
    g.fillRect(0, 0, size, size);
    for (let i = 0; i < 2400; i++) {
      const x = r.range(0, size), y = r.range(0, size);
      const len = r.range(2, 10), ang = r.range(0, Math.PI * 2);
      g.strokeStyle = r.chance(0.5) ? 'rgba(130,112,90,0.07)' : 'rgba(255,255,255,0.5)';
      g.lineWidth = r.range(0.5, 1.3);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      g.stroke();
    }
    for (let i = 0; i < 180; i++) {
      g.fillStyle = 'rgba(150,132,108,0.08)';
      g.beginPath();
      g.arc(r.range(0, size), r.range(0, size), r.range(0.5, 1.7), 0, Math.PI * 2);
      g.fill();
    }

    PAPER = new THREE.CanvasTexture(c);
    PAPER.wrapS = PAPER.wrapT = THREE.RepeatWrapping;
    PAPER.colorSpace = THREE.SRGBColorSpace;
    PAPER.anisotropy = 4;
    return PAPER;
  }

    /** Vertical gradient sky, drawn into a dome. */
  function skyTexture(top, mid, bottom) {
    const c = document.createElement('canvas');
    c.width = 8; c.height = 256;
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.0, top);
    grad.addColorStop(0.58, mid);
    grad.addColorStop(1.0, bottom);
    g.fillStyle = grad;
    g.fillRect(0, 0, 8, 256);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /* ── Materials ────────────────────────────────────────────────────────── */

  const matCache = {};

  /** The workhorse: flat-shaded, papery, no shine. */
  function paper(color, opts) {
    opts = opts || {};
    const key = color + '|' + JSON.stringify(opts);
    if (matCache[key]) return matCache[key];
    const m = new THREE.MeshStandardMaterial({
      color: color,
      map: opts.noMap ? null : paperTexture(),
      roughness: opts.roughness === undefined ? STYLE.roughDefault : opts.roughness,
      /* A trace of metalness on everything. Zero is correct for card and wrong
         for almost anything outdoors — it is what makes wet stone, painted
         steel and varnished wood pick up the sky instead of sitting dead. */
      metalness: opts.metalness === undefined ? 0 : opts.metalness,
      /* Smooth by default now. Faceting was the loudest paper-craft signal;
         callers that actually want a hard-edged object still pass flat:true. */
      flatShading: opts.flat === undefined ? false : opts.flat,
      side: opts.side || THREE.FrontSide,
      transparent: !!opts.transparent,
      opacity: opts.opacity === undefined ? 1 : opts.opacity,
      emissive: opts.emissive === undefined ? 0x000000 : opts.emissive,
      emissiveIntensity: opts.emissiveIntensity === undefined ? 1 : opts.emissiveIntensity
    });
    matCache[key] = m;
    return m;
  }

  /** Self-lit material for anything that should glow. */
  function glow(color, intensity) {
    return paper(color, {
      emissive: color,
      emissiveIntensity: intensity === undefined ? 0.9 : intensity,
      roughness: 0.55,
      noMap: true
    });
  }

  const INK = 0x2f231a;

  function outline(mesh, color, angle) {
    try {
      const edges = new THREE.EdgesGeometry(mesh.geometry, angle === undefined ? 26 : angle);
      const line = new THREE.LineSegments(
        edges,
        new THREE.LineBasicMaterial({ color: color === undefined ? INK : color })
      );
      line.raycast = function () {};
      mesh.add(line);
      return line;
    } catch (e) {
      return null;
    }
  }

  /** Outline every mesh in a group — used on gameplay-critical props only. */
  /**
   * Outline everything in a group — for SCENERY.
   *
   * Governed by STYLE.outlineScenery, which is off: on a bank or a crate the
   * outline was selling the paper look and nothing else. Gameplay objects do
   * not come through here; they call inkKey().
   *
   * `noInk` opts a mesh out. A lofted hull has an edge at every station, and
   * outlining them all turns the boat into a wire cage when seen end-on.
   */
  function ink(group, color) {
    if (!STYLE.outlineScenery) return group;
    group.traverse((o) => { if (o.isMesh && !o.userData.noInk) outline(o, color); });
    return group;
  }

  /**
   * Outline everything in a group — for anything the PLAYER MUST REACT TO.
   *
   * Always on, whatever the environment style is doing. This is the contrast
   * Ben's low vision needs on the boat, the rod, the tackle and the fish, and
   * it is not an aesthetic choice to be restyled away.
   */
  function inkKey(group, color) {
    group.traverse((o) => { if (o.isMesh && !o.userData.noInk) outline(o, color); });
    return group;
  }

  function part(geo, mat, opts) {
    opts = opts || {};
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = opts.cast !== false;
    m.receiveShadow = !!opts.receive;
    if (opts.outline) outline(m, opts.outlineColor, opts.outlineAngle);
    if (opts.pos) m.position.set(opts.pos[0], opts.pos[1], opts.pos[2]);
    if (opts.rot) m.rotation.set(opts.rot[0], opts.rot[1], opts.rot[2]);
    if (opts.scale) {
      if (typeof opts.scale === 'number') m.scale.setScalar(opts.scale);
      else m.scale.set(opts.scale[0], opts.scale[1], opts.scale[2]);
    }
    return m;
  }

  function setShadow(root, cast, receive) {
    root.traverse((o) => {
      if (o.isMesh) { o.castShadow = cast; o.receiveShadow = receive; }
    });
    return root;
  }

  /* ── Sky furniture ────────────────────────────────────────────────────── */

    /**
   * Chunky stacked-lobe cloud. Smooth spheres rather than icosahedra — faceted
   * lobes read as rubble against a blue sky, which is the opposite of the
   * soft, cut-out feel we want up there.
   */
  function cloud(r) {
    const g = new THREE.Group();
    const white = paper(0xfffefb, { roughness: 1, flat: false, noMap: true });
    const n = r.int(4, 6);
    let x = 0;
    for (let i = 0; i < n; i++) {
      const rad = r.range(4.2, 7.0) * (1 - Math.abs(i - (n - 1) / 2) / (n * 1.5));
      g.add(part(new THREE.SphereGeometry(rad, 12, 9), white, {
        pos: [x, r.range(-0.4, 0.8), r.range(-1.2, 1.2)],
        scale: [1, r.range(0.62, 0.8), 1],
        cast: false
      }));
      x += rad * r.range(1.0, 1.35);
    }
    g.position.x = -x / 2;
    const wrap = new THREE.Group();
    wrap.add(g);
    return wrap;
  }

  /** Big soft shapes along the horizon so the world doesn't end at the fog. */
  function hillBackdrop(r, colors) {
    const g = new THREE.Group();
    const rad = r.range(45, 90);
    g.add(part(new THREE.SphereGeometry(rad, 9, 5, 0, Math.PI * 2, 0, Math.PI / 2), paper(r.pick(colors)), {
      pos: [0, -rad * r.range(0.35, 0.55), 0],
      scale: [r.range(1.2, 2.2), r.range(0.3, 0.5), 1],
      cast: false
    }));
    g.userData.embed = true;
    return g;
  }

  /* ── Scenery: countryside ─────────────────────────────────────────────── */

  const GREENS = [0x5fbf4a, 0x4ba83c, 0x76cf55, 0x3f9a49, 0x93d959];
  const TRUNKS = [0xa06a43, 0x8d5a37, 0xb47c4f];

  function pineTree(r) {
    const g = new THREE.Group();
    const trunkH = r.range(1.8, 2.8);
    g.add(part(new THREE.CylinderGeometry(0.32, 0.46, trunkH, 6), paper(r.pick(TRUNKS)), {
      pos: [0, trunkH / 2, 0]
    }));
    const green = r.pick(GREENS);
    let y = trunkH * 0.8;
    const tiers = r.int(3, 4);
    for (let i = 0; i < tiers; i++) {
      const rad = r.range(2.3, 2.9) * (1 - i * 0.20);
      const hgt = r.range(2.2, 3.0) * (1 - i * 0.10);
      g.add(part(new THREE.ConeGeometry(rad, hgt, 7), paper(green), { pos: [0, y + hgt / 2, 0] }));
      y += hgt * 0.52;
    }
    return g;
  }

  function roundTree(r) {
    const g = new THREE.Group();
    const trunkH = r.range(2.0, 3.2);
    g.add(part(new THREE.CylinderGeometry(0.34, 0.5, trunkH, 6), paper(r.pick(TRUNKS)), {
      pos: [0, trunkH / 2, 0]
    }));
    const green = r.pick(GREENS);
    const rad = r.range(2.1, 3.0);
    g.add(part(new THREE.IcosahedronGeometry(rad, 0), paper(green), {
      pos: [0, trunkH + rad * 0.55, 0],
      scale: [1, r.range(0.85, 1.1), 1]
    }));
    g.add(part(new THREE.IcosahedronGeometry(rad * 0.66, 0), paper(green), {
      pos: [r.range(-1.1, 1.1), trunkH + rad * 1.05, r.range(-0.8, 0.8)]
    }));
    // A few paper fruit dots for colour.
    if (r.chance(0.35)) {
      const fruit = paper(r.pick([0xe63946, 0xffb703, 0xf77f00]));
      for (let i = 0; i < 4; i++) {
        const a = r.range(0, 6.28), rr = rad * 0.85;
        g.add(part(new THREE.IcosahedronGeometry(0.24, 0), fruit, {
          pos: [Math.cos(a) * rr, trunkH + rad * r.range(0.4, 0.9), Math.sin(a) * rr], cast: false
        }));
      }
    }
    return g;
  }

  function bush(r) {
    const g = new THREE.Group();
    const green = r.pick(GREENS);
    for (let i = 0; i < 3; i++) {
      const rad = r.range(0.6, 1.2);
      g.add(part(new THREE.IcosahedronGeometry(rad, 0), paper(green), {
        pos: [r.range(-0.8, 0.8), rad * 0.8, r.range(-0.8, 0.8)]
      }));
    }
    return g;
  }

  /** Low colour pops scattered over the grass. */
  function flowerPatch(r) {
    const g = new THREE.Group();
    const col = r.pick([0xffd166, 0xf7a1c4, 0xfdf6e3, 0xb388eb, 0xff8fab]);
    const n = r.int(5, 9);
    for (let i = 0; i < n; i++) {
      const x = r.range(-1.8, 1.8), z = r.range(-1.8, 1.8);
      const h = r.range(0.4, 0.75);
      g.add(part(new THREE.CylinderGeometry(0.04, 0.05, h, 4), paper(0x4ba83c), {
        pos: [x, h / 2, z], cast: false
      }));
      g.add(part(new THREE.IcosahedronGeometry(0.2, 0), paper(col), { pos: [x, h + 0.12, z], cast: false }));
    }
    return g;
  }

  function fence(r) {
    const g = new THREE.Group();
    const wood = paper(0xc08552);
    for (let i = 0; i < 4; i++) {
      g.add(part(new THREE.BoxGeometry(0.24, 1.6, 0.24), wood, { pos: [i * 2.3, 0.8, 0] }));
    }
    g.add(part(new THREE.BoxGeometry(7.6, 0.2, 0.15), wood, { pos: [3.45, 1.22, 0] }));
    g.add(part(new THREE.BoxGeometry(7.6, 0.2, 0.15), wood, { pos: [3.45, 0.7, 0] }));
    return g;
  }

  function hill(r) {
    const rad = r.range(11, 24);
    const g = new THREE.Group();
    g.add(part(new THREE.SphereGeometry(rad, 9, 5, 0, Math.PI * 2, 0, Math.PI / 2), paper(r.pick(GREENS)), {
      pos: [0, -rad * r.range(0.25, 0.5), 0],
      scale: [1, r.range(0.35, 0.6), 1],
      cast: false, receive: true
    }));
    g.userData.embed = true;
    return g;
  }

  /* ── Scenery: desert ──────────────────────────────────────────────────── */

  const CACTI = [0x5f9e46, 0x4d8a3a, 0x74b357];
  const ROCKS = [0xc38a63, 0xb0744f, 0xd9a077, 0x9c6247];

  function rock(r) {
    const rad = r.range(1.0, 2.8);
    const g = new THREE.Group();
    g.add(part(new THREE.IcosahedronGeometry(rad, 0), paper(r.pick(ROCKS)), {
      pos: [0, rad * 0.55, 0],
      scale: [1, r.range(0.55, 0.9), r.range(0.8, 1.2)],
      rot: [r.range(0, 1), r.range(0, 6), r.range(0, 1)]
    }));
    return g;
  }
  function boulder(r) {
    const g = new THREE.Group();
    const rad = 1.6;
    g.add(part(new THREE.IcosahedronGeometry(rad, 0), paper(0x9c6247), {
      pos: [0, rad * 0.85, 0], scale: [1.1, 0.95, 1],
      rot: [0.3, r ? r.range(0, 6) : 1.1, 0.2], outline: true
    }));
    return g;
  }

    function flower(r) {
    const g = new THREE.Group();
    const petalCol = (r ? r.pick([0xe63946, 0xffd166, 0xff8fab, 0xb388eb, 0xfdf6e3]) : 0xff8fab);
    g.add(part(new THREE.CylinderGeometry(0.08, 0.1, 2.2, 5), paper(0x4ba83c), { pos: [0, 1.1, 0] }));
    g.add(part(new THREE.SphereGeometry(0.32, 9, 7), glow(0xffd166, 0.5), { pos: [0, 2.35, 0], outline: true }));
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      g.add(part(new THREE.SphereGeometry(0.4, 8, 6), glow(petalCol, 0.3), {
        pos: [Math.cos(a) * 0.55, 2.35, Math.sin(a) * 0.55], scale: [1, 0.32, 1]
      }));
    }
    g.add(part(new THREE.SphereGeometry(0.26, 7, 5), paper(0x4ba83c), {
      pos: [0.35, 1.3, 0], scale: [1.7, 0.3, 0.9]
    }));
    g.add(part(new THREE.SphereGeometry(0.26, 7, 5), paper(0x4ba83c), {
      pos: [-0.35, 0.9, 0], scale: [1.7, 0.3, 0.9]
    }));
    return g;
  }

  function artifact(r) {
    const g = new THREE.Group();
    const col = (r ? r.pick([0x8ecae6, 0xb388eb, 0x9be7c4, 0xffd166]) : 0x8ecae6);
    g.add(part(new THREE.OctahedronGeometry(0.95, 0), glow(col, 0.9), {
      pos: [0, 2.5, 0], scale: [1, 1.5, 1], outline: true, outlineAngle: 40
    }));
    g.add(part(new THREE.TorusGeometry(1.35, 0.08, 5, 20), glow(0xffd166, 0.8), {
      pos: [0, 2.5, 0], rot: [Math.PI / 2, 0, 0]
    }));
    g.add(part(new THREE.TorusGeometry(1.15, 0.06, 5, 20), glow(0xfdf6e3, 0.8), {
      pos: [0, 2.5, 0], rot: [Math.PI / 2.4, 0.5, 0]
    }));
    return g;
  }

  /**
   * Marker that makes a casual collectible findable from far down the road.
   * The item itself is only a metre or so across, which is nearly invisible at
   * a hundred metres, so a stack of big arrows rains down onto it. They spin
   * as they fall so they never present edge-on, and they are unlit and outlined
   * so they stay legible against a bright sky or pale sand alike.
   */
  function itemBeacon(color) {
    const g = new THREE.Group();
    const d = { arrows: [] };

    // Unlit so they stay bright against any sky, and ink-outlined so they read
    // against pale ground too. No depth write, so they never z-fight the item.
    d.mat = new THREE.MeshBasicMaterial({
      color: color, transparent: true, opacity: 0.95, depthWrite: false
    });

    // Plain triangles pointing straight down — just scaled up from the small
    // chevrons they replace. No shaft, no column: the shape reads instantly.
    const headGeo = new THREE.ConeGeometry(1.25, 1.9, 4);
    headGeo.rotateX(Math.PI);                       // tip downward

    // A tapered stack: biggest up top where it is seen first, each one below
    // half the size of the one above. Heights are spaced so no arrow overlaps
    // its neighbour or the pickup sitting underneath them.
    const STACK = [
      { y: 14.0, scale: 1.5 },
      { y: 10.8, scale: 0.75 },
      { y: 8.6, scale: 0.375 }
    ];
    for (let i = 0; i < STACK.length; i++) {
      const arrow = new THREE.Mesh(headGeo, d.mat);
      outline(arrow, INK, 40);
      arrow.position.y = STACK[i].y;
      arrow.scale.setScalar(STACK[i].scale);
      arrow.userData.baseY = STACK[i].y;
      arrow.userData.phase = i * 0.6;
      g.add(arrow);
      d.arrows.push(arrow);
    }

    g.userData = d;
    return g;
  }

  function updateItemBeacon(b, t) {
    const d = b.userData;
    for (let i = 0; i < d.arrows.length; i++) {
      const a = d.arrows[i];
      // Gentle staggered bob keeps them alive without disturbing the taper.
      a.position.y = a.userData.baseY + Math.sin(t * 2.2 + a.userData.phase) * 0.45;
      a.rotation.y = t * 1.1;                       // spin so they never read edge-on
    }
    d.mat.opacity = 0.72 + 0.28 * (0.5 + 0.5 * Math.sin(t * 3));
  }

      /* ── Vehicles ─────────────────────────────────────────────────────────── */

  /**
   * All three face -Z (the direction of travel) with their wheels on y = 0, so
   * the game can drop them straight onto a track frame. Proportions are
   * deliberately toy-like: short, wide and tall-cabined.
   */

  function wheelMat() { return paper(0x2f231a, { roughness: 1 }); }

  function makeWheel(radius, width, hubColor) {
    const w = part(new THREE.CylinderGeometry(radius, radius, width, 12), wheelMat(), {
      rot: [0, 0, Math.PI / 2], outline: true, outlineAngle: 50
    });
    w.add(part(new THREE.CylinderGeometry(radius * 0.46, radius * 0.46, width * 1.06, 8), paper(hubColor || 0xfdf6e3), {}));
    return w;
  }

  /**
   * A limb that actually spans two points. Posing arms by eye with a position
   * and an Euler angle leaves hands floating near — but not on — whatever they
   * are supposed to be holding, so build them from the joint positions instead.
   */
  function limb(from, to, thickness, mat) {
    const a = new THREE.Vector3(from[0], from[1], from[2]);
    const b = new THREE.Vector3(to[0], to[1], to[2]);
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    const m = new THREE.Mesh(new THREE.BoxGeometry(thickness, len, thickness), mat);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    m.castShadow = true;
    return m;
  }

  function driver(helmetCol, skinCol) {
    const g = new THREE.Group();
    g.add(part(new THREE.SphereGeometry(0.46, 12, 9), paper(skinCol || 0xe8b48b), { pos: [0, 0, 0] }));
    g.add(part(new THREE.SphereGeometry(0.52, 12, 9, 0, Math.PI * 2, 0, Math.PI * 0.62), paper(helmetCol), {
      pos: [0, 0.06, 0], outline: true, outlineAngle: 60
    }));
    // Visor.
    g.add(part(new THREE.BoxGeometry(0.62, 0.24, 0.4), paper(0x3d5a80, {
      emissive: 0x27405e, emissiveIntensity: 0.4
    }), { pos: [0, 0.02, -0.3] }));
    return g;
  }

  /**
   * Read from behind, which is the only angle that matters for a chase camera:
   * one solid body colour, a narrower cabin so the rear deck shows, and the
   * wing lifted clear of the roof so the two never merge into one slab.
   */
  function car(bodyCol, accentCol, variant) {
    variant = variant || 0;
    const g = new THREE.Group();
    const body = paper(bodyCol);
    const accent = paper(accentCol || 0xfdf6e3);
    const trim = paper(0x2f231a);

    // Hull.
    g.add(part(new THREE.BoxGeometry(3.2, 1.25, 5.2), body, { pos: [0, 1.05, 0], outline: true }));
    g.add(part(new THREE.BoxGeometry(2.8, 0.8, 1.6), body, { pos: [0, 0.9, -3.0], outline: true }));
    // Dark side skirts read as shadow and separate body from wheels.
    g.add(part(new THREE.BoxGeometry(3.34, 0.34, 4.2), trim, { pos: [0, 0.5, 0.1] }));

    // Cabin — body-coloured and narrower than the hull.
    g.add(part(new THREE.BoxGeometry(2.1, 1.05, 2.3), body, { pos: [0, 2.15, 0.45], outline: true }));
    g.add(part(new THREE.BoxGeometry(2.2, 0.16, 2.4), accent, { pos: [0, 2.74, 0.45] }));
    const glass = paper(0x2c4a6e, { emissive: 0x1d3352, emissiveIntensity: 0.35 });
    g.add(part(new THREE.BoxGeometry(1.9, 0.6, 0.16), glass, { pos: [0, 2.24, -0.72] }));
    g.add(part(new THREE.BoxGeometry(1.9, 0.6, 0.16), glass, { pos: [0, 2.24, 1.62] }));
    g.add(part(new THREE.BoxGeometry(0.16, 0.6, 1.9), glass, { pos: [-1.06, 2.24, 0.45] }));
    g.add(part(new THREE.BoxGeometry(0.16, 0.6, 1.9), glass, { pos: [1.06, 2.24, 0.45] }));

    // No driver figure: the car is a closed cockpit, and a head poking through
    // the roof read as a glitch rather than a character.

    // Cream racing stripes down the spine — the classic toy-car read.
    g.add(part(new THREE.BoxGeometry(0.36, 0.1, 5.24), accent, { pos: [-0.42, 1.69, 0], cast: false }));
    g.add(part(new THREE.BoxGeometry(0.36, 0.1, 5.24), accent, { pos: [0.42, 1.69, 0], cast: false }));

    // Rear wing: body-coloured and set back behind the cabin, so from the chase
    // camera it never merges with the cream roof into one anonymous slab.
    if (variant !== 1) {
      const wingY = variant === 2 ? 3.5 : 3.15;
      g.add(part(new THREE.BoxGeometry(2.9, 0.24, 0.85), body, { pos: [0, wingY, 3.05], outline: true }));
      g.add(part(new THREE.BoxGeometry(0.22, wingY - 2.25, 0.9), accent, { pos: [-1.5, wingY - 0.4, 3.05] }));
      g.add(part(new THREE.BoxGeometry(0.22, wingY - 2.25, 0.9), accent, { pos: [1.5, wingY - 0.4, 3.05] }));
    }
    // Per-variant bodywork so a pack of rivals doesn't read as four clones.
    if (variant === 1) {
      // Hot rod: roof scoop, no wing.
      g.add(part(new THREE.BoxGeometry(1.1, 0.5, 1.3), accent, { pos: [0, 2.95, -0.2], outline: true }));
    } else if (variant === 3) {
      // Rally: roof light bar.
      g.add(part(new THREE.BoxGeometry(2.0, 0.3, 0.35), paper(0x2f231a), { pos: [0, 2.95, -0.7] }));
      for (let i = -1; i <= 1; i++) {
        g.add(part(new THREE.SphereGeometry(0.17, 8, 6), glow(0xfff3c4, 1.3), { pos: [i * 0.62, 2.95, -0.88] }));
      }
    }

    // Lights.
    g.add(part(new THREE.SphereGeometry(0.3, 9, 7), glow(0xfff3c4, 1.3), { pos: [-0.95, 1.15, -3.7] }));
    g.add(part(new THREE.SphereGeometry(0.3, 9, 7), glow(0xfff3c4, 1.3), { pos: [0.95, 1.15, -3.7] }));
    g.add(part(new THREE.BoxGeometry(0.7, 0.34, 0.16), glow(0xff3b30, 1.1), { pos: [-1.05, 1.4, 2.62] }));
    g.add(part(new THREE.BoxGeometry(0.7, 0.34, 0.16), glow(0xff3b30, 1.1), { pos: [1.05, 1.4, 2.62] }));

    // Exhausts.
    [-0.55, 0.55].forEach((x) => {
      g.add(part(new THREE.CylinderGeometry(0.2, 0.22, 0.5, 8), paper(0x9aa5a8), {
        pos: [x, 0.72, 2.75], rot: [Math.PI / 2, 0, 0]
      }));
    });

    const wheels = [];
    [[-1.72, -1.8], [1.72, -1.8], [-1.72, 1.9], [1.72, 1.9]].forEach((p) => {
      const w = makeWheel(0.92, 0.68, accentCol || 0xfdf6e3);
      w.position.set(p[0], 0.92, p[1]);
      g.add(w);
      wheels.push(w);
    });
    g.userData.wheels = wheels;
    g.userData.kind = 'car';
    return g;
  }

  function motorcycle(bodyCol, accentCol, variant) {
    variant = variant || 0;
    const g = new THREE.Group();
    const body = paper(bodyCol);
    const accent = paper(accentCol || 0xfdf6e3);

    g.add(part(new THREE.BoxGeometry(0.85, 0.8, 3.2), body, { pos: [0, 1.3, 0], outline: true }));
    g.add(part(new THREE.CylinderGeometry(0.5, 0.36, 1.5, 7), body, {
      pos: [0, 1.55, -1.7], rot: [Math.PI / 2.4, 0, 0]
    }));
    g.add(part(new THREE.BoxGeometry(1.0, 0.5, 1.3), accent, { pos: [0, 1.8, 0.2], outline: true }));
    g.add(part(new THREE.BoxGeometry(1.9, 0.14, 0.14), paper(0x2f231a), { pos: [0, 2.0, -1.2] }));
    g.add(part(new THREE.SphereGeometry(0.3, 9, 7), glow(0xfff3c4, 1.3), { pos: [0, 1.7, -2.2] }));
    g.add(part(new THREE.CylinderGeometry(0.18, 0.24, 1.1, 8), paper(0x9aa5a8), {
      pos: [0.4, 0.95, 1.7], rot: [Math.PI / 2, 0, 0]
    }));

    const wheels = [];
    [-1.95, 1.75].forEach((z) => {
      const w = makeWheel(0.95, 0.4, accentCol || 0xfdf6e3);
      w.position.set(0, 0.95, z);
      g.add(w);
      wheels.push(w);
    });
    g.userData.wheels = wheels;

    // Rider, scaled up so they read from the chase camera.
    const rider = new THREE.Group();
    const jacket = paper(accentCol || 0xe63946);
    rider.add(part(new THREE.BoxGeometry(1.05, 1.3, 0.8), jacket, { pos: [0, 2.65, 0.25], outline: true }));
    // Bright helmet, deliberately not the body or jacket colour, so the rider
    // stays legible against the bike at chase-camera distance.
    const d = driver(0x3d5a80);
    d.position.set(0, 3.6, 0.05);
    d.scale.setScalar(1.15);
    rider.add(d);
    // Arms run shoulder → grip, so the hands sit on the handlebar (which spans
    // x = ±0.95 at y 2.0, z -1.2) instead of waving in the air behind it.
    const arm = paper(accentCol || 0xe63946);
    const glove = paper(0x2f231a);
    [-1, 1].forEach((side) => {
      rider.add(limb([side * 0.48, 3.02, 0.12], [side * 0.92, 2.06, -1.12], 0.28, arm));
      rider.add(part(new THREE.BoxGeometry(0.34, 0.3, 0.42), glove, { pos: [side * 0.94, 2.03, -1.16] }));
    });

    // Legs run hip → footrest for the same reason.
    const leg = paper(0x3d5a80);
    const boot = paper(0x2f231a);
    [-1, 1].forEach((side) => {
      rider.add(limb([side * 0.42, 2.15, 0.42], [side * 0.6, 1.05, 0.82], 0.36, leg));
      rider.add(part(new THREE.BoxGeometry(0.36, 0.26, 0.6), boot, { pos: [side * 0.6, 0.92, 0.72] }));
    });
    g.add(rider);
    g.userData.rider = rider;
    g.userData.kind = 'motorcycle';
    return g;
  }

  /** Flat wing: a 4-sided pyramid squashed thin and laid on its side. */
  function wingGeo(len, span, dir) {
    const geo = new THREE.ConeGeometry(span, len, 4);
    geo.scale(0.16, 1, 1);
    geo.rotateZ(dir * -Math.PI / 2);
    geo.translate(dir * len / 2, 0, 0);
    return geo;
  }

  function spaceship(bodyCol, accentCol, variant) {
    variant = variant || 0;
    const g = new THREE.Group();
    const body = paper(bodyCol);
    const accent = paper(accentCol || 0xfdf6e3);

    // Fuselage: cone nose (rotateX -90° points +Y down the -Z travel axis).
    g.add(part(new THREE.ConeGeometry(1.25, 4.0, 8), body, {
      pos: [0, 1.9, -2.2], rot: [-Math.PI / 2, 0, 0], outline: true
    }));
    g.add(part(new THREE.CylinderGeometry(1.25, 1.15, 3.4, 8), body, {
      pos: [0, 1.9, 1.4], rot: [Math.PI / 2, 0, 0], outline: true
    }));
    g.add(part(new THREE.CylinderGeometry(1.15, 1.35, 0.9, 8), accent, {
      pos: [0, 1.9, 3.2], rot: [Math.PI / 2, 0, 0]
    }));

    // Wings.
    const wl = new THREE.Mesh(wingGeo(3.4, 1.7, -1), accent);
    wl.position.set(-1.0, 1.6, 1.3); wl.castShadow = true; outline(wl); g.add(wl);
    const wr = new THREE.Mesh(wingGeo(3.4, 1.7, 1), accent);
    wr.position.set(1.0, 1.6, 1.3); wr.castShadow = true; outline(wr); g.add(wr);

    // Tail fin.
    const fin = new THREE.Mesh(new THREE.ConeGeometry(1.3, 2.2, 4), accent);
    fin.geometry.scale(0.16, 1, 1);
    fin.geometry.rotateY(Math.PI / 2);
    fin.position.set(0, 3.0, 2.4);
    fin.castShadow = true; outline(fin); g.add(fin);

    // Bubble canopy + pilot.
    g.add(part(new THREE.SphereGeometry(0.9, 12, 9, 0, Math.PI * 2, 0, Math.PI / 2), paper(0x8ecae6, {
      emissive: 0x4a7fa5, emissiveIntensity: 0.55, transparent: true, opacity: 0.8
    }), { pos: [0, 2.7, 0.1] }));
    const d = driver(accentCol || 0xfdf6e3);
    d.position.set(0, 2.85, 0.1);
    d.scale.setScalar(0.8);
    g.add(d);

    const thrusters = [];
    [-0.68, 0.68].forEach((x) => {
      g.add(part(new THREE.CylinderGeometry(0.46, 0.55, 0.8, 8), paper(0x655c78), {
        pos: [x, 1.9, 3.7], rot: [Math.PI / 2, 0, 0]
      }));
      const flame = part(new THREE.ConeGeometry(0.4, 2.0, 7), glow(0x8ecae6, 1.5), {
        pos: [x, 1.9, 4.8], rot: [-Math.PI / 2, 0, 0], cast: false
      });
      g.add(flame);
      thrusters.push(flame);
    });
    g.userData.thrusters = thrusters;
    g.userData.kind = 'spaceship';
    g.userData.wheels = [];
    return g;
  }

    /* ── Vehicle power-up effects ─────────────────────────────────────────── */

        /* ══════════════════════════════════════════════════════════════════════
     FISHMASTER — lake, boat, dock, rod, zone rings
     Everything here is generated at runtime. The only asset files in this
     game are the catch-card PNGs. (§10.1)
     ══════════════════════════════════════════════════════════════════════ */

  /**
   * The water's surface wash: a paper-grain tile with a few soft glints, meant
   * to be scrolled rather than simulated. No reflections, no transparency
   * stack — Race Tracks' Deep Space map already establishes that a surface
   * here can be suggested rather than simulated.
   */
  let WATERTEX = null;
  function waterTexture(flat) {
    if (WATERTEX) return WATERTEX;
    const size = 256;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    const r = U.rng(4242);

    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, size, size);

    if (!flat) {
      // Long horizontal fibres read as the drag of a current across paper.
      for (let i = 0; i < 900; i++) {
        const y = r.range(0, size), x = r.range(0, size), len = r.range(8, 34);
        g.strokeStyle = r.chance(0.5) ? 'rgba(120,140,150,0.10)' : 'rgba(255,255,255,0.75)';
        g.lineWidth = r.range(0.6, 1.8);
        g.beginPath();
        g.moveTo(x, y);
        g.quadraticCurveTo(x + len * 0.5, y + r.range(-2, 2), x + len, y);
        g.stroke();
      }
      // A scattering of cut-paper glints.
      for (let i = 0; i < 60; i++) {
        g.fillStyle = 'rgba(255,255,255,0.55)';
        const x = r.range(0, size), y = r.range(0, size), w = r.range(3, 11);
        g.beginPath();
        g.ellipse(x, y, w, w * 0.28, r.range(-0.3, 0.3), 0, Math.PI * 2);
        g.fill();
      }
    }

    WATERTEX = new THREE.CanvasTexture(c);
    WATERTEX.wrapS = WATERTEX.wrapT = THREE.RepeatWrapping;
    WATERTEX.colorSpace = THREE.SRGBColorSpace;
    WATERTEX.anisotropy = 4;
    return WATERTEX;
  }

  /* ── Hull lofting ──────────────────────────────────────────────────────────
   * The hull is one shape described by a handful of stations (cross-sections
   * down its length), and every surface — the paint bands, the bottom, the
   * gunwale — is swept from that same table.
   *
   * The previous pass stacked three separately-tapered boxes on top of each
   * other. Their fore and aft heights were hand-tuned and did not agree, so
   * every seam zigzagged; and a straight taper from transom to stem narrowed
   * the middle of the boat so hard that the benches poked out through the
   * sides. Sharing one station table makes mismatched seams impossible.
   * ────────────────────────────────────────────────────────────────────────── */

  /** Transom (+Z) to stem (-Z). `hw` is half-beam at the sheer. */
  const HULL_STATIONS = [
    { z:  3.90, hw: 2.28, y0: 0.10, y1: 2.02 },
    { z:  2.20, hw: 2.32, y0: 0.02, y1: 2.04 },
    { z:  0.40, hw: 2.24, y0: 0.06, y1: 2.10 },
    { z: -1.40, hw: 1.98, y0: 0.20, y1: 2.22 },
    { z: -2.70, hw: 1.44, y0: 0.44, y1: 2.40 },
    { z: -3.60, hw: 0.72, y0: 0.72, y1: 2.56 },
    { z: -4.05, hw: 0.16, y0: 0.96, y1: 2.66 }
  ];

  function boat(colors) {
    return RT.vessels.build('motorboat', HULL_STATIONS, colors);
  }

  /**
   * Dock and shack. Scenery with one interactive thing tied up at it — the
   * boat — so the whole structure is static and merges with everything else.
   */
  function dock(colors) {
    const c = colors || {};
    const g = new THREE.Group();
    const plank = paper(c.dock || 0x7a5a3a);
    const post  = paper(c.dark || 0x5c3a18);

    for (let i = 0; i < 9; i++) {
      g.add(part(new THREE.BoxGeometry(5.4, 0.22, 0.78), plank,
                 { pos: [0, 0, -i * 0.92], receive: true }));
    }
    for (const x of [-2.3, 2.3]) {
      for (const z of [0.2, -3.5, -7.3]) {
        g.add(part(new THREE.BoxGeometry(0.38, 2.4, 0.38), post, { pos: [x, -1.2, z] }));
      }
    }

    // Shack — a box, a pitched roof, a door. Pure scenery.
    const shack = new THREE.Group();
    shack.add(part(new THREE.BoxGeometry(4.6, 3.2, 4.0), paper(c.shack || 0x9c6b45), { pos: [0, 1.6, 0] }));
    shack.add(part(new THREE.ConeGeometry(3.9, 1.7, 4), paper(c.dark || 0x5c3a18),
                   { pos: [0, 4.0, 0], rot: [0, Math.PI / 4, 0] }));
    shack.add(part(new THREE.BoxGeometry(1.1, 2.0, 0.14), paper(c.dark || 0x5c3a18), { pos: [0, 1.0, 2.03] }));
    shack.position.set(0, 0.1, -9.6);
    g.add(shack);

    ink(g);
    setShadow(g, true, true);
    return g;
  }

  /**
   * A fish hook: eye, straight shank, the bend, a point rising back up beside
   * the shank, and a barb on it.
   *
   * It used to be a single arc of torus, which is a hook the way a semicircle
   * is a question mark — the shape that actually reads is the point coming
   * back UP past the shank.
   */
  /**
   * The bait, sitting on the hook.
   *
   * Only the secret bait has artwork, so each one is described in data.js as a
   * shape and two colours and built here out of primitives - which is all a
   * lure is: a body and a highlight. Everything is drawn around the origin so
   * it can be dropped straight onto the hook's bend.
   */
  function baitModel(look, k) {
    // Model in inches, then scale once at the suspension point. Three baits
    // sit on the bend of the ordinary hook. The metal lures carry their own
    // terminal tackle and start at the eye that takes the line.
    const o=look||{}, T=THREE, V=T.Vector3, C=T.Color;
    const kind=['worm','minnow','spinner','plug','beadrig'].includes(o.kind)?o.kind:'worm';
    const inch=RT.game?.CFG?.UNITS_PER_IN || .0488;
    const root=new T.Group();
    root.scale.setScalar((k||1)*inch);
    root.name='Bait • '+kind;
    root.userData.kind=kind;
    if(kind==='minnow'){
      // Same fins, scale texture, gill plates and flexible tail as the catch.
      // Set the shoulder on the wire just ahead of the dorsal fin.
      const f=RT.catches.fish('golden_shiner',3.5);
      f.name='Live shiner';
      f.rotation.z=.075;
      f.position.set(.98,-.375,0).applyQuaternion(f.quaternion);
      f.children[0].userData.sceneryShared=true;
      f.children[0].userData.noInk=true;
      root.add(f);
      return root;
    }

    // One indexed surface per bait. Cache only the current palette of each
    // design. A fresh Mesh keeps the morph weights separate on every rod.
    const cache=baitModel.templates||(baitModel.templates=new Map());
    const palette=[o.color,o.color2].join('/');
    let asset=cache.get(kind);
    if(!asset||asset.palette!==palette){
      const P=[],F=[],RGB=[],flex=[];
      const pi=Math.PI, tau=2*pi, sin=Math.sin, cos=Math.cos;
      const sat=x=>Math.max(0,Math.min(1,x));
      const blend=(a,b,t)=>new C(a).lerp(new C(b),sat(t));
      const rim=0xdbe9ec, chrome=0xb6c9cf, brass=0xe1a256, dark=0x293642;
      // u follows the length and v goes around the section. Sharing the
      // last strip with the first avoids a seam across the polished metal.
      function grid(n,m,sample,closed=true){
        const start=P.length/3, stride=closed?m:m+1;
        for(let i=0;i<=n;i++)for(let j=0;j<stride;j++){
          const [x,y,z,tint,sway=0]=sample(i/n,j/m,i,j);
          const c=tint.isColor?tint:new C(tint);
          P.push(x,y,z);RGB.push(c.r,c.g,c.b);flex.push(sway);
          if(i===n||j===m)continue;
          const a=start+i*stride+j, b=start+i*stride+(j+1)%stride;
          F.push(a,b,a+stride,b,b+stride,a+stride);
        }
      }
      function oval(x,y,z,w,h,d,tint,n=14,m=9){
        grid(m,n,(u,v)=>{
          const a=tau*v, s=sin(pi*u), c=cos(pi*u);
          const color=typeof tint==='function'?tint(c,cos(a)*s,sin(a)*s):tint;
          return [x+w*s*cos(a),y+h*c,z+d*s*sin(a),color];
        });
      }
      function eye(y,r,wire,angle=0,tint=chrome){
        grid(28,8,(u,v)=>{
          const h=r+wire*cos(tau*v), x=h*cos(tau*u), z=wire*sin(tau*v);
          return [x*cos(angle)+z*sin(angle),y+h*sin(tau*u),z*cos(angle)-x*sin(angle),
            new C(tint).multiplyScalar(.78+.28*cos(2*tau*u+.3)+.17*sin(tau*v))];
        });
      }
      function sweep(points,n,m,section){
        const path=new T.CatmullRomCurve3(points.map(p=>new V(...p)));
        const frames=path.computeFrenetFrames(n,false), center=new V(), p=new V();
        grid(n,m,(u,v,i,j)=>{
          if(j===0) path.getPointAt(u,center);
          const [radius,c,sway]=section(u,tau*v);
          p.copy(center).addScaledVector(frames.normals[i],radius*cos(tau*v))
            .addScaledVector(frames.binormals[i],radius*sin(tau*v));
          return [p.x,p.y,p.z,c,sway];
        });
      }
      const wire=(points,r,color=chrome,n=12)=>sweep(points,n,7,()=>[r,color]);
      // Bound metal collar, braided thread or a glass spacer along the stem.
      function band(y,h,r,tint) {
        grid(4,18,(u,v,i)=>{
          const w=r*[.02,.94,1,.94,.02][i];
          return [w*cos(tau*v),y+h*[.5,.5,0,-.5,-.5][i],w*sin(tau*v),tint];
        });
      }
      function bend(y,azimuth,size){
        const nodes=[[0,.05],[0,-.14],[.046,-.251],[.16,-.3],[.298,-.231],
          [.334,-.095],[.326,.004],[.278,.13]];
        sweep(nodes.map(([x,h])=>[size*x*cos(azimuth),y+h*size,size*x*sin(azimuth)]),
          26,8,(u,a)=>[.018*size*(1-.97*sat((u-.76)/.24)),blend(dark,rim,.37+.31*sin(a))]);
      }
      if(kind==='worm'){
        // One tapered skin along a loose S, pinched at each annulus. The
        // thicker, paler saddle lies just behind the short end of the worm.
        const path=[[-.34,.475,.028],[-.5,.27,.012],[-.41,.056,-.034],
          [-.18,-.038,-.012],[0,0,0],[.209,.055,.047],[.31,-.141,.077],
          [.154,-.46,.061],[-.137,-.77,-.03],[-.183,-1.04,-.03],
          [.06,-1.32,.09],[.253,-1.577,.14],[.198,-1.82,.072],[.048,-1.885,.048]];
        const red=blend(o.color||0x8a5340,0xc34a47,.56), furrow=o.color2||0x5f3729;
        sweep(path,224,14,(u,a)=>{
          const collar=sat((u-.165)*80)*sat((.276-u)*80);
          const groove=(.5+.5*cos(56*tau*u))**2*(1-.93*collar);
          const taper=Math.sqrt(sat(u*24)*sat((1-u)*19));
          const r=(.097-.031*u+.011*collar-.006*groove)*taper;
          const c=blend(red,0xf7af86,.15+.42*collar+.13*sin(a+.58))
            .lerp(new C(furrow),.31*groove+.1*(1-sin(a+u*7)));
          return [r,c,sat((u-.42)/.58)**1.8];
        });
      }else if(kind==='plug'){
        // Stink bait is pressed dough. The camera can see the finger dents,
        // torn surface, bits of grain and coarse crumbs from either side.
        const meal=o.color||0x6b5a34, bran=o.color2||0x3d3320, crumbs=[];
        grid(36,56,(u,v,i,j)=>{
          const x=sin(pi*u)*cos(tau*v), y=cos(pi*u), z=sin(pi*u)*sin(tau*v);
          const dough=1+.068*sin(6*x+5*z)*cos(4*y)-.084*cos(8*y-2*x)*sin(4*z)+.057*y;
          const grain=sin(33*y+25*z)*sin(21*x-17*y)+.62*cos(71*x-28*y+19*z);
          const r=dough+.032*grain;
          const p=[.46*x*r,.418*y*r,.43*z*r];
          const c=blend(meal,0xe48b38,.27+.095*grain+.138*sin(9*x-6*z))
            .lerp(new C(bran),sat(.09-.18*grain));
          if(i>2 && i<34 && (i*17+j*37+i*j)%47===4)crumbs.push(p);
          return [...p,c];
        });
        crumbs.forEach(([x,y,z],i)=>{
          const size=.012+.018*(.5+.5*sin(i*7.1));
          oval(x,y,z,size*1.26,size*.85,size,i%4===1?0x81481f:i%4===2?0x4b301b:0xf3bc62,6,4);
        });
      }else if(kind==='spinner'){
        // A stamped silver spoon. Both curved faces share the punched-hole
        // rims and turned edge. The links pass through real openings.
        const L=2.75, hole=.054, offset=.109, top=.228;
        const depths=[0,.005,.016,.033];
        for(const h of [offset,L-offset]){
          if(h>L/2)for(let j=1;j<44;j++)depths.push(.163+(L-.326)*j/44);
          for(let j=0;j<=12;j++)depths.push(h-hole*cos(pi*j/12));
        }
        depths.push(L-.033,L-.016,L-.005,L);
        const n=depths.length-1;
        const nickel=o.color||0xd8dce2, accent=o.color2||0xc9e04a;
        function blade(i,side,v,face,edge=false){
          const depth=depths[i], u=depth/L;
          const w=Math.sqrt(u*(1-u))*(.686+.642*u);
          const d=Math.min(depth,L-depth)-offset;
          const gap=Math.sqrt(Math.max(0,hole*hole-d*d));
          const x=side*(gap+v*(w-gap)), s=w?x/w:0;
          const bowl=.145*(sin(pi*u)-sin(pi*offset/L));
          const crown=.128*(1-s*s)*sin(pi*u);
          const twist=x*(u-.53)*.39;
          const hammer=.004*sin(u*80+sin(s*9))*cos(26*x+sin(u*92))*sin(pi*u);
          const z=bowl+crown+twist+hammer+.017*face;
          const ribbon=.69+.24*cos(9*s-5*u+.6)+.17*cos(19*s+8*u);
          const c=blend(0x4f7087,nickel,ribbon)
            .lerp(new C(0xfff9d8),.23*sat(1-Math.abs(s+u*.52-.57)*9));
          const slash=.676+.163*cos(pi*u);
          if(u>.105 && u<.918 && s>slash-.066 && s<slash+.123){
            c.copy(new C(s<slash-.014?0x254a53:accent));
          }
          if(Math.abs(s)>.946||edge)c.set(0xf5f9f8);
          if(gap>0&&v<.045)c.set(0x658294);
          return [x,-top-depth,z,c];
        }
        for(const side of [-1,1]){
          for(const face of [-1,1])grid(n,22,(_,v,i)=>blade(i,side,v,face),false);
          grid(n,1,(_,v,i)=>blade(i,side,1,2*v-1,true),false);
          for(const begin of [4,n-16]){
            grid(12,1,(_,v,i)=>blade(begin+i,side,0,2*v-1,true),false);
          }
        }
        eye(0,.077,.016);
        eye(-.192,.145,.016,pi/2);
        eye(-3.014,.145,.016,pi/2);
        eye(-3.20,.071,.016);
        wire([[0,-3.254,0],[0,-3.445,0],[0,-3.67,0]],.024,chrome,6);
        for(let j=0;j<3;j++)bend(-3.63,.28+j*tau/3,.96);
        band(-3.403,.184,.041,0xc84128);
        for(let j=0;j<4;j++)band(-3.449+j*.036,.012,.044,0x721c14);
      }else{
        // A weighted lake trout rig. The wire runs continuously through
        // the brass spacer, glass bead, enameled head and tied streamer.
        const olive=o.color||0x3b4436, charcoal=o.color2||0x22281f;
        eye(0,.077,.019);
        wire([[0,-.068,0],[0,-1.4,0],[0,-2.55,0]],.025,chrome,6);
        band(-.124,.069,.061,brass);
        oval(0,-.274,0,.132,.134,.132,h=>blend(0x941e13,0xff7953,.5+.44*h),18,12);
        band(-.413,.058,.083,brass);
        for(let j=0;j<3;j++)band(-.46-j*.054,.046,.115+.034*j,chrome);
        oval(0,-.873,0,.332,.408,.306,(h,x)=>{
          const c=blend(olive,0xdce9d6,.48-.56*x+.24*sin(h*7));
          return c.lerp(new C(charcoal),sat((x-.16)*1.7)).multiplyScalar(.98+.11*cos(34*h+6*x));
        },32,24);
        for(const s of [-1,1]){
          oval(-.04,-.784,.293*s,.109,.109,.029,0x14232b);
          oval(-.04,-.784,.314*s,.092,.092,.025,0xf0ad3a);
          oval(-.05,-.781,.333*s,.060,.066,.018,0x0f1b23);
          oval(-.073,-.752,.348*s,.019,.019,.01,0xfff9da,8,5);
        }
        band(-1.274,.184,.167,brass);
        band(-1.392,.197,.146,0xb23224);
        for(let i=0;i<6;i++)band(-1.313-i*.03,.015,.15,0xf57243);
        bend(-2.49,0,1.62);
        const fibers=[0xd7edce,0xfff5db,0x91a779,0xd7d993,olive,0xf8faf1,0x739784,0xffc65c];
        for(let i=0;i<22;i++){
          const a=i*tau/22, reach=2.315+.29*cos(i*2.9)+.14*sin(i*1.58);
          const r=.393+.086*sin(i*3.7);
          const p=(t,d,turn)=>[d*cos(a+turn),-1.42-t*reach,d*sin(a+turn)];
          const path=[p(0,.092,0),p(.12,.203,.04),p(.37,r*.77,.117),
            p(.72,r,.04*cos(i)),p(1,r+.048,.19*sin(i))];
          sweep(path,13,6,(u,b)=>{
            const c=blend(fibers[i%8],0xfff8de,.14+.33*u+.097*cos(b));
            return [.024*(1-.87*u*u),c,u*u];
          });
        }
      }

      const geo=new T.BufferGeometry();
      geo.setIndex(F);
      geo.setAttribute('position',new T.Float32BufferAttribute(P,3));
      geo.setAttribute('color',new T.Float32BufferAttribute(RGB,3));
      geo.computeVertexNormals();
      // End motion is local to the worm's free tail or the jig filaments.
      // The eye, the wire and the bait's attachment point stay fixed.
      if(kind==='worm'||kind==='beadrig'){
        geo.morphTargetsRelative=true;
        geo.morphAttributes.position=[0,pi/2].map(phase=>{
          const a=new Float32Array(P.length);
          for(let i=0;i<flex.length;i++)if(flex[i]){
            const t=phase+P[3*i+1]*2+P[3*i]*.89;
            a[3*i]=.185*flex[i]*sin(t);
            a[3*i+2]=.109*flex[i]*cos(t);
          }
          return new T.BufferAttribute(a,3);
        });
      }
      geo.computeBoundingSphere();
      const [roughness,metalness]=({worm:[.32,0],plug:[.74,0],
        spinner:[.215,.41],beadrig:[.32,.2]})[kind];
      const mat=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness,metalness});
      asset={geo,mat,palette};
      cache.set(kind,asset);
    }
    const bait=new T.Mesh(asset.geo,asset.mat);
    bait.name=({worm:'Threaded worm',plug:'Stink bait',spinner:'Silver spoon',beadrig:'Deep rig'})[kind];
    bait.userData.sceneryShared=true;
    bait.userData.noInk=true;
    root.add(bait);
    return root;
  }

  function fishHook(scale, colors) {
    const c = colors || {};
    const k = scale || 1;
    const g = new THREE.Group();
    const steel = paper(c.hook || 0xb8bcc2, { noMap: true, roughness: 0.45 });

    /* A J, built in the XY plane and hanging from the eye at the origin.
     *
     * The bend used to be a torus with arc = PI and no rotation. THREE starts
     * a torus arc at +X and sweeps it counter-clockwise, so 0..PI is the
     * UPPER half of the circle - the bend curled up over the shank instead of
     * under it, and the hook came out as an upside-down J. Rotating the arc by
     * PI about Z maps it to the lower half, which is where the bottom of a
     * hook actually is.
     */
    const R = 0.055 * k;          // bend radius; the gape is 2R
    const shankY = -0.22 * k;     // where the shank ends and the bend begins

    // Eye, for the line.
    g.add(part(new THREE.TorusGeometry(0.026 * k, 0.007 * k, 9, 28), steel,
               { pos: [0, 0.014 * k, 0], cast: false }));

    // Shank: straight down from under the eye to the top of the bend.
    g.add(part(new THREE.CylinderGeometry(0.0085 * k, 0.0085 * k, 0.22 * k, 10), steel,
               { pos: [0, shankY / 2, 0], cast: false }));

    /* The bend. Centred half a gape out from the shank, so the arc runs from
       the foot of the shank, round the bottom, and back up to the far side. */
    g.add(part(new THREE.TorusGeometry(R, 0.0085 * k, 9, 24, Math.PI), steel,
               { pos: [R, shankY, 0], rot: [0, 0, Math.PI], cast: false }));

    /* The point: a straight spike off the far side of the bend, rising sharply
       and leaning back in toward the shank, tapering to a tip. This is the bit
       that makes it read as a hook rather than a bent wire. */
    const PT = 0.13 * k;
    const lean = 0.22;                        // radians, tipped toward the shank
    g.add(part(new THREE.CylinderGeometry(0.0015 * k, 0.0085 * k, PT, 5), steel,
               { pos: [2 * R - Math.sin(lean) * PT / 2, shankY + Math.cos(lean) * PT / 2, 0],
                 rot: [0, 0, lean], cast: false }));

    // Barb: a small flare just below the tip, pointing back down the point.
    g.add(part(new THREE.ConeGeometry(0.011 * k, 0.028 * k, 4), steel,
               { pos: [2 * R - Math.sin(lean) * PT * 0.72,
                       shankY + Math.cos(lean) * PT * 0.72, 0],
                 rot: [Math.PI, 0, lean - 0.5], cast: false }));
    return g;
  }

  /**
   * A spinning outfit, built along +Y so the whole thing bends about X.
   *
   * Bottom to top: cork butt, reel seat with the reel hanging UNDER the blank
   * where a spinning reel goes, then a tapered blank through a run of guides
   * that get smaller toward the tip. The blank is a chain of pivots so it can
   * curve under load rather than hinge in one place.
   */
  /* ── The small boats ──────────────────────────────────────────────────
     Same station-table hulls as the motorboat, so they sit in the water the
     same way and take the same ink. A canoe is pointed at both ends and open;
     a kayak is lower, decked, with a cockpit. Both face -Z like the boat. */
  /* Sixteen feet of canoe: most of the length of the motorboat, and deep
     enough in the middle to sit in. The first one was two-thirds this size
     and read as a dinghy. */
  const CANOE_STATIONS = [
    { z:  3.90, hw: 0.10, y0: 0.72, y1: 1.30 },
    { z:  2.95, hw: 0.52, y0: 0.34, y1: 1.14 },
    { z:  1.45, hw: 0.92, y0: 0.12, y1: 1.04 },
    { z:  0.00, hw: 1.04, y0: 0.06, y1: 1.00 },
    { z: -1.45, hw: 0.92, y0: 0.12, y1: 1.04 },
    { z: -2.95, hw: 0.52, y0: 0.34, y1: 1.14 },
    { z: -3.90, hw: 0.10, y0: 0.72, y1: 1.30 }
  ];
  const KAYAK_STATIONS = [
    { z:  2.45, hw: 0.06, y0: 0.30, y1: 0.50 },
    { z:  1.80, hw: 0.30, y0: 0.12, y1: 0.48 },
    { z:  0.80, hw: 0.50, y0: 0.04, y1: 0.46 },
    { z:  0.00, hw: 0.54, y0: 0.02, y1: 0.46 },
    { z: -0.80, hw: 0.50, y0: 0.04, y1: 0.46 },
    { z: -1.80, hw: 0.30, y0: 0.12, y1: 0.48 },
    { z: -2.45, hw: 0.06, y0: 0.30, y1: 0.50 }
  ];

  function canoe(colors) {
    return RT.vessels.build('canoe', CANOE_STATIONS, colors);
  }

  function kayak(colors) {
    return RT.vessels.build('kayak', KAYAK_STATIONS, colors);
  }

  /**
   * The vessel you own, as a model - or nothing at all on foot. The game
   * swaps this in for the boat wherever the boat used to be, so the thing
   * tied at the dock is the thing you can actually take out.
   */
  function vesselModel(id, colors) {
    if (id === 'canoe') return canoe(colors);
    if (id === 'kayak') return kayak(colors);
    if (id === 'motorboat') return boat(colors);
    const none = new THREE.Group();
    none.visible = false;
    return none;
  }

  /**
   * A HANDHELD net: a short wooden handle, a steel hoop and a mesh bag, held
   * in the hand the way the rod is. Nothing hangs from it - there is no line
   * and no float - so it is its own rig rather than a rod with a hoop on the
   * end. `userData.dip` (0..1, set by the scene during a scoop) tips it down
   * into the water and back.
   */
  function netRig(colors) {
    const c = colors || {};
    const g = new THREE.Group();
    const wood  = paper(0xb08d5c);
    const grip  = paper(0x4a3a2a, { noMap: true });
    const pivot = new THREE.Group();
    pivot.position.y = 0.1;
    pivot.add(part(new THREE.CylinderGeometry(0.022, 0.027, 1.5, 8), wood, { pos: [0, 0.75, 0] }));
    // Continue to the near hand below the view even at full reach.
    pivot.add(part(new THREE.CylinderGeometry(0.033, 0.035, 2.7, 12), grip, { pos: [0, -0.95, 0] }));
    /* The hoop stands off the end of the handle like a racket head, and the
       bag hangs from it toward the water (-Z once the rig is raked out). Both
       live in one group so the scene can ask where the hoop IS - which is how
       the scoop knows how far to reach down to put it in the water. */
    const head = new THREE.Group();
    head.position.y = 1.92;
    g.userData.drain = RT.gear.bowl(pivot,head);
    pivot.add(head);

    const { netFish, netLitter } = RT.catches.net(head);

    g.add(pivot);
    g.userData.segs = [pivot];
    g.userData.tip = pivot;
    g.userData.net = true;
    g.userData.head = head;
    g.userData.netFish = netFish;
    g.userData.netLitter = netLitter;
    // The scene expects these on every rig. Empty and hidden: nothing on a line.
    const none = () => { const o = new THREE.Group(); o.visible = false; return o; };
    g.userData.bobber = none(); g.userData.hook = none(); g.userData.baitHold = none();
    return g;
  }

  function rodRig(colors) {
    const c = colors || {};
    const g = new THREE.Group();
    const L=c.rodLook||{};
    const blankMat=new THREE.MeshStandardMaterial({color:L.blank||c.rod||0x2f2a26,
      metalness:L.cork?.2:.37,roughness:L.cork?.43:.24});
    const metalMat=new THREE.MeshStandardMaterial({color:L.reel||c.reelBody||0x8d949c,metalness:.51,roughness:.26});
    const darkMat=new THREE.MeshStandardMaterial({color:L.wrap||c.dark||0x33302c,metalness:.25,roughness:.35});
    // Keep all seven bend pivots and the exact last tip station. The reel
    // and guides use these same pivots so the line follows the blank.
    const segs=[];
    let parent=g;
    for(let i=0;i<7;i++){
      const pivot=new THREE.Group();
      pivot.position.y=i===0?.16:.44;
      const r=.033-i*.00365;
      pivot.add(part(new THREE.CylinderGeometry(r-.00365,r,.444,24),
        blankMat,{pos:[0,.22,0]}));
      parent.add(pivot);parent=pivot;segs.push(pivot);
    }
    g.userData.segs = segs;
    g.userData.tip = parent;

    /* ── Line and float ────────────────────────────────────────────────── */
    const lineGeo = new THREE.BufferGeometry();
    // Several points so the line can hang rather than being a taut stick.
    lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(24 * 3), 3));
    const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: c.line || 0xf4f4f0, transparent:true, opacity:.82 }));
    line.frustumCulled = false;
    g.add(line);
    g.userData.line = line;

    // Physical tackle stays at native scale throughout the cast. The parent
    // origin is the top attachment of the float, swivel or magnet.
    const u=g.userData, inch=RT.game?.CFG?.UNITS_PER_IN || .0488;
    const kind=c.baitLook?.kind, live=kind==='minnow';
    const bob=u.bobber=new THREE.Group();
    const useFloat=u.useFloat=c.float!==false;
    const floatBody=u.floatBody=new THREE.Group();
    bob.add(floatBody);
    const finish=(color,metalness=.2,roughness=.29)=>new THREE.MeshStandardMaterial({color,metalness,roughness});
    const nickel=finish(0xced3ce,.61,.24), graphite=finish(0x343639,.42);
    const ring=(g,r,d,y,mat)=>g.add(part(new THREE.TorusGeometry(r,d,8,24),mat,{pos:[0,y,0],cast:false}));
    const tube=(g,a,b,top,end,mat)=>g.add(part(new THREE.CylinderGeometry(a,b,top-end,20),mat,
      {pos:[0,(top+end)*.5,0],cast:false}));
    const marker=finish(c.bobber||0xf7371e,.04,.23);
    marker.emissive.setHex(0x9a1d04);
    const pearl=finish(0xfff3d4,.06,.34);
    const top=live?.11:.088, R=live?.036:.029;
    const exit=useFloat?top+R*1.66:.041;
    u.waterline=useFloat?top:0;
    if(useFloat){
      // Turned balsa slip float, lacquered upper shoulder, tip, stop bead
      // and brass ferrules at either end of the through-line.
      const axis=finish(0x1c2726,.26), gilt=finish(0xe8a44c,.49);
      tube(floatBody,.004,.005,0,-exit,axis);
      tube(floatBody,.0065,.0069,-.006,-top*.6,marker);
      tube(floatBody,.0068,.0069,-.022,-.034,new THREE.MeshBasicMaterial({color:0xffee6a}));
      tube(floatBody,.007,.007,-.036,-.042,axis);
      tube(floatBody,.0062,.0062,0,-.006,gilt);
      tube(floatBody,.0062,.0062,.008-exit,-exit,gilt);
      function hull(profile,mat) {
        const points=profile.map(([r,h])=>new THREE.Vector2(r*R,h*R-top));
        floatBody.add(part(new THREE.LatheGeometry(points,32),mat,{cast:false}));
      }
      hull([[.13,-1.42],[.29,-1.29],[.56,-1.04],[.79,-.77],[.93,-.48],[.99,-.21],[1,0]],pearl);
      hull([[1,0],[1,.11],[.97,.28],[.89,.49],[.75,.68],[.57,.84],[.35,.95],[.15,1]],marker);
      tube(floatBody,R*1.006,R*1.006,.003-top,-.001-top,axis);
      tube(floatBody,R*.999,R,.006-top,.003-top,gilt);
      const bead=part(new THREE.SphereGeometry(.0069,14,9),marker,{pos:[0,-.004,0],cast:false});
      floatBody.add(bead);
      // Give the actual lacquered stem enough coverage at range. Magnify
      // just the turned float about its water contact. The leader, shot,
      // hook and fish keep their true dimensions. Bound the visible wet
      // skirt so the enlarged keel never extends down through the catch.
      floatBody.name='Balsa slip float';
      const skirt={value:0};
      const finishFloat=shader=>{
        shader.uniforms.wetSkirt=skirt;
        shader.vertexShader='varying float floatY;\n'+shader.vertexShader.replace(
          '#include <begin_vertex>', '#include <begin_vertex>\nfloatY=(modelMatrix*vec4(position,1.)).y;');
        shader.fragmentShader='uniform float wetSkirt; varying float floatY;\n'+shader.fragmentShader.replace(
          '#include <opaque_fragment>',`
            if(wetSkirt>0. && floatY<0.){
              if(-floatY>wetSkirt) discard;
              outgoingLight=mix(outgoingLight,vec3(.043,.106,.092),.45+.49*smoothstep(0.,wetSkirt,-floatY));
            }
            #include <opaque_fragment>`);
      };
      for(const mesh of floatBody.children){
        mesh.material.onBeforeCompile=finishFloat;
        mesh.material.fog=false;
      }
      u.floatView=(pixel,amount,pivot,contrast,wet)=>{
        const gain=amount*(contrast?21:15)*pixel/top;
        const scale=Math.hypot(1,gain);
        floatBody.scale.setScalar(scale);
        floatBody.position.y=(scale-1)*pivot;
        skirt.value=wet?Math.max(.027,1.46*pixel):0;
        bob.userData.surfaceRadius=wet?R*scale:0;
        u.leader.material.opacity=wet?.39:.78;
        line.material.opacity=wet?.64:.82;
      };
    }
    // Live bait can be dressed two ways. On a deep cast, a bored egg
    // sinker slides down the running line to a glass bead and barrel swivel.
    const swivel=useFloat ? new THREE.Group() : floatBody;
    const weight=useFloat ? .061 : 0;
    if(useFloat){
      u.weightedBody=swivel;
      swivel.name='Sliding sinker and swivel';
      swivel.visible=false;
      bob.add(swivel);
      const steel=finish(0x697174,.74,.32);
      swivel.add(part(new THREE.SphereGeometry(.0145,24,16),steel,
        {pos:[0,-.024,0],scale:[1,1.55,1],cast:false}));
      tube(swivel,.003,.003,0,-weight,graphite);
      ring(swivel,.0036,.0014,-.002,nickel);
      swivel.add(part(new THREE.SphereGeometry(.007,16,10),finish(0xa64321,.23),
        {pos:[0,-.053,0],cast:false}));
    }
    ring(swivel,.006,.0015,-weight-.006,nickel);
    tube(swivel,.004,.004,-weight-.011,-weight-.03,nickel);
    tube(swivel,.006,.006,-weight-.014,-weight-.027,graphite);
    ring(swivel,.006,.0015,-weight-.035,nickel);
    const trace=u.dropper=new THREE.Group();
    trace.position.y=-exit;bob.add(trace);
    const length=useFloat?(live?18:15)*inch:(kind==='plug'?10:5)*inch;
    const hookScale=kind==='worm'?.133:.192;
    const integral=u.integral=kind==='spinner'||kind==='beadrig';
    const hook=u.hook=fishHook(hookScale,c);
    const baitHold=u.baitHold=new THREE.Group();
    const bait=c.baitLook?baitModel(c.baitLook,1):null;
    if(bait)baitHold.add(bait);
    const end=u.tie=new THREE.Group();
    trace.add(end);end.add(hook,baitHold);
    hook.position.y=-.04*hookScale;
    hook.visible=!integral;
    if(!integral)baitHold.position.set(.055*hookScale,-.315*hookScale,0);
    const shiner=bait?.getObjectByName('Live shiner');
    const flex=bait?.children[0]?.morphTargetInfluences;
    const cord=u.leader=new THREE.Line(new THREE.BufferGeometry().setAttribute('position',
      new THREE.BufferAttribute(new Float32Array(13*3),3).setUsage(THREE.DynamicDrawUsage)),
      new THREE.LineBasicMaterial({color:0xe7f6ee,transparent:true,opacity:.78}));
    // Draw the submerged line before the translucent lake so the water
    // tints it just as it does the shot and hook.
    u.mono=line.material.color.clone();
    u.traceColor=cord.material.color.clone();
    u.backlit=new THREE.Color(0x344e54);
    cord.renderOrder=-3;
    cord.frustumCulled=false;trace.add(cord);
    // The longitudinal slot in a crimped split shot faces outwards.
    if(useFloat||kind==='plug'){
      const shot=u.shot=new THREE.Group();
      const r=live?.0105:useFloat?.008:.014;
      const lead=finish(0x747878,.43,.39);
      if(useFloat){
        shot.add(part(new THREE.SphereGeometry(r,24,16,-Math.PI*.454,Math.PI*1.908),lead));
        shot.add(part(new THREE.SphereGeometry(.91*r,18,12),graphite));
        shot.rotation.y=.46;
      }else{
        shot.add(part(new THREE.SphereGeometry(r,20,14),lead,{scale:[1,1.6,1]}));
        tube(shot,.005,.005,-r*1.57,-r*2.28,marker);
      }
      trace.add(shot);
    }
    // The same world-space line drives the tip and the hook. Let it
    // disappear into the lake gradually instead of drawing a white stripe
    // through many metres of water.
    for(const strand of [line,cord]){
      strand.material.onBeforeCompile=shader=>{
        shader.vertexShader='varying float monoY;\n'+shader.vertexShader.replace(
          '#include <begin_vertex>', '#include <begin_vertex>\nmonoY=(modelMatrix*vec4(position,1.)).y;');
        shader.fragmentShader='varying float monoY;\n'+shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          'diffuseColor.a *= 1.-smoothstep(.02,1.15,-monoY); if(diffuseColor.a<.005)discard;\n#include <opaque_fragment>');
      };
    }
    u.reach=exit+length;
    u.setFloat=enabled=>{
      if(!useFloat || enabled===u.useFloat)return;
      u.useFloat=enabled;
      const out=enabled ? exit : weight+.041;
      trace.position.y=-out;
      u.reach=out+length;
      u.shot.visible=enabled;
      if(!enabled)u.floatView(0,0,top,false,false);
    };
    u.poseTrace=function(time,trail,drift,still,loaded,drop){
      // The weighted lower trace swings behind the float on the drive.
      // Air drag curves it gently. Under load the hook and shot hang true.
      const bow=loaded?0:(.009*Math.sin(time*2.5)*drift+.057*trail);
      // As the stop seats, the through-line can be several feet longer
      // than the compact casting trace. Keep it plumb as the float rocks.
      if(drop!=null)trace.quaternion.copy(bob.quaternion).invert();
      else trace.rotation.set(loaded?0:(-.38*trail+.061*drift*Math.sin(time*3.2)),0,0);
      const path=cord.geometry.attributes.position;
      const deflect=t=>bow*Math.sin(t*Math.PI);
      const stretch=drop ?? (length-2.47*bow*bow/length);
      for(let i=0;i<path.count;i++){
        const t=i/(path.count-1);
        path.setXYZ(i,0,-stretch*t,deflect(t));
      }
      path.needsUpdate=true;
      end.position.set(0,-stretch,0);
      if(u.shot){
        const t=U.clamp(1-6*inch/Math.max(.01,stretch),.17,.93);
        u.shot.position.set(0,-stretch*t,deflect(t));
      }
      const action=still?0:.86;
      if(shiner)RT.catches.swim(shiner,time,.53*action);
      if(flex?.length>=2&&(kind==='worm'||kind==='beadrig')){
        flex[0]=Math.sin(time*5)*action;
        flex[1]=Math.cos(time*5)*action;
      }
      baitHold.rotation.y=action*(kind==='spinner'?.78:.17)*Math.sin(time*3.85);
      baitHold.rotation.z=integral?.12*action*Math.sin(time*2.77):0;
    };
    u.poseTrace(0,0,0,true,false);

    // A single-sided recovery magnet. Work in millimetres below and keep
    // the parent at unit scale. Its origin is where the line meets the eye.
    const magnet = new THREE.Group();
    magnet.name = 'magnet';
    magnet.visible = false;
    bob.add(magnet);
    g.userData.magnet = magnet;
    (function buildMagnet() {
      const mm = (RT.game?.CFG?.UNITS_PER_IN || .0488) / 25.4;
      const data = magnet.userData;
      data.eye = new THREE.Vector3();
      data.contact = new THREE.Vector3();
      // Body diameter, cup depth, forged eye diameter, enamel and trim.
      // The optional middle upgrade wears blue. The heavy has a dark
      // casing with a pair of orange bands so it reads even at a distance.
      const sizes = [
        [75, 18, 44, 0xee3621, 0xff6541],
        [90, 21, 52, 0x127eac, 0x69dfff],
        [120, 27, 64, 0x253344, 0xff9122]
      ];
      const steel = new THREE.MeshStandardMaterial({
        color: 0xe1eaef, metalness: .52, roughness: .255, emissive: 0x181d20
      });
      const cupFinish = new THREE.MeshStandardMaterial({
        vertexColors: true, metalness: .34, roughness: .29, emissive: 0x090c0e
      });
      // Darken the eye as it first breaks through the murky surface.
      // Only the recovery magnet uses these two materials.
      data.wet={value:false};
      for(const material of [steel,cupFinish]){
        material.onBeforeCompile=shader=>{
          shader.uniforms.wetMagnet=data.wet;
          shader.vertexShader='varying float eyeY;\n'+shader.vertexShader.replace(
            '#include <begin_vertex>', '#include <begin_vertex>\neyeY=(modelMatrix*vec4(position,1.)).y;');
          shader.fragmentShader='uniform bool wetMagnet; varying float eyeY;\n'+shader.fragmentShader.replace(
            '#include <opaque_fragment>',`
              if(wetMagnet && eyeY<0.){
                if(eyeY<-.275) discard;
                outgoingLight=mix(outgoingLight,vec3(.036,.087,.068),.88*smoothstep(0.,.255,-eyeY));
              }
              #include <opaque_fragment>`);
        };
      }
      // From the flat retrieval face across the dark resin seam and
      // rolled rim, up the enamel, then in over the stepped shoulder.
      const chrome = 0xecf3f7, nickel = 0xb3c0cc, seam = 0x29303b;
      const profile = [
        [0,0,nickel],[.78,0,nickel],[.82,0,chrome],[.835,.016,seam],
        [.858,.016,seam],[.87,0,nickel],[.956,0,chrome],[.99,.044,chrome],
        [1,.114,nickel],[1,.16,seam],[.992,.185,'trim'],[.992,.32,'trim'],
        [.992,.335,'paint'],[.992,.66,'paint'],[.992,.675,'trim'],[.992,.81,'trim'],
        [1,.835,seam],[1,.89,nickel],[.988,.947,chrome],[.96,.984,chrome],
        [.927,1,nickel],[.879,1,nickel],[.86,.974,seam],[.844,.974,seam],
        [.83,1,chrome],[.43,1,nickel],[.37,1,seam],[.33,1.05,chrome],
        [.31,1.075,nickel],[0,1.075,nickel]
      ];
      const lathe = (points, sides) => new THREE.LatheGeometry(
        points.map(([x,y]) => new THREE.Vector2(x,y)), sides);
      const cup = part(lathe(profile,40),cupFinish);
      const tint = new THREE.BufferAttribute(
        new Float32Array(cup.geometry.attributes.position.count * 3),3);
      cup.geometry.setAttribute('color',tint);
      const boss = part(lathe([[.44,0],[.52,.09],[.52,.22],[.31,.39],[.26,.74],[0,.74]],24),steel);
      const nut = part(new THREE.CylinderGeometry(.5,.5,.19,6),steel);
      const eye = part(new THREE.TorusGeometry(.765,.235,12,32),steel);
      // Cant the forging so the opening remains readable from either rail.
      eye.rotation.y = Math.PI * .22;
      magnet.add(cup,boss,nut,eye);
      const ink = new THREE.Color();
      data.setHeavy = function (heavy, upgrade = false) {
        const tier = heavy ? 2 : upgrade ? 1 : 0;
        if (tier === data.tier) return;
        const [diameter, depth, outer, paint, trim] = sizes[tier];
        const r = diameter * mm / 2, ring = outer * mm / 2;
        const shoulder = -2.32 * ring;
        data.tier = tier;
        data.heavy = !!heavy;
        data.radius = r;
        data.height = depth * mm - shoulder;
        data.contact.set(0,-data.height,0);
        cup.position.copy(data.contact);
        cup.scale.set(r,depth * mm,r);
        eye.position.y = -ring;
        eye.scale.setScalar(ring);
        boss.position.y = shoulder;
        boss.scale.setScalar(ring);
        nut.position.y = shoulder + .265 * ring;
        nut.scale.setScalar(ring);
        for (let i=0;i<tint.count;i++) {
          const code = profile[i % profile.length][2];
          ink.setHex(code === 'paint' ? paint : code === 'trim' ? trim : code);
          tint.setXYZ(i,ink.r,ink.g,ink.b);
        }
        tint.needsUpdate = true;
      };
      data.setHeavy(false);
    })();

    RT.gear.trim(g,L,blankMat,metalMat,darkMat);
    setShadow(g, true, false);
    return g;
  }

  const _tipV = new THREE.Vector3();
  const _bobV = new THREE.Vector3();
  const pullLocal = new THREE.Vector3(), pullAxis = new THREE.Vector3();
  const pullRotation = new THREE.Quaternion();
  const arcFraction = new Float64Array(7);

  // The blank, the running line and the terminal tackle share the tip transform.
  // Progressive taper. The butt contributes little, the tip the most.
  // Guide and running line points are taken from these same pivots.
  function flexRod(rig,amount){
    const u=rig.userData;
    const load=U.clamp(amount||0,-.48,1.04),side=u.motion?.side||0;
    for(let i=0;i<u.segs.length;i++){
      const x=(i+1)/u.segs.length;
      const weight=.046+.255*x*x;
      // Clear any off-axis rotation remaining from the previous retrieve.
      u.segs[i].rotation.set(-load*1.31*weight,0,side*weight);
    }
  }

  // Bend in the plane through the grip axis and the line attachment. A
  // moving tip changes the pull angle, especially right beside the boat.
  // Solve the angle on this frame's curved blank using fixed segment
  // lengths. Give a soft rod more curvature down toward the ferrule.
  function loadBlank(rig,anchor,m){
    const u=rig.userData, segs=u.segs;
    rig.worldToLocal(pullLocal.copy(anchor));
    const radial=Math.hypot(pullLocal.x,pullLocal.z);
    if(radial<1e-5)return;
    pullAxis.set(pullLocal.z/radial,0,-pullLocal.x/radial);
    const axial=pullLocal.y-segs[0].position.y;
    const load=U.clamp(m.flex*1.2,0,1);
    const give=.23-.19*load;
    const step=segs[1].position.y;
    for(let i=0;i<segs.length;i++){
      const t=(i+1)/segs.length;
      arcFraction[i]=t-(.83-.61*load)*t*(1-t);
    }
    let low=0,high=2.32;
    for(let pass=0;pass<11;pass++){
      const angle=(low+high)/2;
      let x=radial,y=axial;
      for(let i=0;i<segs.length;i++){
        const a=angle*arcFraction[i];
        x-=step*Math.sin(a);
        y-=step*Math.cos(a);
      }
      // The final eye is slung below the rod rather than on its axis.
      const offset=u.tipEye.position.z*pullLocal.z/radial;
      x-=offset*Math.cos(angle);
      y+=offset*Math.sin(angle);
      if(Math.atan2(x,y)>angle+give)low=angle;
      else high=angle;
    }
    let prior=0;
    for(let i=0;i<segs.length;i++){
      const angle=arcFraction[i]*(low+high)*.5;
      pullRotation.setFromAxisAngle(pullAxis,angle-prior);
      segs[i].quaternion.slerp(pullRotation,m.follow);
      prior=angle;
    }
  }

  function updateRodRig(rig, amount, bobberWorldPos, breakAge=null) {
    const segs = rig.userData.segs;
    if (rig.userData.net) {
      /* A net does not bend, and it is not swung. It TIPS as it goes down -
         gently, because the reach itself is the scene moving the whole rig to
         the water - and whatever came up wriggles in the bag. */
      const dip = rig.userData.dip || 0;
      segs[0].rotation.x = -dip * 0.42;
      RT.catches.updateNet(rig.userData);
      return;
    }
    if(!rig.userData.motion)flexRod(rig,amount);
    const line = rig.userData.line;
    if (!line || !bobberWorldPos || !segs || !segs.length) return;

    const pos = line.geometry.attributes.position;
    const N = pos.count;
    const u=rig.userData, action=u.motion;
    // Use the rendered attachment for both bend and line. A distant
    // float has a slightly higher top eye than its physical counterpart.
    if(u.useFloat&&u.floatBody.visible&&action)
      u.floatBody.getWorldPosition(_bobV);
    else _bobV.copy(bobberWorldPos);
    if(action?.follow>0)loadBlank(rig,_bobV,action);
    u.tipEye.getWorldPosition(_tipV);
    // A parted line has a free end, no longer tied to the submerged weight.
    // Pull it back quickly, then let the final loop fall against the tip.
    let curl=0;
    if(breakAge!==null){
      const loose=1-Math.exp(-14*breakAge);
      const left=1-U.smoothstep(U.clamp(breakAge/.64,0,1));
      _bobV.lerp(_tipV,loose);
      _bobV.y-=.46*loose*left;
      curl=loose*left;
    }
    const span=_tipV.distanceTo(_bobV), tension=action?.tension??U.clamp(amount||0,0,1);
    const air=action?.pay||0;
    // Keep the belly clear of the lake unless the terminal tackle sinks.
    const sag=Math.min(.08+Math.max(0,_tipV.y)*.125,span*.012)*(1-.98*tension);
    const drift=(action?.wind||0)*Math.min(32,span)*(1-tension);
    // The trace and sinker live under the attachment, in its frame.
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1);
      _v3.lerpVectors(_tipV, _bobV, t);
      const belly=Math.sin(t*Math.PI) * (1-.44*t);
      _v3.y += belly*(air*Math.min(span*.062,1.38)-sag);
      _v3.x += belly*drift;
      _v3.z += belly*drift*.45;
      if(curl){
        const wave=curl*t*Math.sin(7*t-18*breakAge);
        _v3.x+=wave*.19;
        _v3.z+=wave*.16;
        _v3.y+=curl*belly*.35;
      }
      line.worldToLocal(_v3);
      pos.setXYZ(i, _v3.x, _v3.y, _v3.z);
    }
    pos.needsUpdate = true;
    line.geometry.computeBoundingSphere();
  }

  const _v3 = new THREE.Vector3();

  /**
   * Where the cast will land: a small arrow lying on the water with a short
   * pin standing out of it.
   *
   * This replaces a large glowing ring, which covered the very water it was
   * pointing at and read as a piece of scenery rather than a sight.
   */
  function castMarker(color) {
    const g = new THREE.Group();
    const col = color === undefined ? 0xffd400 : color;
    const mat = glow(col, 0.9);

    // A flat chevron on the surface, pointing away from the boat.
    const sh = new THREE.Shape();
    sh.moveTo(0, 1.5);
    sh.lineTo(-1.0, 0.1);
    sh.lineTo(-0.36, 0.1);
    sh.lineTo(-0.36, -1.1);
    sh.lineTo(0.36, -1.1);
    sh.lineTo(0.36, 0.1);
    sh.lineTo(1.0, 0.1);
    sh.closePath();
    const geo = new THREE.ShapeGeometry(sh, 6);
    geo.rotateX(-Math.PI / 2);
    const arrow = new THREE.Mesh(geo, mat);
    arrow.position.y = 0.1;
    g.add(arrow);
    g.userData.arrow = arrow;
    // At long range the flat chevron is edge-on. Give it a fine,
    // two-tone waterline that remains readable through reflections.
    for(const [inner,outer,tint] of [[1.49,1.78,0x102733],[1.54,1.69,col]]){
      const rim=new THREE.Mesh(new THREE.RingGeometry(inner,outer,60),
        new THREE.MeshBasicMaterial({color:tint,side:THREE.DoubleSide}));
      rim.userData.noInk=true;
      rim.position.y=inner===1.49?0:.02;
      rim.rotation.x=-Math.PI/2+.105;g.add(rim);
    }

    /* No pin. There used to be a post and a ball standing up out of the
       arrow to make it findable on busy water, but the dashed trajectory line
       already leads your eye straight to it - so the pin was a second answer
       to a question that was already answered, sticking up out of the lake. */

    inkKey(g, INK);
    return g;
  }

  /**
   * A fish zone on the water.
   *
   * Colour is never the only signal (§10.2): a target zone gets a DOUBLED ring
   * and a fish-finder arch standing up out of it; a non-target zone gets a
   * single plain ring. With Direction Help off and no colour at all the shape
   * still says which is which — and the rings are never hidden, because they
   * are the only way to know what a zone holds.
   */
  function zoneRing(isTarget, color, radius, lengthScale) {
    const g = new THREE.Group();
    const r = radius || 15;
    const col = color === undefined ? 0xffb02e : color;
    // A zone is a long stretch of water, not a dot, so the ring is stretched
    // along the route to cover it. Laid flat by rot X, a torus's local Y runs
    // down the track, so scaling Y is what lengthens the patch. The arch is
    // deliberately left unstretched — it is a sonar mark, not the water.
    const ls = lengthScale || 1;

    const ring = part(new THREE.TorusGeometry(r, 0.55, 5, 28), glow(col, 0.5),
                      { pos: [0, 0.18, 0], rot: [-Math.PI / 2, 0, 0], cast: false });
    ring.scale.y = ls;
    g.add(ring);

    if (isTarget) {
      // Doubled outline — the shape difference that survives with no colour.
      const inner = part(new THREE.TorusGeometry(r * 0.78, 0.4, 5, 26), glow(col, 0.5),
                         { pos: [0, 0.18, 0], rot: [-Math.PI / 2, 0, 0], cast: false });
      inner.scale.y = ls;
      g.add(inner);

      // Fish-finder arch: the sonar mark, standing up so it reads from the boat.
      const arch = part(new THREE.TorusGeometry(r * 0.52, 0.42, 5, 20, Math.PI), glow(col, 0.75),
                        { pos: [0, 0.2, 0], cast: false });
      g.add(arch);
      g.userData.arch = arch;
    }

    inkKey(g, INK);
    g.userData.ring = ring;
    return g;
  }


  /* ══════════════════════════════════════════════════════════════════════
     FISH UNDER THE WATER
     A fishing spot is marked by the fish themselves, not by a ring floating
     on the surface. The water is opaque and the art direction forbids a
     transparency stack, so these are flat silhouettes laid just above the
     surface in a darker shade of the water — which is exactly how a fish
     looks from a boat anyway. Cheap, opaque, and legible at a glance.
     ══════════════════════════════════════════════════════════════════════ */

  const FISH_SHAPE_CACHE = {};

  /** A fish outline in plan view: body, dorsal bulge, forked tail. */
  function fishShapeGeometry(key) {
    if (FISH_SHAPE_CACHE[key]) return FISH_SHAPE_CACHE[key];
    const s = new THREE.Shape();
    // Nose at +X, tail at -X. Half-length 0.5, half-width 0.17.
    s.moveTo(0.50, 0);
    s.quadraticCurveTo(0.16, 0.19, -0.14, 0.15);   // back
    s.lineTo(-0.30, 0.10);
    s.lineTo(-0.50, 0.26);                         // upper tail tip
    s.lineTo(-0.38, 0);                            // tail notch
    s.lineTo(-0.50, -0.26);                        // lower tail tip
    s.lineTo(-0.30, -0.10);
    s.quadraticCurveTo(0.16, -0.19, 0.50, 0);      // belly
    const geo = new THREE.ShapeGeometry(s, 8);
    geo.rotateX(-Math.PI / 2);                     // lay it flat on the water
    FISH_SHAPE_CACHE[key] = geo;
    return geo;
  }

  /**
   * The painted fish motif on the tackle shop sign.
   */
  const shadowMats = {};
  function fishSilhouette(len, col) {
    const key = String(col);
    if (!shadowMats[key]) {
      const c = new THREE.Color(col);
      // Pull it toward deep water so it sits in the lake rather than on it.
      c.lerp(new THREE.Color(0x0a2734), 0.42);
      shadowMats[key] = new THREE.MeshBasicMaterial({
        color: c, transparent: true, opacity: 0.62,
        depthWrite: false, side: THREE.DoubleSide
      });
    }
    const m = new THREE.Mesh(fishShapeGeometry('f'), shadowMats[key]);
    m.scale.set(len, 1, len);
    m.castShadow = false;
    m.receiveShadow = false;
    m.renderOrder = -1;             // under the surface furniture
    return m;
  }

  /**
   * The ring a fish leaves when it comes out of the water. Grows and fades on
   * its own clock; the caller just keeps handing it the seconds.
   */
  const rippleEdge = new THREE.RingGeometry(.942, 1, 52);
  const rippleFilm = new THREE.MeshBasicMaterial({transparent:true, depthWrite:false,
    side:THREE.DoubleSide, opacity:.63});
  // Reuse a single crown of spray per rod. Each droplet follows a small
  // ballistic arc. The two slower gravity waves outlive the spray.
  function castSplash(){
    const group=new THREE.Group(), temp=new THREE.Object3D();
    const film=new THREE.MeshBasicMaterial({color:0xe0fcff,transparent:true,depthWrite:false,side:THREE.DoubleSide});
    const rings=[.895,.93].map(inner=>{
      const m=new THREE.Mesh(new THREE.RingGeometry(inner,1,56),film);
      m.rotation.x=-Math.PI/2;m.renderOrder=3;group.add(m);return m;
    });
    const drops=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),film,22);
    drops.frustumCulled=false;drops.renderOrder=4;group.add(drops);
    group.visible=false;
    group.userData.step=(t,heavy,force,spray=null)=>{
      // During a strike the water shader supplies the ripples. Only the
      // shallowest hits displace enough water to throw drops into the air.
      const sprayOnly=spray!==null;
      const size=(heavy?1.28:1)*(.73+.46*force)*(sprayOnly?.56+.44*spray:1);
      film.opacity=(sprayOnly?.69*spray:.91)*(1-t)*(1+t);
      for(let i=0;i<rings.length;i++){
        const age=t-i*.104;
        rings[i].visible=!sprayOnly && age>=0;
        rings[i].scale.setScalar(size*(.1+2.36*Math.pow(Math.max(0,age),.76)));
      }
      drops.visible=t<.53;
      if(!drops.visible)return;
      for(let i=0;i<drops.count;i++){
        const a=i*2.4, k=t/(.28+.23*(i%7)/6);
        const radius=(.034+.015*(i%3))*size*(1-k*k)*(sprayOnly?.64:1);
        const d=(.045+k*(.32+.23*(i%5)))*size;
        temp.position.set(d*Math.cos(a),k*(1-k)*(1.48+.5*(i%4))*size,d*Math.sin(a));
        temp.scale.setScalar(Math.max(0,radius));temp.scale.y*=2.15;
        temp.rotation.set(0,-a,(k-.5)*2,'YXZ');
        temp.updateMatrix();drops.setMatrixAt(i,temp.matrix);
      }
      drops.instanceMatrix.needsUpdate=true;
    };
    return group;
  }

  function splashRing(color) {
    rippleFilm.color.setHex(color === undefined ? 0xd9f6ff : color);
    const m = new THREE.Mesh(rippleEdge, rippleFilm);
    m.rotation.x = -Math.PI/2;
    m.renderOrder = 2;
    m.userData.ring = true;
    return m;
  }

  /** @returns false once it has finished and should be thrown away. */
  function updateSplashRing(m, t) {
    const k = t / 0.9;
    if (k >= 1) return false;
    m.scale.setScalar(.24 + k * 2.34);
    m.material.opacity = .63 * (1 - k);
    return true;
  }

  /**
   * A shoal marking one fishing spot: several fish of the given species size,
   * milling about inside `radius`. Each keeps its own orbit so the group
   * drifts rather than rotating as a rigid disc.
   */
  function fishShoal(opts) {
    const o = opts || {};
    const r = U.rng(o.seed >>> 0 || 1);
    const g = new THREE.Group();
    const count = o.count || 5;
    const radius = o.radius || 14;

    for (let i = 0; i < count; i++) {
      const len = (o.length || 3) * r.range(0.72, 1.25);
      const f = RT.catches.fish(o.species || 'minnow',len,true);
      const orbit = radius * r.range(0.18, 0.92);
      const phase = r.range(0, Math.PI * 2);
      const speed = r.range(0.10, 0.26) * r.sign();
      const wob = r.range(0.4, 1.3);
      f.userData.swim = { orbit, phase, speed, wob, bobPhase: r.range(0, 6.28) };
      g.add(f);
    }
    g.userData.fish = g.children.slice();
    return g;
  }

  /* ══════════════════════════════════════════════════════════════════════
     WHAT THE WATER LOOKS LIKE OVER A SHOAL

     The card says "Weed Bed on the left". The lake used to say nothing at all:
     every shoal was the same handful of fish shapes over the same flat green
     water, so the one piece of information the game most wants acted on lived
     only in text and in speech.

     These are the surface signatures. A weed bed has pads and reeds standing
     in it, a rocky shore has rocks breaking the surface, a drop-off has a pale
     shelf with dark water past it. They are big, high contrast, and readable
     from a long way off, because their whole job is to be seen from the helm
     before anything has to be decided — and they are scenery, never obstacles:
     nothing here is in the way and nothing here can be hit.
     ═══════════════════════════════════════════════════════════════════════ */

  /* Heights are staggered, and the order matters more than the numbers:
     water < the fish < patch floor < wash < pads < the float.
     The fish are the lowest thing of the lot on purpose: they are IN the lake,
     so a lily pad passes over one and hides it, and the weed stain tints it.
     Drawn above the pads they read as fish lying on top of the weed.
     The float has to be top of that stack. It is the one thing on the lake
     the player is actually watching, and a lily pad drawn over it is a lily
     pad that has hidden the whole point of the cast. */
  const PATCH_Y = { floor: 0.09, wash: 0.13, pad: 0.18, above: 0.22 };

  /** A flat disc lying on the water: sand, deep water, foam, a lily pad. */
  function surfaceDisc(radius, color, y, opts) {
    opts = opts || {};
    const m = new THREE.Mesh(
      new THREE.CircleGeometry(radius, opts.segments || 18),
      new THREE.MeshBasicMaterial({
        color: color, transparent: true,
        opacity: opts.opacity === undefined ? 0.55 : opts.opacity,
        depthWrite: false, side: THREE.DoubleSide
      })
    );
    m.rotation.x = -Math.PI / 2;
    m.position.y = y;
    m.renderOrder = opts.renderOrder || 1;
    return m;
  }

  /**
   * The water over a shoal, dressed for its biome.
   *
   * opts: { biome, seed, radius, colors: { sand, lily, reed, rock, deep, glint } }
   */
  function biomePatch(opts) {
    const o = opts || {};
    const r = U.rng((o.seed >>> 0) || 7);
    const R = o.radius || 16;
    const C = o.colors || {};
    const g = new THREE.Group();
    const moving = [];

    const col = (v, fallback) => new THREE.Color(v || fallback).getHex();
    const sand  = col(C.sand,  '#c9b184');
    const lily  = col(C.lily,  '#39914a');
    const reed  = col(C.reed,  '#7a9c3f');
    const deep  = col(C.deep,  '#0a2c3d');
    const glint = col(C.glint, '#d9f6ff');
    const rock  = col(C.rock,  '#7d7468');
    /* The card for this shoal is painted in the biome's colour, and so is the
       water under it. That is the whole trick: the colour on the card and the
       colour on the lake are the same colour, so "weed bed on the left" can be
       answered by looking rather than by reading. */
    const biome = col(C.biome, '#2f7d5a');

    /** Somewhere inside the shoal, in the ring between `a` and `b` of R. */
    const spot = (a, b) => {
      const ang = r.range(0, Math.PI * 2), rad = R * r.range(a, b);
      return [Math.cos(ang) * rad, Math.sin(ang) * rad];
    };

    /**
     * The stain of colour that says which water this is, built from a handful
     * of overlapping discs rather than one.
     *
     * A single disc of this size reads as a tarpaulin laid on the lake - a
     * perfect circle with visible straight edges, which is the one shape
     * nothing in nature has. Four or five of them overlapping give a soft
     * uneven outline for the same two draw calls' worth of nothing.
     */
    const stain = (color, opacity, spread) => {
      const n = 5;
      for (let i = 0; i < n; i++) {
        const d = surfaceDisc(R * r.range(0.36, 0.6), color, PATCH_Y.floor,
                              { opacity: opacity, segments: 22 });
        const ang = (i / n) * Math.PI * 2 + r.range(-0.5, 0.5);
        const rad = i === 0 ? 0 : R * (spread === undefined ? 0.42 : spread) * r.range(0.5, 1);
        d.position.set(Math.cos(ang) * rad, PATCH_Y.floor, Math.sin(ang) * rad);
        g.add(d);
      }
    };

    if (o.biome === 'shallows') {
      // Bright sand you can see the bottom of, and a scatter of pebbles.
      stain(biome, 0.2);
      stain(sand, 0.16, 0.3);
      for (let i = 0; i < 7; i++) {
        const xz = spot(0.15, 0.9);
        const pebble = part(new THREE.DodecahedronGeometry(r.range(0.3, 0.6), 0),
                            paper(sand), { pos: [xz[0], PATCH_Y.wash, xz[1]], cast: false });
        pebble.scale.y = 0.5;
        g.add(pebble);
      }
    } else if (o.biome === 'weedbed') {
      /* Pads and reeds — the one biome that is unmistakable at any distance,
         and the reason a weed bed reads as somewhere a pike would live. */
      stain(biome, 0.17);
      for (let i = 0; i < 10; i++) {
        const xz = spot(0.1, 0.95);
        const pr = r.range(0.55, 1.15);
        const pad = part(new THREE.CylinderGeometry(pr, pr, 0.1, 7),
                         paper(lily), { pos: [xz[0], PATCH_Y.pad, xz[1]], cast: false, receive: true });
        outline(pad);
        pad.userData.bob = { phase: r.range(0, 6.28), amp: r.range(0.04, 0.1), y: PATCH_Y.pad };
        moving.push(pad);
        g.add(pad);
      }
      for (let i = 0; i < 5; i++) {
        const xz = spot(0.45, 1.0);
        const clump = new THREE.Group();
        for (let k = 0, n = r.int(4, 7); k < n; k++) {
          clump.add(part(new THREE.CylinderGeometry(0.05, 0.1, r.range(1.9, 3.4), 4),
                         paper(reed),
                         { pos: [r.range(-0.8, 0.8), r.range(1.0, 1.7), r.range(-0.8, 0.8)], cast: false }));
        }
        clump.position.set(xz[0], PATCH_Y.above, xz[1]);
        clump.userData.sway = { phase: r.range(0, 6.28), amp: r.range(0.03, 0.08) };
        moving.push(clump);
        g.add(clump);
      }
    } else if (o.biome === 'rockyshore') {
      // Rocks breaking the surface, each in its own collar of foam.
      stain(biome, 0.16);
      for (let i = 0; i < 6; i++) {
        const xz = spot(0.12, 0.95);
        const size = r.range(0.9, 2.2);
        const rk = part(new THREE.DodecahedronGeometry(size, 0), paper(rock),
                        { pos: [xz[0], PATCH_Y.wash + size * 0.15, xz[1]], receive: true });
        rk.rotation.set(r.range(0, 3), r.range(0, 3), r.range(0, 3));
        rk.scale.y = r.range(0.55, 0.9);
        outline(rk);
        g.add(rk);
        const foam = surfaceDisc(size * 1.7, glint, PATCH_Y.wash, { opacity: 0.3, segments: 12 });
        foam.position.set(xz[0], PATCH_Y.wash, xz[1]);
        g.add(foam);
      }
    } else if (o.biome === 'dropoff') {
      /* A shelf, and then the bottom falls away. Two discs: the pale ledge,
         and the dark water it drops into. */
      stain(biome, 0.18);
      g.add(surfaceDisc(R * 0.6, deep, PATCH_Y.wash, { opacity: 0.34, segments: 24 }));
      g.add(surfaceDisc(R * 0.33, deep, PATCH_Y.pad, { opacity: 0.34, segments: 24 }));
      /* THE RIM OF THE SHELF. This used to be four solid pale boxes standing
         proud of the water in a ring - meant as the light catching along the
         edge, read by everybody as white planks floating on a lake, because
         that is what a solid pale box floating on a lake is. A ledge seen
         from above is a rim: the pale shelf ending and the dark beginning.
         Flat, translucent, and nothing standing above the surface. */
      const rim = new THREE.Mesh(
        new THREE.RingGeometry(R * 0.60, R * 0.68, 40),
        new THREE.MeshBasicMaterial({ color: glint, transparent: true, opacity: 0.22,
                                      depthWrite: false, side: THREE.DoubleSide }));
      rim.rotation.x = -Math.PI / 2;
      rim.position.y = PATCH_Y.wash;
      rim.renderOrder = 1;
      rim.userData.noInk = true;
      g.add(rim);
    } else {
      /* Deep channel: no bottom to see at all, just cold water and the lines
         the current draws on the surface. */
      stain(biome, 0.2);
      g.add(surfaceDisc(R * 0.78, deep, PATCH_Y.wash, { opacity: 0.3, segments: 24 }));
      /* WHAT DRIFTS ON DEEP WATER. This was six pale boxes, written as the
         lines a current draws on the surface - and a solid near-white slab
         four to nine units long does not read as a line on the water, it
         reads as a floating plank, which is what it was reported as. Twice.
         Branches: thin, dark, low in the water, some with a stub still on
         them, drifting the way the streaks did. */
      const limb = paper(C.dock ? col(C.dock, '#7a5a3a') : 0x6b5330);
      for (let i = 0; i < 6; i++) {
        const xz = spot(0.1, 0.95);
        const len = r.range(2.6, 7);
        const rad = r.range(0.11, 0.24);
        const branch = new THREE.Group();
        const bole = part(new THREE.CylinderGeometry(rad * 0.7, rad, len, 6), limb,
                          { pos: [0, 0, 0], cast: false });
        bole.rotation.z = Math.PI / 2;
        branch.add(bole);
        if (r.chance(0.5)) {
          const stub = part(new THREE.CylinderGeometry(rad * 0.4, rad * 0.5, len * 0.3, 5),
                            limb, { pos: [r.range(-len * 0.3, len * 0.3), 0, 0], cast: false });
          stub.rotation.z = Math.PI / 2 - r.range(0.6, 1.1);
          branch.add(stub);
        }
        branch.rotation.y = r.range(0, Math.PI);
        branch.position.set(xz[0], PATCH_Y.wash, xz[1]);
        branch.userData.drift = { from: xz[0], span: r.range(6, 14),
                                  speed: r.range(0.05, 0.12), phase: r.range(0, 6.28) };
        moving.push(branch);
        g.add(branch);
      }
    }

    g.userData.moving = moving;
    return g;
  }

  /**
   * Gentle life in a patch: pads riding the ripple, reeds swaying, current
   * lines sliding. `still` holds everything where it is for
   * prefers-reduced-motion, which the whole game honours.
   */
  function updateBiomePatch(g, t, still) {
    const moving = g && g.userData && g.userData.moving;
    if (!moving) return;
    for (let i = 0; i < moving.length; i++) {
      const m = moving[i], d = m.userData;
      if (still) { if (d.bob) m.position.y = d.bob.y; continue; }
      if (d.bob)   m.position.y = d.bob.y + Math.sin(t * 0.9 + d.bob.phase) * d.bob.amp;
      if (d.sway)  m.rotation.z = Math.sin(t * 0.7 + d.sway.phase) * d.sway.amp;
      if (d.drift) {
        const k = (t * d.drift.speed + d.drift.phase / 6.28) % 1;
        m.position.x = d.drift.from + (k - 0.5) * d.drift.span;
      }
    }
  }

  /**
   * A submerged log jam - a raft of drowned timber piled on itself.
   *
   * Named on the chart, fished by two jobs, and until now drawn as ordinary
   * deep water: "I don't know what a submerged log jam is" is the correct
   * response to a lake that shows you nothing.
   *
   * It sits in sixty-seven feet, so most of it is drawn the way sunken wood
   * actually reads from a boat - dark translucent shapes seen THROUGH the
   * water, unlit and un-inked, the deeper ones fainter. A jam builds up on
   * itself, though, so the top of the pile is awash: a few spars break the
   * surface, and those are painted solid like everything else that is really
   * there. That is what makes it findable from across the water.
   *
   * opts: { seed, radius, colors: { wood, dark, deep } }
   */
  function logJam(opts) {
    const o = opts || {};
    const r = U.rng((o.seed >>> 0) || 0x10ce);
    const R = o.radius || 30;
    /* A JAM IS A LINE, NOT A HEAP. It runs bank to bank across the narrows,
       so the pile is laid along `run` units of it (centred on the group) and
       the logs are spread down its length. One raft in the middle of a lake
       was scenery; this is the thing you cannot get past. */
    const RUN = Math.max(0, o.run || 0);
    const along = function () { return RUN ? r.range(-RUN / 2, RUN / 2) : 0; };
    const C = o.colors || {};
    const col = (v, fb) => new THREE.Color(v || fb).getHex();
    const wood = col(C.wood, '#7a5a3a');
    const dark = col(C.dark, '#3a352f');
    const deep = col(C.deep, '#0a2c3d');
    const g = new THREE.Group();

    /* The water over it goes dark, and unevenly: there is a great deal of
       wood down there and the shade of it is the first thing you see.
       DARKER THAN THE WATER, which is the whole point - the deep-water
       colour laid over deep water at sixty-seven feet came out LIGHTER
       than its surroundings and read as a pale blob on the lake. */
    /* Laid thickly enough to overlap into one smudge. Spaced out they read
       as a row of grey circles on the lake, which is a row of grey circles
       on the lake and not the shadow of anything. */
    const shades = Math.max(3, Math.round(RUN / (R * 0.5)) + 2);
    for (let i = 0; i < shades; i++) {
      const d = surfaceDisc(R * r.range(0.42, 0.66), 0x04121a, 0.05,
                            { opacity: 0.16, segments: 18 });
      d.position.set(RUN ? -RUN / 2 + (i / (shades - 1)) * RUN + r.range(-8, 8) : 0,
                     0.05, r.range(-R * 0.22, R * 0.22));
      d.userData.noInk = true;
      g.add(d);
    }

    /** One trunk, laid across the pile at some heading, at some depth. */
    const trunk = function (len, rad, mat, y, tilt, ink0) {
      const hold = new THREE.Group();
      const t = new THREE.Mesh(
        new THREE.CylinderGeometry(rad * 0.72, rad, len, 7), mat);
      /* Along +Y as built; laid over to run along +X, less the tilt, which
         lifts the far end. */
      t.rotation.z = Math.PI / 2 - tilt;
      t.castShadow = false;
      t.receiveShadow = false;
      if (!ink0) t.userData.noInk = true;
      hold.add(t);
      if (ink0) outline(t);
      /* A drowned trunk keeps a stub or two of its branches. */
      if (r.chance(0.45)) {
        const b = new THREE.Mesh(
          new THREE.CylinderGeometry(rad * 0.24, rad * 0.34, len * r.range(0.18, 0.32), 5), mat);
        b.rotation.z = Math.PI / 2 - tilt + r.range(0.5, 1.1);
        b.position.set(r.range(-len * 0.3, len * 0.3), rad * 0.5, 0);
        b.castShadow = false;
        if (!ink0) b.userData.noInk = true;
        hold.add(b);
      }
      hold.rotation.y = r.range(0, Math.PI * 2);
      hold.position.y = y;
      return hold;
    };

    /* THE PILE, seen through the water. Deeper wood is fainter - which is
       the only cue that says "this is under you" rather than "this is on
       the water", and it is the cue a lake actually gives. */
    const piled = RUN ? Math.max(20, Math.round(RUN / 9)) : 20;
    for (let i = 0; i < piled; i++) {
      const down = r.range(0.06, 1);                 // 0 at the surface, 1 deep
      /* THE TOP OF THE PILE IS REAL WOOD. A jam is timber stacked until some
         of it is awash, and the ones at the top are not "seen through" water
         at all - they are lying in it. Painted like everything else, and
         inked. Below that it fades into the dark, which is what depth looks
         like from a boat. */
      const awash = down < 0.3;
      const mat = awash
        ? paper(i % 3 === 0 ? dark : wood)
        : new THREE.MeshBasicMaterial({
            color: down > 0.66 ? deep : (i % 3 === 0 ? dark : wood),
            transparent: true, opacity: 0.6 - (down - 0.3) * 0.5,
            depthWrite: false, fog: true
          });
      const len = R * r.range(0.45, 1.05);
      const t = trunk(len, r.range(0.5, 1.0), mat, 0.04 - down * 0.02,
                      r.range(-0.05, 0.05), awash);
      const a = r.range(0, Math.PI * 2), rad = R * r.range(0, 0.55);
      t.position.x = along() + Math.cos(a) * rad;
      t.position.z = Math.sin(a) * rad * 0.7;
      t.renderOrder = 1;
      g.add(t);
    }

    /* AND THE TOP OF THE PILE, which is out of the water. Three spars, one
       end awash and the other lifted - the thing you steer towards. */
    const spars = RUN ? Math.max(3, Math.round(RUN / 55)) : 3;
    for (let i = 0; i < spars; i++) {
      const len = R * r.range(0.55, 0.9);
      const tilt = r.range(0.18, 0.34);
      const mat = paper(i % 3 === 1 ? dark : wood);
      const t = trunk(len, r.range(0.7, 1.05), mat, 0.1, tilt, true);
      /* Spread along the pile rather than round a point, and never all at
         the same spacing - a line of evenly placed spars reads as a fence. */
      t.position.x = RUN ? (-RUN / 2 + (i + 0.5) / spars * RUN + r.range(-16, 16)) : 0;
      t.position.z = r.range(-R * 0.3, R * 0.3);
      g.add(t);
    }

    return g;
  }

  /**
   * Point a shoal at something \u2014 a float sitting on the water above it.
   *
   * `strength` runs 0..1 and is how interested they are; the caller grows it
   * with the length of the wait. Passing null lets them go back to milling
   * about. Nothing about this is a deadline or a cue to act on: it is the
   * water looking alive while there is nothing to do.
   */
  function drawShoalTo(shoal, worldPoint, strength, still) {
    if (!shoal || !shoal.userData.fish) return;
    if (!worldPoint || still) { shoal.userData.attract = null; return; }
    const local = shoal.userData._att || (shoal.userData._att = new THREE.Vector3());
    local.copy(worldPoint);
    // The shoal group carries the route's yaw and bank, so the float has to
    // come into ITS frame before it can be swum toward.
    shoal.worldToLocal(local);
    shoal.userData.attract = { p: local, k: Math.max(0, Math.min(1, strength || 0)) };
  }

  // Steer toward a moving point on each fish's patrol. The mouth is the
  // model origin and local +X is forward. Move along that heading even
  // while the bait draws a fish off its patrol or it turns to rejoin.
  function updateShoal(shoal, t, still) {
    const group = shoal.userData, kids = group.fish;
    if (!kids) return;
    const dt = Math.min(.12, t - group.lastSwim);
    if (still && group.lastSwim !== undefined) {
      // Reduced motion freezes the current poses, including the tail beats.
      group.lastSwim = t;
      return;
    }
    if (dt === 0) return;
    group.lastSwim = t;
    const att = still ? null : group.attract;
    const curious = att ? Math.max(2, Math.round(kids.length * .45)) : 0;
    if (still) t = 0;
    for (let i = 0; i < kids.length; i++) {
      const f = kids[i], s = f.userData.swim, p = f.position;
      const a = s.phase + t * s.speed;
      const wobble = t * .5 + s.bobPhase;
      const radius = s.orbit + Math.sin(wobble) * s.wob;
      const pull = i < curious ? att.k * (.81 + .07 * (i % 3)) : 0;
      const ring = 2 + i * .55;
      const x = Math.cos(a), z = Math.sin(a);
      // Move the orbit centre toward the float without reversing its spin.
      const rr = radius + pull * (ring - radius);
      const tx = x * rr + (pull ? att.p.x * pull : 0);
      const tz = z * rr + (pull ? att.p.z * pull : 0);
      const radial = .5 * Math.cos(wobble) * s.wob * (1 - pull);
      const vx = radial * x - rr * s.speed * z;
      const vz = radial * z + rr * s.speed * x;
      if (!(dt > 0)) {
        p.set(tx, -.14 - f.scale.x * .16, tz);
        f.rotation.y = Math.atan2(-vz, vx);
        s.effort = .49;
      } else {
        const dx = vx + (tx - p.x) * 1.45, dz = vz + (tz - p.z) * 1.45;
        const angle = Math.atan2(-dz, dx) - f.rotation.y;
        const turn = Math.atan2(Math.sin(angle), Math.cos(angle));
        const limit = dt * (3.15 + 1.4 / Math.max(1, f.scale.x));
        f.rotation.y += Math.max(-limit, Math.min(limit, turn));
        // Slow down into a turn instead of sliding tail-first or
        // snapping back to the old orbit the frame the hook is set.
        const speed = Math.min(Math.hypot(dx, dz), 4.8 + f.scale.x) *
          (.19 + .81 * Math.max(0, Math.cos(turn)));
        p.x += Math.cos(f.rotation.y) * speed * dt;
        p.z -= Math.sin(f.rotation.y) * speed * dt;
        s.effort += (Math.min(1, .39 + .106 * speed + .18 * Math.abs(turn)) - s.effort) * (1 - Math.exp(-6 * dt));
      }
      RT.catches.swim(f, t + s.phase, still ? 0 : s.effort);
    }
  }




  /* ══════════════════════════════════════════════════════════════════════
     THE DOCK
     Where every trip starts and ends: a tackle shop on the left, the boat
     tied up on the right. Both are scan targets, so both get an ink outline
     and a clear silhouette.
     ══════════════════════════════════════════════════════════════════════ */

  /** The tackle shop: a timber shack on posts with a jetty running to it. */
  function tackleShop(colors) {
    const c = colors || {};
    const g = new THREE.Group();
    const wall = paper(c.shack || 0x9c6b45);
    const trim = paper(c.dark || 0x5c3a18);
    const roofM = paper(c.roof || 0x7a4a3a);

    // Body.
    g.add(part(new THREE.BoxGeometry(6.2, 3.6, 5.0), wall, { pos: [0, 1.8, 0], receive: true }));
    // Pitched roof, overhanging front and back.
    /* A 3-sided cylinder is a triangular prism, but THREE puts its first
       vertex at +Z — so rotating about Z (the obvious guess) leaves the apex
       pointing horizontally and the roof lying on its side. Rx(-90 degrees)
       swings that vertex to +Y and the prism's axis to Z, giving a ridge
       running front-to-back with the peak up where it belongs. */
    const roof = part(new THREE.CylinderGeometry(4.0, 4.0, 5.8, 3, 1, false), roofM,
                      { pos: [0, 4.84, 0], rot: [-Math.PI / 2, 0, 0] });
    roof.scale.set(1, 1, 0.62);      // local Z is height after the rotation
    g.add(roof);
    // Door and window.
    g.add(part(new THREE.BoxGeometry(1.3, 2.3, 0.16), trim, { pos: [-1.3, 1.15, 2.55] }));
    g.add(part(new THREE.BoxGeometry(1.6, 1.2, 0.14),
               paper(0x9fc9d8, { noMap: true }), { pos: [1.4, 2.1, 2.54] }));
    // Counter awning over the window.
    g.add(part(new THREE.BoxGeometry(2.4, 0.14, 1.1), trim, { pos: [1.4, 2.95, 3.0] }));

    // Hanging sign with a painted fish, so the hut says what it is.
    const sign = new THREE.Group();
    sign.add(part(new THREE.BoxGeometry(3.0, 1.0, 0.14), paper(0xf0e2c0), { pos: [0, 0, 0] }));
    const fish = fishSilhouette(1.5, 0xd2352b);
    fish.rotation.x = Math.PI / 2;      // stand it up on the board
    fish.position.set(0, 0, 0.1);
    sign.add(fish);
    sign.position.set(0, 4.0, 3.25);
    g.add(sign);

    // Posts into the water.
    for (const x of [-2.6, 2.6]) {
      for (const z of [-2.0, 2.0]) {
        g.add(part(new THREE.BoxGeometry(0.42, 3.0, 0.42), trim, { pos: [x, -1.5, z] }));
      }
    }
    ink(g);
    setShadow(g, true, true);
    return g;
  }

  let MAT_TEX = null;

  /** A worn mat with a back-arrow woven into it. */
  function matTexture(ink, cloth) {
    if (MAT_TEX) return MAT_TEX;
    const W = 512, H = 256;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.fillStyle = cloth;
    g.fillRect(0, 0, W, H);

    // A woven border.
    g.strokeStyle = ink;
    g.globalAlpha = 0.55;
    g.lineWidth = 10;
    g.strokeRect(18, 18, W - 36, H - 36);
    g.globalAlpha = 0.16;
    g.lineWidth = 3;
    for (let x = 34; x < W - 34; x += 14) {
      g.beginPath(); g.moveTo(x, 34); g.lineTo(x, H - 34); g.stroke();
    }
    g.globalAlpha = 1;

    // The arrow, pointing the way out.
    g.fillStyle = ink;
    g.beginPath();
    g.moveTo(120, H / 2);
    g.lineTo(210, H / 2 - 62);
    g.lineTo(210, H / 2 - 26);
    g.lineTo(392, H / 2 - 26);
    g.lineTo(392, H / 2 + 26);
    g.lineTo(210, H / 2 + 26);
    g.lineTo(210, H / 2 + 62);
    g.closePath();
    g.fill();

    MAT_TEX = new THREE.CanvasTexture(c);
    MAT_TEX.colorSpace = THREE.SRGBColorSpace;
    MAT_TEX.anisotropy = 4;
    return MAT_TEX;
  }

  /**
   * The way out of the shop: a mat on the floor with a back-arrow on it.
   * A door on a side wall kept falling outside the frame; a mat lies in front
   * of you, is unmistakably a "step here", and cannot be clipped away.
   */
  function exitMat(colors) {
    const c = colors || {};
    const g = new THREE.Group();
    const face = new THREE.MeshStandardMaterial({
      map: matTexture(c.matInk || '#3b2a1c', c.matCloth || '#b8664a'),
      roughness: 0.95, metalness: 0, flatShading: true
    });
    const edge = paper(c.matEdge || 0x8c4a35);
    const top = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.12, 2.4),
      [edge, edge, face, edge, edge, edge]);          // +Y face carries the weave
    top.position.y = 0.06;
    top.receiveShadow = true;
    g.add(top);
    outline(top);
    g.userData.mat = top;
    return g;
  }

  /** Planked jetty. `len` runs along -Z, away from the shore. */
  function jetty(len, colors) {
    const c = colors || {};
    const g = new THREE.Group();
    const plank = paper(c.dock || 0x7a5a3a);
    const post  = paper(c.dark || 0x5c3a18);
    const n = Math.max(2, Math.round(len / 0.92));
    for (let i = 0; i < n; i++) {
      g.add(part(new THREE.BoxGeometry(4.6, 0.22, 0.78), plank,
                 { pos: [0, 0, -i * 0.92], receive: true }));
    }
    for (let i = 0; i <= n; i += 4) {
      for (const x of [-1.9, 1.9]) {
        g.add(part(new THREE.BoxGeometry(0.34, 2.6, 0.34), post, { pos: [x, -1.3, -i * 0.92] }));
      }
    }
    /* Mooring cleats, low and on the edge. They used to be square posts a
       third of a unit tall standing proud in the middle of the walkway, which
       read as a support beam coming up through the decking rather than as
       something to tie a boat to. Now they sit at the very edge of the boards
       and barely clear them. */
    for (const z of [-1.5, -len + 1.5]) {
      g.add(part(new THREE.BoxGeometry(0.3, 0.12, 0.16), post, { pos: [2.12, 0.16, z] }));
      g.add(part(new THREE.CylinderGeometry(0.05, 0.05, 0.2, 6), post,
                 { pos: [2.12, 0.2, z], rot: [Math.PI / 2, 0, 0] }));
    }
    ink(g);
    setShadow(g, true, true);
    return g;
  }


  /* ══════════════════════════════════════════════════════════════════════
     INSIDE THE TACKLE SHOP
     A room you stand in rather than a card you read. The counter, the gear on
     the wall and the door are the three things you can pick, so choosing is
     the same act here as it is on the dock.
     ══════════════════════════════════════════════════════════════════════ */

  function shopInterior(colors) {
    const c = colors || {};
    const g = new THREE.Group();

    const W = 17, D = 13, H = 5.2;          // room, in units
    const wall  = paper(c.shopWall || 0xc9a678);
    const floor = paper(c.shopFloor || 0x8a6440);
    /* The shop's joinery: counter, shelves, the plaque on the wall. It used
       to take `c.dark`, which is the BOAT's charcoal trim - so a tackle shop
       full of pine furniture came out black. */
    const beam  = paper(c.shopWood || 0x6f5334);
    const metal = paper(0x6b6f76);

    /* Shell. Only three walls and a floor — the fourth is where the camera is,
       so it is left off rather than clipped through. */
    g.add(part(new THREE.BoxGeometry(W, 0.3, D), floor, { pos: [0, -0.15, 0], receive: true }));
    g.add(part(new THREE.BoxGeometry(W, H, 0.3), wall, { pos: [0, H / 2, -D / 2], receive: true }));
    g.add(part(new THREE.BoxGeometry(0.3, H, D), wall, { pos: [-W / 2, H / 2, 0], receive: true }));
    // The right wall wraps around an open four-by-2.4 unit casement.
    for (const [z, y, length, height] of [[-4.5, H/2, 4, H], [4, H/2, 5, H],
                                         [-.5, .85, 4, 1.7], [-.5, 4.65, 4, 1.1]]) {
      g.add(part(new THREE.BoxGeometry(.3, height, length), wall, { pos: [W / 2, y, z], receive: true }));
    }
    const rafter = paper(c.shopBeam || 0x8a6b48);
    g.add(part(new THREE.BoxGeometry(W, 0.3, D), rafter, { pos: [0, H, 0] }));
    // Exposed rafters, because it is a shack. Kept lighter than the trim so
    // the top of frame does not go to a dark band.
    for (let i = -2; i <= 2; i++) {
      g.add(part(new THREE.BoxGeometry(W - 0.6, 0.26, 0.3), rafter, { pos: [0, H - 0.35, i * 2.4] }));
    }
    // Skirting, to stop the walls meeting the floor in a bare seam.
    g.add(part(new THREE.BoxGeometry(W, 0.4, 0.16), beam, { pos: [0, 0.2, -D / 2 + 0.2] }));

    /* There WAS a window here - a flat pale-blue panel looking at nothing -
       and the one built further down this wall has the lake painted on it, so
       the room had two windows three feet apart. This is the wall it leaves
       behind. */

    /* ── The counter ─────────────────────────────────────────────────────── */
    /* Counter height is set against the man behind it: a shop counter comes up
       to about the waist of whoever is working it, and Walt is a shade over
       three units tall. At the old 1.25 he stood behind it like a child at a
       kitchen table. */
    const counter = new THREE.Group();
    counter.add(part(new THREE.BoxGeometry(8.2, 1.62, 1.7), floor, { pos: [0, 0.81, 0], receive: true }));
    counter.add(part(new THREE.BoxGeometry(8.6, 0.2, 2.0), beam, { pos: [0, 1.72, 0] }));
    // Panel front, so it is not one flat slab.
    for (const x of [-2.7, 0, 2.7]) {
      counter.add(part(new THREE.BoxGeometry(2.3, 1.0, 0.12), beam, { pos: [x, 0.82, 0.9] }));
    }
    // A till and a jar of something on top.
    counter.add(part(new THREE.BoxGeometry(1.1, 0.7, 0.8), metal, { pos: [-2.6, 2.17, 0] }));
    counter.add(part(new THREE.BoxGeometry(0.8, 0.12, 0.5), beam, { pos: [-2.6, 2.57, -0.2] }));
    counter.add(part(new THREE.CylinderGeometry(0.34, 0.34, 0.7, 10),
                     paper(0xd9e8c0, { transparent: true, opacity: 0.75, noMap: true }),
                     { pos: [2.7, 2.17, 0] }));
    counter.position.set(0, 0, -3.1);
    g.add(counter);
    g.userData.counter = counter;

    const keeper = RT.walt.create();
    keeper.position.set(0.6, 0, -4.7);
    g.add(keeper);
    g.userData.keeper = keeper;

    /* ── The gear on the back wall ───────────────────────────────────────── */
    const stock = new THREE.Group();
    // Pegboard.
    stock.add(part(new THREE.BoxGeometry(6.4, 3.4, 0.18), beam, { pos: [0, 0, 0] }));
    stock.add(part(new THREE.BoxGeometry(6.0, 3.0, 0.10), paper(c.pegboard || 0xd8bb8e),
                   { pos: [0, 0, 0.12], cast: false }));
    /* THE ROD LADDER, as a progress board.
       The rods you can own in this game, in ladder order: the ones you have
       at full colour, the rest greyed out. Built from primitives rather than
       painted panels - there is no artwork for a bamboo rod, and a wall of
       missing images was what made this board read as a jumble of angled
       sticks. Straight, small, and evenly spaced, because it is a rack.
       `rodLadder` comes from game.js; with nothing passed the board is empty
       rather than showing another game's rods. */
    const LADDER = (c.rodLadder || []).slice(0, 4);
    const owned = c.ownedRods || null;
    const SPAN = 4.2;
    const gap = LADDER.length > 1 ? SPAN / (LADDER.length - 1) : 0;
    for (let i = 0; i < LADDER.length; i++) {
      const rec = LADDER[i];
      const x = -gap * (LADDER.length - 1) / 2 + i * gap;
      const has = !owned || owned.indexOf(rec.id) >= 0;
      const look = rec.look || {};
      const tint = (v, fb) => {
        const col = new THREE.Color(has ? (v || fb) : 0x6f6a63);
        return paper(col.getHex(), { noMap: true });
      };
      const rod = new THREE.Group();
      const blank = tint(look.blank, 0x2f2a26), grip = tint(look.grip, 0xc9a978);
      rod.add(part(new THREE.CylinderGeometry(0.020, 0.042, 1.85, 6), blank, { pos: [0, 0.25, 0] }));
      rod.add(part(new THREE.CylinderGeometry(0.062, 0.062, 0.42, 8), grip, { pos: [0, -0.85, 0] }));
      // The reel, on the underside where a spinning reel hangs.
      rod.add(part(new THREE.CylinderGeometry(0.11, 0.11, 0.07, 10), tint(look.reel, 0xb4b8c2),
                   { pos: [0, -0.6, 0.16], rot: [0, 0, Math.PI / 2] }));
      // Straight up on its pegs. Nothing here is fanned or tilted.
      rod.position.set(x, 0.1, 0.34);
      stock.add(rod);
      for (const py of [-1.05, 0.75]) {
        stock.add(part(new THREE.CylinderGeometry(0.05, 0.05, 0.24, 7), metal,
                       { pos: [x, py, 0.26], rot: [Math.PI / 2, 0, 0] }));
      }
    }
    stock.position.set(-3.6, 3.0, -D / 2 + 0.35);
    g.add(stock);
    g.userData.stock = stock;

    // Shelf of tackle boxes beside it.
    const shelf = new THREE.Group();
    for (let row = 0; row < 2; row++) {
      shelf.add(part(new THREE.BoxGeometry(4.6, 0.18, 1.0), beam, { pos: [0, row * 1.3, 0] }));
      for (let i = 0; i < 3; i++) {
        shelf.add(part(new THREE.BoxGeometry(1.2, 0.7, 0.8),
                       paper([0xc4553f, 0x4a7a8c, 0xb8923f][(i + row) % 3]),
                       { pos: [-1.5 + i * 1.5, row * 1.3 + 0.44, 0] }));
      }
    }
    shelf.position.set(4.4, 2.2, -D / 2 + 0.6);
    g.add(shelf);

    /* A mounted trophy on the wall, because of course there is one. */
    const trophy = new THREE.Group();
    trophy.add(part(new THREE.BoxGeometry(3.2, 1.6, 0.2), beam, { pos: [0, 0, 0] }));
    const mounted = RT.catches.fish('laketrout',2.6);
    mounted.position.set(1.3,.082,.33);
    trophy.add(mounted);
    /* ON THE LEFT WALL, where it belongs. A quarter turn about Y swings the
       plaque's face round to +X so it looks across the room.

       It was invisible here for three reasons, none of them about the wall:
       the board was painted with the boat's charcoal trim, the fish used the
       see-through material meant for shoals under water, and the silhouette's
       bounding sphere describes somewhere it is not, so it was culled. */
    trophy.position.set(-W / 2 + 0.42, 3.1, -2.8);
    trophy.rotation.y = Math.PI / 2;
    g.add(trophy);

    /* The surrounding shop kit places the shore outside the window. */
    (function outsideWindow() {
      const win = new THREE.Group();
      const WW = 4.0, WH = 2.4;

      // Frame and a pair of bars, so it reads as a window and not a picture.
      const fr = 0.16;
      [[0, WH / 2 + fr / 2, WW + fr * 2, fr], [0, -WH / 2 - fr / 2, WW + fr * 2, fr],
       [-WW / 2 - fr / 2, 0, fr, WH + fr * 2], [WW / 2 + fr / 2, 0, fr, WH + fr * 2]]
        .forEach(function (b) {
          win.add(part(new THREE.BoxGeometry(b[2], b[3], 0.18), beam,
                       { pos: [b[0], b[1], -0.02] }));
        });
      win.add(part(new THREE.BoxGeometry(0.08, WH, 0.1), beam, { pos: [0, 0, 0.04] }));
      win.add(part(new THREE.BoxGeometry(WW, 0.08, 0.1), beam, { pos: [0, 0, 0.04] }));
      // A sill to stand a reel on.
      win.add(part(new THREE.BoxGeometry(WW + 0.5, 0.14, 0.42), beam,
                   { pos: [0, -WH / 2 - fr, 0.16] }));

      /* On the right wall, looking out over the beach. A quarter turn the
         other way from the trophy, so its face (+Z) points -X into the room. */
      /* The middle of the right wall, which runs from -6.5 to 6.5. */
      win.position.set(W / 2 - 0.38, 2.9, -0.5);
      win.rotation.y = -Math.PI / 2;
      g.add(win);
    })();

    /* ── The door out ────────────────────────────────────────────────────── */
    const door = new THREE.Group();
    door.add(part(new THREE.BoxGeometry(0.24, 3.3, 2.0), beam, { pos: [0, 1.65, 0] }));
    door.add(part(new THREE.BoxGeometry(0.30, 2.9, 1.6), paper(c.dock || 0x7a5a3a),
                  { pos: [0.06, 1.6, 0] }));
    door.add(part(new THREE.SphereGeometry(0.14, 8, 6), metal, { pos: [0.22, 1.6, 0.55] }));
    // Daylight in the gap, so it reads as the way out.
    door.add(part(new THREE.BoxGeometry(0.06, 2.7, 0.22),
                  paper(0xfff3c4, { emissive: 0xffe89a, emissiveIntensity: 0.7, noMap: true }),
                  { pos: [0.26, 1.6, -0.82], cast: false }));
    // On the back wall beside the tackle, not the side wall — on the side
    // wall it sat outside the frame and got clipped away.
    door.scale.z = .76;
    door.position.set(-7.57, 0, -D / 2 + 0.34);
    door.rotation.y = -Math.PI / 2;
    g.add(door);
    g.userData.door = door;

    /* The mat by the way out, right at the front of the room where the
       player is standing — this is what they actually pick to leave. */
    const mat = exitMat(c);
    mat.position.set(-1.2, 0, D / 2 - 2.6);
    g.add(mat);
    g.userData.mat = mat.userData.mat;

    /* No hanging bulb. It was strung over the counter on a flex and, from the
       one angle the shop is ever seen from, it hung squarely in front of the
       shopkeeper's face. The room is lit by the lamps in game.js instead. */

    ink(g);
    setShadow(g, true, true);
    return g;
  }


  /* ══════════════════════════════════════════════════════════════════════
     SIGNAGE
     Text painted onto the board itself, so a sign reads as a sign rather than
     needing a floating caption to explain it.
     ══════════════════════════════════════════════════════════════════════ */

  const SIGN_TEX = {};

  function signTexture(text, ink, board) {
    const key = text + '|' + ink + '|' + board;
    if (SIGN_TEX[key]) return SIGN_TEX[key];
    const W = 512, H = 192;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');

    g.fillStyle = board;
    g.fillRect(0, 0, W, H);
    // Plank lines and a little grain, so it is painted wood not a decal.
    g.strokeStyle = 'rgba(0,0,0,0.13)';
    g.lineWidth = 3;
    for (const y of [H / 3, (H * 2) / 3]) {
      g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
    }
    const r = U.rng(U.hash(text));
    g.strokeStyle = 'rgba(0,0,0,0.05)';
    g.lineWidth = 2;
    for (let i = 0; i < 40; i++) {
      const y = r.range(0, H);
      g.beginPath(); g.moveTo(0, y); g.lineTo(W, y + r.range(-3, 3)); g.stroke();
    }

    g.fillStyle = ink;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    let size = 78;
    g.font = 'bold ' + size + 'px "Trebuchet MS", Verdana, sans-serif';
    while (g.measureText(text).width > W - 56 && size > 20) {
      size -= 4;
      g.font = 'bold ' + size + 'px "Trebuchet MS", Verdana, sans-serif';
    }
    g.fillText(text, W / 2, H / 2 + 2);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    SIGN_TEX[key] = tex;
    return tex;
  }

  /** A painted board on a post. The text is on the board. */
  function signBoard(text, colors) {
    const c = colors || {};
    const g = new THREE.Group();
    const postMat = paper(c.dark || 0x5c3a18);

    g.add(part(new THREE.BoxGeometry(0.3, 3.0, 0.3), postMat, { pos: [0, 1.5, 0] }));
    g.add(part(new THREE.BoxGeometry(0.9, 0.24, 0.5), postMat, { pos: [0, 3.05, 0] }));

    // The face carries the texture; the rest of the box stays plain timber.
    const faceMat = new THREE.MeshStandardMaterial({
      map: signTexture(text, c.signInk || '#3b2a1c', c.signBoard || '#e8d5a8'),
      roughness: 0.9, metalness: 0, flatShading: true
    });
    const sides = paper(c.dock || 0x7a5a3a);
    const board = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.28, 0.16),
      [sides, sides, sides, sides, faceMat, sides]);   // +Z face is the painted one
    board.position.set(0, 3.5, 0.1);
    board.castShadow = true;
    g.add(board);
    outline(board);

    ink(g);
    setShadow(g, true, false);
    g.userData.board = board;
    return g;
  }

  /* ══════════════════════════════════════════════════════════════════════
     DOCKSIDE CLUTTER
     A working dock has things lying about. Everything here is scenery — it
     exists so the three places you can actually go feel like part of a lake
     someone uses, rather than three objects on empty water.
     ══════════════════════════════════════════════════════════════════════ */

  function crate(size, colors) {
    const c = colors || {};
    const s = size || 1;
    const g = new THREE.Group();
    const body = paper(c.dock || 0x7a5a3a);
    const slat = paper(c.dark || 0x5c3a18);
    g.add(part(new THREE.BoxGeometry(s, s * 0.85, s), body, { pos: [0, s * 0.42, 0] }));
    for (const y of [s * 0.18, s * 0.66]) {
      g.add(part(new THREE.BoxGeometry(s * 1.04, s * 0.1, s * 1.04), slat, { pos: [0, y, 0], cast: false }));
    }
    ink(g);
    return g;
  }

  function barrel(colors) {
    const c = colors || {};
    const g = new THREE.Group();
    g.add(part(new THREE.CylinderGeometry(0.46, 0.42, 1.3, 10), paper(c.barrel || 0x5b7f6a),
               { pos: [0, 0.65, 0] }));
    for (const y of [0.28, 1.02]) {
      g.add(part(new THREE.CylinderGeometry(0.49, 0.49, 0.1, 10), paper(c.dark || 0x5c3a18),
                 { pos: [0, y, 0], cast: false }));
    }
    ink(g);
    return g;
  }

  /** A frame of poles with fish hung up to dry. */
  function dryingRack(colors) {
    const c = colors || {};
    const g = new THREE.Group();
    const pole = paper(c.dark || 0x5c3a18);
    for (const x of [-1.5, 1.5]) {
      g.add(part(new THREE.BoxGeometry(0.16, 2.4, 0.16), pole, { pos: [x, 1.2, 0] }));
    }
    g.add(part(new THREE.BoxGeometry(3.3, 0.14, 0.14), pole, { pos: [0, 2.3, 0] }));
    const r = U.rng(4711);
    for (let i = 0; i < 4; i++) {
      const x = -1.1 + i * 0.73;
      const f = RT.catches.fish(['perch','bass','crappie','walleye'][i], r.range(.87,1.24));
      f.rotation.z = Math.PI / 2;
      f.position.set(x, 1.87, 0);
      g.add(f);
      g.add(part(new THREE.BoxGeometry(0.03, 0.5, 0.03), pole, { pos: [x, 2.08, 0], cast: false }));
    }
    ink(g);
    return g;
  }

  /** A ring buoy on a post — the most dockside object there is. */
  function lifeRing(colors) {
    const c = colors || {};
    const g = new THREE.Group();
    g.add(part(new THREE.BoxGeometry(0.16, 1.7, 0.16), paper(c.dark || 0x5c3a18), { pos: [0, 0.85, 0] }));
    const ring = part(new THREE.TorusGeometry(0.52, 0.16, 6, 14), paper(0xf4f1e8),
                      { pos: [0, 1.55, 0.12] });
    g.add(ring);
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + Math.PI / 4;
      g.add(part(new THREE.BoxGeometry(0.18, 0.34, 0.2), paper(0xd2352b),
                 { pos: [Math.cos(a) * 0.52, 1.55 + Math.sin(a) * 0.52, 0.12], rot: [0, 0, -a] }));
    }
    ink(g);
    return g;
  }

  /** A bench to sit on while the kettle boils. */
  function benchSeat(colors) {
    const c = colors || {};
    const g = new THREE.Group();
    const wood = paper(c.dock || 0x7a5a3a);
    const leg = paper(c.dark || 0x5c3a18);
    g.add(part(new THREE.BoxGeometry(2.6, 0.16, 0.7), wood, { pos: [0, 0.62, 0] }));
    g.add(part(new THREE.BoxGeometry(2.6, 0.6, 0.14), wood, { pos: [0, 0.98, -0.28] }));
    for (const x of [-1.1, 1.1]) {
      g.add(part(new THREE.BoxGeometry(0.16, 0.62, 0.6), leg, { pos: [x, 0.31, 0] }));
    }
    ink(g);
    return g;
  }

  /** Stacked pots and a coil of rope — the corner of a working dock. */
  function tackleClutter(colors) {
    const c = colors || {};
    const g = new THREE.Group();
    const r = U.rng(90125);
    for (let i = 0; i < 3; i++) {
      const p = part(new THREE.CylinderGeometry(0.42, 0.5, 0.42, 8), paper(c.barrel || 0x5b7f6a),
                     { pos: [r.range(-0.3, 0.3), 0.22 + i * 0.44, r.range(-0.3, 0.3)],
                       rot: [0, r.range(0, 3), 0] });
      g.add(p);
    }
    g.add(part(new THREE.TorusGeometry(0.42, 0.12, 5, 12), paper(0xd8c9a8),
               { pos: [0.95, 0.12, 0.5], rot: [-Math.PI / 2, 0, 0] }));
    ink(g);
    return g;
  }

  /** A lamp on a post, unlit in daylight but it dresses the jetty head. */
  function dockLamp(colors) {
    const c = colors || {};
    const g = new THREE.Group();
    const dark = paper(c.dark || 0x5c3a18);
    g.add(part(new THREE.BoxGeometry(0.2, 3.4, 0.2), dark, { pos: [0, 1.7, 0] }));
    g.add(part(new THREE.BoxGeometry(0.6, 0.16, 0.6), dark, { pos: [0, 3.42, 0] }));
    g.add(part(new THREE.BoxGeometry(0.44, 0.6, 0.44),
               paper(0xfff3c4, { emissive: 0xffe89a, emissiveIntensity: 0.45, noMap: true }),
               { pos: [0, 3.1, 0] }));
    g.add(part(new THREE.ConeGeometry(0.5, 0.4, 4), dark, { pos: [0, 3.6, 0], rot: [0, Math.PI / 4, 0] }));
    ink(g);
    return g;
  }

  /* The group labels used to say "desert", "space" and "vehicles + fx",
     because this file grew in Benny's Race Tracks and carried three other
     games' props along with it. Those are gone; these are the parts a lake
     is made of. */
  return {
    // materials and the shared building blocks
    paperTexture, skyTexture, waterTexture,
    paper, glow, outline, ink, part, setShadow, INK,

    // the shore, and what grows on it
    cloud, hillBackdrop, hill, pineTree, roundTree, bush, flowerPatch, fence,
    rock, boulder, flower, limb,

    // the town dock
    dock, jetty, dockLamp, signBoard, crate, barrel, dryingRack, lifeRing,
    benchSeat, exitMat,

    // the tackle shop, inside and out
    tackleShop, shopInterior, tackleClutter,

    // the vessel, the tackle, and what happens on the end of the line
    boat, canoe, kayak, vesselModel, rodRig, netRig, flexRod, updateRodRig, fishHook, baitModel, castMarker,
    castSplash, splashRing, updateSplashRing, surfaceDisc,

    // what is down there, and how it is shown
    fishSilhouette, fishShoal, updateShoal, drawShoalTo,
    biomePatch, updateBiomePatch, zoneRing, logJam,
    artifact, itemBeacon, updateItemBeacon
  };
})();
