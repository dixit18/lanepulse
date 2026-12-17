const $ = (id) => document.getElementById(id),
  colors = ["#53ecd6", "#b9acff", "#ffcb61", "#ff9985"];
const defaults = [
  [1, 45, 8],
  [2, 60, 8],
  [3, 75, 8],
  [4, 90, 8],
];
const read = (k, f) => {
  try {
    return JSON.parse(localStorage.getItem("lane1" + k)) ?? f;
  } catch {
    return f;
  }
};
const save = (k, v) => {
  try {
    localStorage.setItem("lane1" + k, JSON.stringify(v));
    return true;
  } catch {
    return false;
  }
};
const valid = (s) =>
  s &&
  [0, 3, 5, 10, 15].includes(s.lead) &&
  Array.isArray(s.lanes) &&
  s.lanes.length >= 1 &&
  s.lanes.length <= 4 &&
  s.lanes.every(
    ([id, sec, reps]) =>
      [id, sec, reps].every(Number.isInteger) &&
      id >= 1 &&
      id <= 99 &&
      sec >= 5 &&
      sec <= 599 &&
      reps >= 1 &&
      reps <= 99,
  ) &&
  new Set(s.lanes.map((a) => a[0])).size === s.lanes.length;
function incoming() {
  const m = new URLSearchParams(location.hash.slice(1)).get("set");
  if (!m) return;
  const [lead, ...groups] = m.split("_");
  const s = { lead: +lead, lanes: groups.map((x) => x.split("-").map(Number)) };
  return valid(s) ? s : null;
}
let config = incoming() || read("current", null);
if (!valid(config)) config = { lead: 5, lanes: defaults.slice(0, 3) };
let mode = "ready",
  base = 0,
  stamp = 0,
  raf,
  total = 0,
  sound = false,
  ctx,
  lock,
  previous,
  tiles = [];
const modal = $("dialog"),
  pad = (n) => String(n).padStart(2, "0"),
  time = (s, full = false) =>
    (full ? pad(Math.floor(s / 60)) : Math.floor(s / 60)) + ":" + pad(s % 60);
const svg = (d) =>
  '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' + d + '"/></svg>';
