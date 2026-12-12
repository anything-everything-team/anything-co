import {automationRequest} from "./automation-demo.js";
import {blankField, csvValue, formDefinition, formIssue, kinds, limits, validateResponses} from "./automation-model.js";
import {formTemplates} from "./automation-templates.js";
import {
  action, cancelChanges, checkbox, copyItemLink, copyTitle, dateLabel, download, element, empty, field, fileTitle, heading, input,
  isActive, navRow, panel, pick, post, tabRow, templatePicker, textarea, toolbar, updated
} from "./automation-ui.js";

const shown = {draft: "Draft", published: "Accepting responses", closed: "Closed"};

export async function mountForms(root, app) {
  const {sidebar, body} = panel(root, "Forms", app.demo ? "Try a form in this browser. Sign in for shared responses." : "Collect answers from people in this workspace.");
  let records = await app.list("form");
  if (!isActive(app)) return;
  let names = new Map();
  try {
    names = new Map((await app.members()).map(person => [person.id, person.name || person.email]));
  } catch {
    // The response table can still use the signed-in user’s name.
  }
  if (!isActive(app)) return;
  const linkedForm = records.find(record => record.id === app.detail);
  let selection = linkedForm?.id ?? records[0]?.id;
  let tab = app.canEdit && !linkedForm ? "builder" : "preview";
  let draft = null;
  let dirty = false;
  let renderId = 0;
  let sentKey = "";

  function choose(id) {
    if (id === selection || !cancelChanges(dirty)) return;
    selection = id;
    draft = null;
    dirty = false;
    sentKey = "";
    render();
  }

  function changeTab(key) {
    if (key === tab || !cancelChanges(dirty)) return;
    tab = key;
    draft = null;
    dirty = false;
    sentKey = "";
    render();
  }

  async function newForm(title, data) {
    if (!cancelChanges(dirty)) return;
    const definition = formDefinition({
      ...data, status: "draft", fields: data.fields.map(question => ({...question, id: crypto.randomUUID()}))
    });
    const record = await app.create("form", title, definition);
    if (!isActive(app)) return;
    records = updated(records, record);
    selection = record.id;
    draft = null;
    dirty = false;
    sentKey = "";
    tab = "builder";
    render();
    body.querySelector("input")?.focus();
  }

  function render() {
    const generation = ++renderId;
    const selected = records.find(record => record.id === selection);
    sidebar.replaceChildren(element("h2", "Workspace forms"));
    if (app.canEdit) sidebar.append(
      action(app, "New form", () => newForm("Untitled form", {
        fields: [{label: "Your answer", kind: "text", required: true}]
      }), "primary"),
      templatePicker(app, formTemplates, template => newForm(template.title, template.data))
    );
    const search = input("", {type: "search", placeholder: "Find a form", "ariaLabel": "Find a form"});
    const list = element("div", "", "au-list");
    const draw = () => {
      const query = search.value.trim().toLowerCase();
      const matches = records.filter(record => record.title.toLowerCase().includes(query));
      list.replaceChildren(...matches.map(record => navRow(record.title, shown[formDefinition(record.data).status],
        selected?.id === record.id, () => choose(record.id))));
      if (!matches.length) list.append(element("p", "No matching forms.", "au-muted"));
    };
    search.addEventListener("input", draw);
    sidebar.append(search, list);
    draw();

    body.replaceChildren();
    if (!selected) {
      body.append(empty("Choose a form", app.canEdit ? "Create a form, add questions, then publish it to your workspace." : "Open a form to preview its questions."));
      return;
    }
    const definition = formDefinition(selected.data);
    const header = element("div", "", "au-content-bar");
    header.append(heading(selected.title, shown[definition.status]));
    const controls = toolbar();
    const copy = element("div");
    if (app.link && !app.demo) {
      controls.append(action(app, "Copy workspace link", () => copyItemLink(app, "forms", selected.id, copy)));
    }
    if (app.canEdit) controls.append(action(app, "Duplicate form", () => newForm(copyTitle(selected.title), definition)));
    if (controls.childElementCount) header.append(controls);
    body.append(header, copy);
    const tabs = app.canEdit ? [["builder", "Build"], ["preview", "Fill out"], ["responses", "Responses"]] : [["preview", "Preview"]];
    body.append(tabRow(tabs, tab, changeTab));
    if (tab === "builder") build(selected, definition);
    if (tab === "preview") fillForm(selected, definition);
    if (tab === "responses") void responses(selected, generation);
  }

  function build(record, definition) {
    draft ??= {title: record.title, data: structuredClone(definition)};
    const editor = element("div", "", "au-stack");
    const title = input(draft.title, {maxLength: 100, required: true});
    const description = textarea(draft.data.description, 1600, 3);
    title.addEventListener("input", () => { draft.title = title.value; dirty = true; });
    description.addEventListener("input", () => { draft.data.description = description.value; dirty = true; });
    const questions = element("div", "", "au-stack");
    function drawQuestions() {
      questions.replaceChildren();
      for (const [index, question] of draft.data.fields.entries()) {
        const card = element("fieldset", "", "au-card au-question");
        card.append(element("legend", "Question " + (index + 1)));
        const label = input(question.label, {maxLength: 120, required: true});
        const type = pick(Object.entries(kinds), question.kind);
        const required = checkbox(question.required, "Required");
        label.addEventListener("input", () => { question.label = label.value; dirty = true; });
        type.addEventListener("change", () => { question.kind = type.value; dirty = true; drawQuestions(); });
        required.control.addEventListener("change", () => { question.required = required.control.checked; dirty = true; });
        const grid = element("div", "", "au-two");
        grid.append(field("Question label", label), field("Answer type", type));
        card.append(grid, required.label);
        if (["select", "checks"].includes(question.kind)) {
          const choices = textarea(question.choices.join("\n"), 1900, 3);
          choices.addEventListener("input", () => {
            question.choices = choices.value.split(/\r?\n/);
            dirty = true;
          });
          card.append(field("Options", choices, "Put one option on each line."));
        }
        function move(step) {
          const next = index + step;
          if (next < 0 || next >= draft.data.fields.length) return;
          [draft.data.fields[index], draft.data.fields[next]] = [draft.data.fields[next], draft.data.fields[index]];
          dirty = true;
          drawQuestions();
        }
        card.append(toolbar(
          action(app, "Move up", () => move(-1)),
          action(app, "Move down", () => move(1)),
          action(app, "Duplicate question", () => {
            if (draft.data.fields.length >= limits.fields) throw new Error("A form can have up to " + limits.fields + " questions.");
            draft.data.fields.splice(index + 1, 0, {...structuredClone(question), id: crypto.randomUUID()});
            dirty = true;
            drawQuestions();
          }),
          action(app, "Remove question", () => { draft.data.fields.splice(index, 1); dirty = true; drawQuestions(); }, "muted")
        ));
        questions.append(card);
      }
    }
    drawQuestions();
    async function commit(status) {
      const name = draft.title.trim();
      if (!name) throw new Error("Give this form a title.");
      const current = formDefinition({...draft.data, status});
      if (status === "published") {
        const issue = formIssue(current);
        if (issue) throw new Error(issue);
      }
      const saved = await app.update(record, name, current);
      if (!isActive(app)) return;
      records = updated(records, saved);
      draft = null;
      dirty = false;
      app.notice(status === "published" ? "Form published to the workspace." : "Form saved.");
      render();
    }
    editor.append(field("Title", title), field("Description", description), questions,
      action(app, "Add question", () => {
        if (draft.data.fields.length >= limits.fields) throw new Error("A form can have up to " + limits.fields + " questions.");
        draft.data.fields.push(blankField());
        dirty = true;
        drawQuestions();
      }),
      toolbar(
        action(app, definition.status === "draft" ? "Save draft" : "Save changes", () => commit(definition.status)),
        definition.status === "published" ?
          action(app, "Close responses", () => commit("closed"), "primary") :
          action(app, "Publish form", () => commit("published"), "primary"),
        action(app, "Delete form", async () => {
          if (!confirm("Delete this form and its responses?")) return;
          await app.remove(record);
          if (!isActive(app)) return;
          records = records.filter(item => item.id !== record.id);
          selection = records[0]?.id;
          dirty = false;
          draft = null;
          app.notice("Form deleted.");
          render();
        }, "muted")
      )
    );
    body.append(editor);
  }

  function fillForm(record, definition) {
    const canSubmit = app.canEdit && definition.status === "published";
    const issue = formIssue(definition);
    if (issue) {
      body.append(empty("This form is incomplete", issue));
      return;
    }
    if (definition.description) body.append(element("p", definition.description, "au-multiline au-muted"));
    if (!canSubmit) body.append(element("p", "Preview only. Submission requires a published form and editing access.", "au-muted"));
    const form = element("form", "", "au-stack");
    const getAnswer = new Map();
    for (const question of definition.fields) {
      const label = question.label + (question.required ? " (required)" : "");
      if (question.kind === "checks") {
        const group = element("fieldset", "", "au-card");
        group.append(element("legend", label));
        const boxes = question.choices.map(choice => checkbox(false, choice));
        group.append(...boxes.map(box => box.label));
        form.append(group);
        getAnswer.set(question.id, () => boxes.flatMap((box, index) => box.control.checked ? [question.choices[index]] : []));
      } else {
        const control = question.kind === "paragraph" ? textarea("", limits.answer, 4) :
          question.kind === "select" ? pick([["", "Choose an answer"], ...question.choices.map(choice => [choice, choice])]) :
          input("", {type: ["number", "email", "date"].includes(question.kind) ? question.kind : "text", maxLength: limits.answer});
        control.required = question.required && canSubmit;
        if (question.kind === "number") control.step = "any";
        form.append(field(label, control));
        getAnswer.set(question.id, () => control.value);
      }
    }
    if (canSubmit) {
      const send = element("button", "Submit response", "au-button primary");
      send.type = "submit";
      form.append(send);
      form.addEventListener("submit", async event => {
        event.preventDefault();
        if (send.disabled) return;
        const answers = Object.fromEntries([...getAnswer].map(([id, callback]) => [id, callback()]));
        const checked = validateResponses(definition, answers);
        if (checked.error) {
          app.notice(checked.error, true);
          return;
        }
        sentKey ||= crypto.randomUUID();
        send.disabled = true;
        try {
          const result = await automationRequest(app, "/automation/forms/" + record.id + "/submit",
            post({answers, revision: record.rev, requestKey: sentKey}));
          if (!isActive(app)) return;
          sentKey = "";
          form.reset();
          const runs = Number(result.workflows) || 0;
          app.notice(runs ? "Response submitted. " + runs + " workflow actions ran." : "Response submitted.");
        } catch (error) {
          app.notice(error.message, true);
        } finally {
          send.disabled = false;
        }
      });
    }
    body.append(form);
  }

  async function responses(record, generation) {
    const loading = element("p", "Loading responses…", "au-muted");
    body.append(loading);
    try {
      const result = await automationRequest(app, "/automation/forms/" + record.id + "/responses");
      if (generation !== renderId || !isActive(app)) return;
      loading.remove();
      const entries = result.responses;
      const current = formDefinition(record.data);
      const person = id => names.get(id) || (id === app.person?.id ? app.person.name : "") || "Workspace member";
      if (!entries.length) {
        body.append(empty("No responses yet", "Answers will appear here when members submit the form."));
        return;
      }
      let next = result.next;
      const total = result.total ?? entries.length;
      body.append(toolbar(element("strong", total + (total === 1 ? " response" : " responses")),
        action(app, "Refresh", render),
        action(app, "Download all CSV", async () => {
          const all = entries.slice();
          let cursor = next;
          while (cursor && isActive(app)) {
            const page = await automationRequest(app, "/automation/forms/" + record.id + "/responses?before=" + encodeURIComponent(cursor));
            all.push(...page.responses);
            cursor = page.next;
          }
          if (!isActive(app)) return;
          const columns = new Map(current.fields.map(question => [question.id, question.label]));
          for (const response of all) for (const answer of response.answers) {
            if (!columns.has(answer.id)) columns.set(answer.id, answer.label);
          }
          const rows = [["Submitted at", "Submitted by", ...columns.values()]];
          for (const response of all) {
            const values = new Map(response.answers.map(answer => [answer.id, answer.value]));
            rows.push([response.submittedAt, person(response.submittedBy), ...[...columns.keys()].map(id => values.get(id) ?? "")]);
          }
          download(rows.map(row => row.map(csvValue).join(",")).join("\r\n"), "text/csv;charset=utf-8", fileTitle(record.title) + ".csv");
        }, "primary")));
      if (total >= limits.responses) body.append(element("p", "This form has reached its response limit.", "au-muted"));
      body.append(element("p", total > entries.length ? "Summary of the latest " + entries.length + " responses." : "Answer summary", "au-muted"));
      const chart = element("div", "", "au-summary-grid");
      for (const question of current.fields) {
        const values = entries.map(response => response.answers.find(answer => answer.id === question.id)?.value)
          .filter(value => Array.isArray(value) ? value.length > 0 : Boolean(value));
        const card = element("div", "", "au-card");
        card.append(element("h4", question.label), element("p", values.length + " answered", "au-muted"));
        if (question.choices.length && ["checks", "select"].includes(question.kind)) {
          for (const choice of question.choices) {
            const count = values.filter(value => Array.isArray(value) ? value.includes(choice) : value === choice).length;
            const line = element("div", "", "au-meter");
            const meter = element("meter");
            meter.max = entries.length;
            meter.value = count;
            meter.setAttribute("aria-label", choice);
            line.append(element("small", choice), meter, element("small", String(count)));
            card.append(line);
          }
        }
        chart.append(card);
      }
      body.append(chart);
      const list = element("div", "", "au-stack");
      function append(responses) {
        for (const response of responses) {
          const card = element("details", "", "au-card");
          card.append(element("summary", person(response.submittedBy) + " · " + dateLabel(response.submittedAt)));
          const answers = element("dl", "", "au-answers");
          for (const answer of response.answers) {
            const value = Array.isArray(answer.value) ? answer.value.join(", ") : answer.value;
            answers.append(element("dt", answer.label), element("dd", value || "—"));
          }
          card.append(answers);
          list.append(card);
        }
      }
      append(entries);
      body.append(list);
      const loadMore = action(app, "Load earlier responses", async button => {
        const page = await automationRequest(app, "/automation/forms/" + record.id + "/responses?before=" + encodeURIComponent(next));
        if (generation !== renderId || !isActive(app)) return;
        entries.push(...page.responses);
        append(page.responses);
        next = page.next;
        button.hidden = !next;
      });
      loadMore.hidden = !next;
      body.append(toolbar(loadMore));
    } catch (error) {
      if (generation === renderId && isActive(app)) {
        loading.textContent = error.message;
        app.notice(error.message, true);
      }
    }
  }

  render();
}
