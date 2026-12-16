// 사무실 한 층. 앱 OfficeScene.swift와 같은 자리, 같은 길이다. 한쪽 좌표를 바꾸면 다른 쪽도 바꾼다.
// working은 자기 책상, meeting은 회의실, 그 밖은 휴게실. 상태가 바뀌면 문을 지나 걸어간다.
import { publicFile } from "./api.js";

const SIDE = 256, HALL = 32, W = SIDE * 2, H = SIDE * 2 + HALL, HALL_Y = SIDE + HALL / 2;
const CELL = 68, SPEED = 48;
const FEET = 54 + 2, WAIST = 38 + 2;   // 앱은 64칸 기준이고 여기 칸은 68이라 2를 더한다
const COLOR = { ink: "#2b2119", paper: "#fcf5e3", work: "#38783d", meet: "#3b6bad", rest: "rgba(43,33,25,.65)" };

const s = (x, y, pose, ax = x, ay = y) => ({ x, y, pose, ax, ay });
const desks = [
  s(34, 118, "front", 34, 100), s(69, 118, "front", 69, 100), s(187, 118, "front", 187, 100), s(222, 118, "front", 222, 100),
  s(64, 80, "back", 64, 96), s(128, 80, "back", 128, 96), s(192, 80, "back", 192, 96),
  s(34, 160, "back", 34, 178), s(69, 160, "back", 69, 178), s(187, 160, "back", 187, 178), s(222, 160, "back", 222, 178)];
const ROOMS = [
  { img: "room_office", ox: 0, oy: 0, seats: desks, aisle: [[128, 250], [128, 100]] },
  { img: "room_office_make", ox: SIDE, oy: 0, aisle: [[128, 250], [128, 170]],
    seats: [s(39, 191, "front", 39, 170), s(86, 191, "front", 86, 170), s(200, 140, "stand"), s(200, 218, "stand"),
      s(120, 110, "stand"), s(155, 150, "stand"), s(130, 190, "stand"), s(160, 110, "stand")] },
  { img: "room_meeting", ox: 0, oy: SIDE + HALL, aisle: [[128, 6], [128, 60], [225, 60]],
    seats: [...[64, 86, 107, 151, 172, 193].map((x) => s(x, 150, "front", x, 120)),
      ...[64, 86, 107, 128, 150, 172, 193].map((x) => s(x, 185, "back", x, 205)),
      ...[60, 85, 110, 135, 160, 185, 212].map((x) => s(x, 112, "stand"))] },
  { img: "room_lounge", ox: SIDE, oy: SIDE + HALL, aisle: [[128, 6], [128, 50]],
    seats: [[90, 80], [130, 90], [170, 80], [110, 130], [150, 130], [190, 120], [80, 170], [130, 175], [175, 170], [200, 200]]
      .map(([x, y]) => s(x, y, "stand")) }];
const ROW = { south: 1, north: 2, east: 3, west: 4 };

const roomOf = (e) => (e.status === "working" ? (e.team === "make" ? 1 : 0) : e.status === "meeting" ? 2 : 3);
function seatAt(r, i) {
  const d = ROOMS[r], b = d.seats[i % d.seats.length], lap = Math.floor(i / d.seats.length) * 10;
  return { room: r, i, x: b.x + lap + d.ox, y: b.y + d.oy, ax: b.ax + lap + d.ox, ay: b.ay + d.oy, pose: lap ? "stand" : b.pose };
}
function pathTo(a, b) {
  const w = (r) => ROOMS[r].aisle.map(([x, y]) => [x + ROOMS[r].ox, y + ROOMS[r].oy]);
  const A = w(a.room), B = w(b.room);
  const p = [[a.ax, a.ay], [A.at(-1)[0], a.ay]];
  if (a.room !== b.room) p.push(...[...A].reverse(), [A[0][0], HALL_Y], [B[0][0], HALL_Y], ...B);
  p.push([B.at(-1)[0], b.ay], [b.ax, b.ay], [b.x, b.y]);
  return p;
}

const images = new Map();
function image(url) {
  let i = images.get(url);
  if (!i) { i = new Image(); i.src = url; images.set(url, i); }
  return i.complete && i.naturalWidth ? i : null;
}
const failed = (url) => { const i = images.get(url); return i && i.complete && !i.naturalWidth; };