function wave(index) {
  let lines = "";
  for (let i = 0; i < 20; i++) {
    const start = 35 + i * 5;
    lines +=
      '<path d="M0 ' +
      start +
      " C140 " +
      (start - 80) +
      " 180 " +
      (140 - i * 3) +
      " 300 " +
      (66 + i * 4) +
      " S480 " +
      (start - 86) +
      " 660 " +
      (start + 20) +
      '"/>';
  }
  return (
    '<svg aria-hidden="true" class="waves" style="animation-delay:-' +
    index * 3 +
    's" viewBox="0 0 660 180" preserveAspectRatio="none" fill="none" stroke="currentColor" stroke-width="1.1">' +
    lines +
    "</svg>"
  );
}
const recoveryKey = "lanepulse.active.v1";
function checkpoint() {
  try {
    if (mode !== "running" && mode !== "paused") {
      sessionStorage.removeItem(recoveryKey);
      return;
    }
    sessionStorage.setItem(
      recoveryKey,
      JSON.stringify({
        config,
        mode,
        base,
        at: performance.timeOrigin + stamp,
        hash: location.hash,
      }),
    );
  } catch {
    /* Storage can be disabled. The clock still runs. */
  }
}
function recover() {
  if (performance.getEntriesByType("navigation")[0]?.type !== "reload") return;
  try {
    const s = JSON.parse(sessionStorage.getItem(recoveryKey));
    if (
      !s ||
      !valid(s.config) ||
      s.hash !== location.hash ||
      !["running", "paused"].includes(s.mode) ||
      !Number.isFinite(s.base) ||
      !Number.isFinite(s.at)
    )
      return;
    const delta = (performance.timeOrigin + performance.now() - s.at) / 1000;
    const duration = Math.max(
      ...s.config.lanes.map(([, seconds, reps]) => seconds * reps),
    );
    if (delta < 0 || s.base < -s.config.lead || s.base >= duration) return;
    if (s.mode === "running") s.base += delta;
    if (s.base >= duration) {
      s.mode = "done";
      s.base = duration;
    }
    return s;
  } catch {
    return;
  }
}
function reset(saved) {
  cancelAnimationFrame(raf);
  mode = "ready";
  base = 0;
  previous = -Infinity;
  total = Math.max(...config.lanes.map(([, s, r]) => s * r));
  const area = $("lanes");
  area.replaceChildren();
  area.style.setProperty("--n", config.lanes.length);
  area.dataset.n = config.lanes.length;
  tiles = config.lanes.map(([id, s, r], i) => {
    const el = document.createElement("article");
    el.style.setProperty("--c", colors[i]);
    el.innerHTML =
      wave(i) +
      '<div class="label"><b>Lane <i>' +
      pad(id) +
      "</i></b><span>Every " +
      time(s) +
      '</span></div><div class="reading"><span class="digits"></span><div class="phase"></div></div><div class="bottom"><span></span><div class="rail"><div></div></div></div>';
    area.append(el);
    return {
      el,
      s,
      r,
      digits: el.querySelector(".digits"),
      phase: el.querySelector(".phase"),
      rep: el.querySelector(".bottom span"),
      bar: el.querySelector(".rail div"),
    };
  });
  if (saved) {
    mode = saved.mode;
    previous = base = saved.base;
    stamp = performance.now();
  }
  ui();
  draw();
}
function set(el, v) {
  if (el.textContent !== v) el.textContent = v;
}
function ui() {
  checkpoint();
  const running = mode === "running",
    paused = mode === "paused",
    finished = mode === "done";
  $("edit").disabled = running;
  $("library").disabled = running || paused;
  $("edit").innerHTML =
    paused || finished
      ? svg("M3 4v6h6M3 10a9 9 0 1 1 1 7") + "Reset"
      : svg(
          "M3 7h5m4 0h9M3 17h10m4 0h4M12 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
        ) + "Edit set";
  $("start").innerHTML =
    (running ? svg("M8 5v14M16 5v14") : svg("M6 4l13 8-13 8Z")) +
    (running ? "Pause" : paused ? "Resume" : finished ? "Repeat" : "Start set");
  $("status").textContent = running
    ? "In session"
    : paused
      ? "Paused"
      : finished
        ? "Finished"
        : "Ready on deck";
  $("hint").textContent = running
    ? "Each clock counts down to the next send-off. The last interval ends at Done."
    : paused
      ? "Timers frozen. Resume to continue or reset to edit."
      : finished
        ? "Every lane has finished its last interval."
        : "All lanes start together" +
          (config.lead
            ? " after a " + config.lead + "-second countdown."
            : ".") +
          " Each runs at its own pace.";
  $("elapsed").textContent = time(Math.max(0, Math.floor(base)), true);
  wake();
}
function elapsed() {
  return base + (mode === "running" ? (performance.now() - stamp) / 1000 : 0);
}
function draw() {
  const t = elapsed(),
    ready = mode === "ready",
    pre = t < 0,
    live = mode === "running";
  if (live && t >= total) {
    mode = "done";
    base = total;
    ui();
    draw();
    return;
  }
  set($("elapsed"), time(Math.floor(Math.max(0, t)), true));
  set(
    $("title"),
    mode === "done"
      ? "Set complete"
      : mode === "paused"
        ? "Paused"
        : pre
          ? "Get ready"
          : "Pace clock",
  );
  let beep = false;
  for (const tile of tiles) {
    const { el, s, r, digits, phase, rep, bar } = tile;
    const done = t >= s * r,
      offset = t % s,
      go = live && !pre && !done && offset < 1;
    el.classList.toggle("done", done);
    el.classList.toggle("go", go);
    set(
      digits,
      ready
        ? time(s)
        : done
          ? "✓"
          : pre
            ? String(Math.ceil(-t))
            : go
              ? "GO"
              : time(Math.ceil(s - offset)),
    );
    set(
      phase,
      ready
        ? "Send-off"
        : done
          ? "Done"
          : mode === "paused"
            ? "Paused"
            : pre
              ? "Starts in"
              : go
                ? "Push off"
                : t >= s * (r - 1)
                  ? "To finish"
                  : "Next send-off",
    );
    set(
      rep,
      ready
        ? r + (r === 1 ? " rep" : " reps")
        : "Rep " + Math.max(1, Math.min(r, Math.floor(t / s) + 1)) + " / " + r,
    );
    bar.style.transform =
      "scaleX(" +
      (ready || done ? 1 : pre ? 1 + t / config.lead : 1 - offset / s) +
      ")";
    if (!pre && !done && offset < 0.24 && t - offset > previous) beep = true;
  }
  if (live) {
    if (beep && sound) tone();
    previous = t;
    raf = requestAnimationFrame(draw);
  }
}
function audio() {
  try {
    ctx ??= new AudioContext();
    ctx.resume().catch(() => {});
  } catch {
    sound = false;
  }
}
function tone() {
  if (!ctx || ctx.state !== "running") return;
  const o = ctx.createOscillator(),
    g = ctx.createGain(),
    at = ctx.currentTime;
  o.frequency.value = 920;
  g.gain.setValueAtTime(0.16, at);
  g.gain.exponentialRampToValueAtTime(0.001, at + 0.16);
  o.connect(g);
  g.connect(ctx.destination);
  o.start();
  o.stop(at + 0.18);
}
function updateSound() {
  $("sound").innerHTML =
    svg(
      "M3 9h4l5-5v16l-5-5H3z " +
        (sound ? "M16 8q4 4 0 8M19 5q7 7 0 14" : "M16 9l6 6m0-6-6 6"),
    ) + (sound ? "Beep on" : "Beep off");
  $("sound").setAttribute("aria-pressed", sound);
}
$("sound").onclick = () => {
  sound = !sound;
  if (sound) {
    audio();
    tone();
  }
  updateSound();
};
async function wake() {
  if (mode !== "running" || document.hidden) {
    lock?.release().catch(() => {});
    lock = null;
    $("device").textContent = "";
    return;
  }
  $("device").textContent = "Keep screen awake manually";
  if (!navigator.wakeLock || lock) return;
  try {
    const next = await navigator.wakeLock.request("screen");
    if (mode !== "running" || document.hidden || lock) {
      await next.release();
      return;
    }
    lock = next;
    $("device").textContent = "Screen awake";
    next.onrelease = () => {
      if (lock === next) {
        lock = null;
        $("device").textContent = "Keep screen awake manually";
      }
    };
  } catch {}
}
document.addEventListener("visibilitychange", wake);
$("start").onclick = () => {
  if (mode === "running") {
    base = elapsed();
    mode = "paused";
    cancelAnimationFrame(raf);
  } else {
    if (mode === "done") reset();
    if (mode === "ready") base = -config.lead;
    stamp = performance.now();
    mode = "running";
    if (sound) audio();
  }
  ui();
  draw();
};
function show(html) {
  $("sheet").innerHTML = html;
  if (!modal.open) modal.showModal();
}
function use(s) {
  config = s;
  save("current", s);
  if (location.hash)
    try {
      history.replaceState(null, "", location.pathname);
    } catch {}
  modal.close();
  reset();
}
$("edit").onclick = () => {
  if (mode === "done") {
    reset();
    return;
  }
  if (mode === "paused") {
    show(
      '<h2>Reset clocks?</h2><p>This stops the current round and keeps the lane settings.</p><button class="primary" id="confirm">Reset set</button>',
    );
    $("confirm").onclick = () => {
      modal.close();
      reset();
    };
    return;
  }
  show(
    '<h2>Edit set</h2><form id="settings"><div class="item"><div><label for="amount">Lanes</label><select id="amount"><option>1</option><option>2</option><option>3</option><option>4</option></select></div><div><label for="lead">Start delay</label><select id="lead">' +
      [0, 3, 5, 10, 15]
        .map((x) => '<option value="' + x + '">' + x + " seconds</option>")
        .join("") +
      '</select></div></div><p>Enter the time between starts, including rest. Use seconds or m:ss.</p><div class="fields"><span>Lane #</span><span>Interval</span><span>Reps</span></div><div id="rows"></div><p id="err" role="alert"></p><button class="primary">Apply set</button></form>',
  );
  $("amount").value = config.lanes.length;
  $("lead").value = config.lead;
  $("rows").innerHTML = defaults
    .map((d, i) => {
      const [id, s, r] = config.lanes[i] || d;
      return (
        '<div class="fields"><input type="number" min="1" max="99" required aria-label="Lane number ' +
        (i + 1) +
        '" value="' +
        id +
        '"><input aria-label="Interval ' +
        (i + 1) +
        '" value="' +
        time(s) +
        '" maxlength="5"><input aria-label="Reps ' +
        (i + 1) +
        '" type="number" min="1" max="99" required value="' +
        r +
        '"></div>'
      );
    })
    .join("");
  $("amount").onchange = () =>
    Array.from($("rows").children).forEach((row, i) => {
      row.style.display = i < +$("amount").value ? "grid" : "none";
      for (const input of row.children)
        input.disabled = i >= +$("amount").value;
    });
  $("amount").onchange();
  $("settings").onsubmit = (e) => {
    e.preventDefault();
    const lanes = Array.from($("rows").children)
      .slice(0, +$("amount").value)
      .map((row) => {
        const [a, b, c] = row.children,
          v = b.value.trim(),
          sec = /^\d:[0-5]\d$/.test(v)
            ? +v[0] * 60 + Number(v.slice(2))
            : /^\d{1,3}$/.test(v)
              ? +v
              : 0;
        return [+a.value, sec, +c.value];
      });
    const s = { lanes, lead: +$("lead").value };
    if (!valid(s)) {
      $("err").textContent =
        "Choose distinct lane numbers and intervals from 0:05 to 9:59.";
      return;
    }
    use(s);
  };
};
$("save").onclick = () => {
  show(
    '<h2>Save set</h2><form id="nameForm"><label for="name">Name on this device</label><input id="name" maxlength="36" required placeholder="Tuesday sprints"><button class="primary">Save to my sets</button></form>',
  );
  $("nameForm").onsubmit = (e) => {
    e.preventDefault();
    const name = $("name").value.trim();
    if (!name) return;
    const sets = read("sets", []);
    sets.unshift({ name, config });
    if (save("sets", sets))
      show("<h2>Set saved</h2><p>Find it in My sets on this browser.</p>");
    else
      show(
        "<h2>Storage unavailable</h2><p>Use Share set to keep a link instead.</p>",
      );
  };
};
$("library").onclick = () => {
  const sets = read("sets", []);
  show(
    "<h2>My sets</h2><p>Choose a saved setup. Only sets saved in this browser appear here.</p>",
  );
  if (!sets.length)
    $("sheet").insertAdjacentHTML(
      "beforeend",
      "<p>Use + Save set to add your first one.</p>",
    );
  sets.forEach(({ name, config: s }, i) => {
    const row = document.createElement("div");
    row.className = "item";
    const load = document.createElement("button");
    load.textContent =
      name + " · " + s.lanes.map((x) => time(x[1])).join(" / ");
    load.onclick = () => use(s);
    const del = document.createElement("button");
    del.textContent = "Delete";
    del.onclick = () => {
      if (confirm("Delete this saved set?")) {
        sets.splice(i, 1);
        save("sets", sets);
        $("library").click();
      }
    };
    row.append(load, del);
    $("sheet").append(row);
  });
};
$("share").onclick = async () => {
  const url =
    "https://dixit18.github.io/lanepulse/#set=" +
    [config.lead, ...config.lanes.map((l) => l.join("-"))].join("_");
  try {
    if (navigator.share) {
      await navigator.share({ title: "LanePulse set", url });
      return;
    }
    await navigator.clipboard.writeText(url);
    show(
      "<h2>Set link copied</h2><p>This shares the lane settings. Devices start independently.</p>",
    );
  } catch (e) {
    if (e.name !== "AbortError") {
      show(
        '<h2>Copy set link</h2><input readonly aria-label="Set link" id="url">',
      );
      $("url").value = url;
      $("url").select();
    }
  }
};
$("help").onclick = () =>
  show(
    '<h2>On deck</h2><p>Set a lane number, time between starts and number of repetitions for each group. Start once for every lane. GO marks each departure. The final interval counts down to Done.</p><p>Keep this page visible. The optional beep sounds for any departure. Use the display to identify the lane. Background tabs can silence sounds. With session storage enabled, refreshing this tab restores running or paused clocks. Turn sound back on after refreshing.</p><p>Saved setups stay in this browser. Sharing sends only the lane settings and delay. No accounts or tracking. GitHub Pages serves the site.</p><a href="../rally-arcade/">More from Rally Arcade ↗</a>',
  );
