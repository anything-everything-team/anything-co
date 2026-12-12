(() => {
  // src/ui.js
  var el = (id) => document.getElementById(id);
  var root = () => el("editor");
  var out = () => el("output");
  var note = (message) => {
    el("status").textContent = message;
  };
  var element = (tag, text = "") => Object.assign(document.createElement(tag), { textContent: text });
  function button(label, action) {
    const control = element("button", label);
    control.type = "button";
    control.onclick = async () => {
      if (control.disabled) return;
      control.disabled = true;
      try {
        await action(control);
      } catch (error) {
        note(error.message || "Something went wrong.");
      } finally {
        control.disabled = false;
      }
    };
    return control;
  }
  function form(handler) {
    const form2 = el("form");
    form2.addEventListener("submit", async (event) => {
      event.preventDefault();
      const button2 = event.submitter;
      button2.disabled = true;
      try {
        await handler(new FormData(form2), form2);
      } catch (error) {
        note(error.message || "Something went wrong.");
      } finally {
        button2.disabled = false;
      }
    });
  }
  function table(head, rows) {
    const scroll = element("div");
    scroll.className = "table-wrap";
    const grid = document.createElement("table");
    const top = grid.createTHead().insertRow();
    head.forEach((label) => top.append(Object.assign(element("th", label), { scope: "col" })));
    const body = grid.createTBody();
    for (const row of rows) {
      const line = body.insertRow();
      row.forEach((value) => line.insertCell().textContent = String(value));
    }
    scroll.append(grid);
    return scroll;
  }
  var isoToday = () => (/* @__PURE__ */ new Date()).toLocaleDateString("sv-SE");

  // src/time.js
  var zoneList = Intl.supportedValuesOf("timeZone");
  root().innerHTML = `<form id="form"><label for="when">Day (UTC)</label><input id="when" name="date" type="date" required>
<label for="duration">Meeting length</label><select id="duration" name="duration"><option value="30">30 minutes</option><option value="60">1 hour</option><option value="90">90 minutes</option></select>
<div id="people"></div><datalist id="zones"><option value="UTC"></datalist>
<div class="buttons"><button id="add" type="button">Add time zone</button><button class="primary">Find meeting times</button></div></form>`;
  el("when").value = isoToday();
  el("zones").append(...zoneList.map((zone) => new Option(zone, zone)));
  function add(zone = "UTC") {
    if (el("people").children.length >= 8) return;
    const row = element("fieldset");
    row.className = "record";
    row.innerHTML = `<legend>Time zone</legend><label>City or zone<input name="zone" list="zones" required></label>
  <div class="field-pair"><label>Available from<input type="time" name="start" required value="09:00"></label><label>Available until<input type="time" name="end" required value="17:00"></label></div>`;
    row.querySelector('[name="zone"]').value = zone;
    row.append(button("Remove", () => {
      if (el("people").children.length > 1) row.remove();
    }));
    el("people").append(row);
  }
  el("add").onclick = () => add();
  add(Intl.DateTimeFormat().resolvedOptions().timeZone);
  add("Europe/London");
  var minutes = (value) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
  form(async (data) => {
    const dates = Date.parse(data.get("date") + "T00:00:00Z"), duration = Number(data.get("duration"));
    if (!Number.isFinite(dates)) throw new Error("Choose a valid date.");
    const starts = data.getAll("start"), ends = data.getAll("end");
    const people = data.getAll("zone").map((zone, i) => {
      let clock;
      try {
        clock = new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
      } catch {
        throw new Error("Choose a valid time zone: " + zone);
      }
      return { zone, clock, show: new Intl.DateTimeFormat(void 0, { timeZone: zone, dateStyle: "short", timeStyle: "short" }), start: minutes(starts[i]), end: minutes(ends[i]) };
    });
    const slots = [];
    for (let utc = 0; utc < 1440; utc += 30) {
      const begin = dates + utc * 6e4;
      const matched = people.every((person) => {
        if (person.start === person.end) return false;
        for (let offset = 0; offset < duration; offset++) {
          const time = minutes(person.clock.format(begin + offset * 6e4));
          if (person.start < person.end ? time < person.start || time >= person.end : time < person.start && time >= person.end) return false;
        }
        return true;
      });
      if (matched) slots.push([new Date(begin).toISOString().slice(11, 16) + " UTC", ...people.map((person) => person.show.format(begin))]);
    }
    out().replaceChildren(table(["Start", ...people.map((person) => person.zone)], slots));
    note(slots.length ? `${slots.length} possible starts.` : "No overlapping times on this UTC date.");
  });
})();