export class Office {
  constructor(canvas, onPick) {
    this.c = canvas; this.g = canvas.getContext("2d"); this.people = []; this.walk = new Map(); this.big = false; this.last = 0;
    canvas.addEventListener("click", (ev) => { const p = this.hit(ev); if (p) onPick(p.id); });
    canvas.addEventListener("mousemove", (ev) => { canvas.style.cursor = this.hit(ev) ? "pointer" : "default"; });
    const loop = (t) => {
      if (!this.c.isConnected) return;   // 다른 화면으로 가면 멈춘다
      // 초당 20번이면 걸음이 매끄럽고 배터리를 덜 쓴다.
      if (t - this.last >= 50) { this.step(Math.min((t - this.last) / 1000, 0.1)); this.draw(t); this.last = t; }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  sync(people) {
    this.people = people;
    const used = [0, 0, 0, 0], rank = {};
    for (const e of people) {
      const t = e.team === "make" ? 1 : 0, mine = (rank[t] = (rank[t] ?? -1) + 1), r = roomOf(e);
      const seat = seatAt(r, r <= 1 ? mine : used[r]++), w = this.walk.get(e.id);
      if (!w) this.walk.set(e.id, { x: seat.x, y: seat.y, seat, path: [], face: seat.pose === "back" ? "north" : "south" });
      else if (w.seat.room !== seat.room || w.seat.i !== seat.i) { w.path = pathTo(w.seat, seat); w.seat = seat; }
    }
    for (const id of this.walk.keys()) if (!people.some((e) => e.id === id)) this.walk.delete(id);
  }

  step(dt) {
    for (const w of this.walk.values()) {
      let left = SPEED * dt;
      while (left > 0 && w.path.length) {
        const [nx, ny] = w.path[0], dx = nx - w.x, dy = ny - w.y, d = Math.hypot(dx, dy);
        if (d > 0.5) w.face = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "east" : "west") : dy > 0 ? "south" : "north";
        if (d <= left) { w.x = nx; w.y = ny; w.path.shift(); left -= d; } else { w.x += dx / d * left; w.y += dy / d * left; left = 0; }
      }
    }
  }

  /** 담은 칸에 맞춘 배율. 크게 보기면 방 하나가 칸 너비에 찬다. */
  fit() {
    const box = this.c.parentElement, dpr = window.devicePixelRatio || 1;
    // 좁은 화면은 칸 높이가 그림을 따라오므로 너비에만 맞춘다.
    const wide = matchMedia("(min-width:901px)").matches;
    const all = wide ? Math.min(box.clientWidth / W, box.clientHeight / H) : box.clientWidth / W;
    const u = this.big ? Math.max(box.clientWidth / SIDE, all * 1.6) : all;
    const w = Math.round(W * u * dpr), h = Math.round(H * u * dpr);
    if (this.c.width !== w || this.c.height !== h) {
      this.c.width = w; this.c.height = h;
      this.c.style.width = `${w / dpr}px`; this.c.style.height = `${h / dpr}px`;
    }
    this.u = u; this.dpr = dpr;
    return u * dpr;
  }

  draw(t) {
    const k = this.fit(), g = this.g;
    g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingEnabled = false;
    g.fillStyle = "#c7a370"; g.fillRect(0, 0, this.c.width, this.c.height);
    const tile = image("art/floor_corridor.png");
    if (tile) for (let x = 0; x < W; x += 32) g.drawImage(tile, Math.round(x * k), Math.round(SIDE * k), Math.ceil(32 * k), Math.ceil(HALL * k));
    for (const r of ROOMS) { const i = image(`art/${r.img}.png`); if (i) g.drawImage(i, Math.round(r.ox * k), Math.round(r.oy * k), Math.ceil(SIDE * k), Math.ceil(SIDE * k)); }
    const list = this.people.map((e) => [e, this.walk.get(e.id)]).filter((p) => p[1]).sort((a, b) => a[1].y - b[1].y);
    for (const [e, w] of list) this.person(e, w, t, k);
    for (const [e, w] of list) this.name(e, w);
    // 가장 최근에 말한 한 사람의 말풍선만 띄운다. 모두 띄우면 서로 가린다.
    const said = list.filter(([e, w]) => !w.path.length && e.current_text && (e.status === "working"
      || (e.status === "meeting" && !/^회의(: | 발언 준비)/.test(e.current_text))));
    if (this.u >= 0.75) for (const [e, w] of said.sort((a, b) => (a[0].updated_at < b[0].updated_at ? 1 : -1)).slice(0, 1)) this.bubble(e, w);
  }

  person(e, w, t, k) {
    const g = this.g, moving = w.path.length > 0, seated = !moving && w.seat.pose !== "stand";
    const cut = seated ? WAIST : FEET, dx = Math.round((w.x - CELL / 2) * k), dy = Math.round((w.y - cut) * k), dw = Math.round(CELL * k), dh = Math.round(cut * k);
    const url = `art/staff_${e.id}.png`, sheet = image(url);
    if (sheet) {
      let col = 0, row = 0;
      if (moving) { row = ROW[w.face]; col = Math.floor(t / 100) % 8; }
      else if (w.seat.pose === "back") col = 1;
      else if (e.status === "working") col = 2 + Math.floor(t / 200) % 4;
      g.drawImage(sheet, col * CELL, row * CELL, CELL, cut, dx, dy, dw, dh);
    } else if (failed(url)) {
      // 새로 채용한 직원은 묶음 그림이 없다. 저장소에 올라온 그림을 쓴다.
      const one = image(publicFile("art", `staff_${e.id}_${w.seat.pose === "back" && !moving ? "back" : "idle"}.png`));
      if (one) {
        const off = (CELL - one.naturalWidth) / 2, h = Math.min(one.naturalHeight, cut - off);
        g.drawImage(one, 0, 0, one.naturalWidth, h, Math.round((w.x - one.naturalWidth / 2) * k), Math.round((w.y - cut + off) * k), Math.round(one.naturalWidth * k), Math.round(h * k));
      } else {
        g.fillStyle = "#e0913a"; g.beginPath(); g.arc(w.x * k, (w.y - 26) * k, 7 * k, 0, 7); g.fill();
        g.beginPath(); g.roundRect((w.x - 9) * k, (w.y - 18) * k, 18 * k, 17 * k, 3 * k); g.fill();
      }
    }
  }

  // 글자는 화면 픽셀로 그린다. 그림과 같이 늘리면 흐려진다.
  css() { this.g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); }