function setDeck(on) {
  document.body.classList.toggle("deck", on);
  $("full").setAttribute("aria-pressed", on);
  $("full").title = on ? "Exit deck view" : "Deck view";
  $("full").ariaLabel = $("full").title;
}
setDeck(false);
$("full").onclick = async () => {
  const on = !document.body.classList.contains("deck");
  setDeck(on);
  try {
    if (on && document.fullscreenEnabled)
      await document.documentElement.requestFullscreen();
    else if (!on && document.fullscreenElement) await document.exitFullscreen();
  } catch {} // Keep the compact layout in browsers that reject fullscreen.
};
document.addEventListener("fullscreenchange", () =>
  setDeck(!!document.fullscreenElement),
);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !document.fullscreenElement) setDeck(false);
});
document.addEventListener("keydown", (e) => {
  if (
    !modal.open &&
    !e.repeat &&
    e.code === "Space" &&
    e.target === document.body
  ) {
    e.preventDefault();
    $("start").click();
  }
});
window.addEventListener("hashchange", () => {
  const s = incoming();
  if (
    s &&
    (!["running", "paused"].includes(mode) ||
      confirm("Stop your current set and load this link?"))
  ) {
    modal.close();
    config = s;
    reset();
  }
});
updateSound();
const recovered = recover();
if (recovered) config = recovered.config;
reset(recovered);
if ("serviceWorker" in navigator && location.protocol !== "file:")
  navigator.serviceWorker.register("sw.js").catch(() => {});