  name(e, w) {
    const g = this.g, u = this.u, size = Math.max(9, Math.min(13, 5 * u));
    this.css();
    g.font = `700 ${size}px system-ui, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
    const tw = g.measureText(e.name).width + 10, x = w.x * u, y = w.y * u + 2 * u, h = size + 5;
    g.fillStyle = e.status === "working" ? COLOR.work : e.status === "meeting" ? COLOR.meet : COLOR.rest;
    g.beginPath(); g.roundRect(x - tw / 2, y - h / 2, tw, h, h / 2); g.fill();
    g.fillStyle = "#fff"; g.fillText(e.name, x, y + 0.5);
  }

  bubble(e, w) {
    const g = this.g, u = this.u, view = this.c.parentElement, left = view.scrollLeft, full = Math.min(W * u, left + view.clientWidth), width = Math.min(230, full - left - 16);
    this.css();
    g.font = "500 12px system-ui, sans-serif"; g.textAlign = "left"; g.textBaseline = "top";
    const text = e.current_text.replace(/[*`#]/g, "").replace(/\s+/g, " ").trim(), lines = [];
    let cur = "";
    for (const ch of text) {
      if (g.measureText(cur + ch).width > width - 18) { lines.push(cur); cur = ch.trim(); if (lines.length === 3) break; } else cur += ch;
    }
    if (lines.length === 3 && cur) lines[2] = `${lines[2].slice(0, -1)}…`; else if (cur) lines.push(cur);
    const h = lines.length * 16 + 12, x = Math.min(Math.max(w.x * u - width / 2, left + 8), full - width - 8);
    const y = Math.max(6, (w.y - 34) * u - h);
    g.fillStyle = COLOR.paper; g.strokeStyle = COLOR.ink; g.lineWidth = 1.5;
    g.beginPath(); g.roundRect(x, y, width, h, 8); g.fill(); g.stroke();
    g.fillStyle = COLOR.ink; lines.forEach((l, i) => g.fillText(l, x + 9, y + 7 + i * 16));
  }

  hit(ev) {
    const r = this.c.getBoundingClientRect(), x = (ev.clientX - r.left) / this.u, y = (ev.clientY - r.top) / this.u;
    return this.people.filter((e) => { const w = this.walk.get(e.id); return w && Math.abs(x - w.x) < 14 && y > w.y - 36 && y < w.y + 8; })
      .sort((a, b) => this.walk.get(b.id).y - this.walk.get(a.id).y)[0];
  }
}
