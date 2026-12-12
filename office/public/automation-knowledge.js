import {articleDefinition} from "./automation-model.js";
import {articleTemplates} from "./automation-templates.js";
import {
  action, cancelChanges, copyItemLink, copyTitle, dateLabel, download, element, empty, field, fileTitle, heading,
  input, isActive, navRow, panel, pick, tabRow, templatePicker, textarea, toolbar, updated
} from "./automation-ui.js";

const statuses = {draft: "Draft", published: "Published", archived: "Archived"};

function inline(parent, text) {
  const tokens = /\[([^\]\n]{1,140})\]\((https?:\/\/[^\s)]+)\)|(\*\*[^*\n]+\*\*)|(`[^`\n]+`)/g;
  let end = 0;
  for (const match of text.matchAll(tokens)) {
    parent.append(document.createTextNode(text.slice(end, match.index)));
    if (match[1]) {
      try {
        const url = new URL(match[2]);
        if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) throw new Error();
        parent.append(Object.assign(element("a", match[1]), {href: url.href, rel: "noopener noreferrer", target: "_blank"}));
      } catch {
        parent.append(document.createTextNode(match[0]));
      }
    } else if (match[3]) {
      parent.append(element("strong", match[3].slice(2, -2)));
    } else {
      parent.append(element("code", match[4].slice(1, -1)));
    }
    end = match.index + match[0].length;
  }
  parent.append(document.createTextNode(text.slice(end)));
}

function markdown(value) {
  const doc = element("div", "", "au-reading");
  const lines = value.split(/\r?\n/);
  let list;
  let fenced;
  let paragraph;
  for (const raw of lines) {
    const line = raw.trim();
    if (/^`{3}/.test(line)) {
      if (fenced) {
        const pre = element("pre");
        pre.append(element("code", fenced.join("\n")));
        doc.append(pre);
        fenced = null;
      } else fenced = [];
      list = paragraph = null;
      continue;
    }
    if (fenced) { fenced.push(raw); continue; }
    if (!line) { list = paragraph = null; continue; }
    const marks = line.match(/^(#{1,4})\s+(.+)$/);
    const bullet = line.match(/^([-*]|\d+\.)\s+(.+)$/);
    if (marks) {
      list = paragraph = null;
      const section = element("h" + Math.max(3, marks[1].length + 1));
      inline(section, marks[2]);
      doc.append(section);
    } else if (bullet) {
      paragraph = null;
      const type = /^\d/.test(bullet[1]) ? "OL" : "UL";
      if (list?.tagName !== type) {
        list = element(type.toLowerCase());
        doc.append(list);
      }
      const row = element("li");
      inline(row, bullet[2]);
      list.append(row);
    } else if (line.startsWith("> ")) {
      list = paragraph = null;
      const quote = element("blockquote");
      inline(quote, line.slice(2));
      doc.append(quote);
    } else {
      list = null;
      if (paragraph) {
        paragraph.append(document.createTextNode(" "));
      } else {
        paragraph = element("p");
        doc.append(paragraph);
      }
      inline(paragraph, line);
    }
  }
  if (fenced) doc.append(element("pre", fenced.join("\n")));
  return doc;
}

export async function mountKnowledge(root, app) {
  const {sidebar, body} = panel(root, "Knowledge", "Keep policies, guides, and team notes in a searchable library.");
  let articles = await app.list("article");
  if (!isActive(app)) return;
  let selected = articles.find(article => article.id === app.detail)?.id ?? articles[0]?.id;
  let mode = "read";
  let dirty = false;
  let draft = null;
  let searchText = "";
  let category = "";
  let statusFilter = "";

  async function newArticle(title, data) {
    if (!cancelChanges(dirty)) return;
    const item = await app.create("article", title, articleDefinition({...data, status: "draft"}));
    if (!isActive(app)) return;
    articles = updated(articles, item);
    selected = item.id;
    searchText = category = statusFilter = "";
    mode = "edit";
    draft = null;
    dirty = false;
    render();
    body.querySelector("input")?.focus();
  }

  function render() {
    const current = articles.find(item => item.id === selected);
    const categories = [...new Set(articles.map(article => articleDefinition(article.data).category))].sort();
    sidebar.replaceChildren(element("h2", "Workspace library"));
    if (app.canEdit) sidebar.append(
      action(app, "New article", () => newArticle("Untitled article", {}), "primary"),
      templatePicker(app, articleTemplates, template => newArticle(template.title, template.data))
    );
    const search = input(searchText, {type: "search", placeholder: "Search articles", ariaLabel: "Search articles"});
    const section = pick([["", "All categories"], ...categories.map(value => [value, value])], category);
    section.setAttribute("aria-label", "Article category");
    const status = pick([["", "All statuses"], ...Object.entries(statuses)], statusFilter);
    status.setAttribute("aria-label", "Article status");
    const list = element("div", "", "au-list");
    const draw = () => {
      searchText = search.value;
      category = section.value;
      statusFilter = status.value;
      const query = searchText.trim().toLowerCase();
      const matches = articles.filter(record => {
        const data = articleDefinition(record.data);
        return (!category || data.category === category) && (!statusFilter || data.status === statusFilter) &&
          (!query || [record.title, data.summary, data.category, data.content, ...data.tags].join("\n").toLowerCase().includes(query));
      });
      list.replaceChildren(...matches.map(record => {
        const data = articleDefinition(record.data);
        return navRow(record.title, data.category + " · " + statuses[data.status], record.id === selected, () => {
          if (record.id === selected || !cancelChanges(dirty)) return;
          selected = record.id;
          draft = null;
          dirty = false;
          mode = "read";
          render();
        });
      }));
      if (!matches.length) list.append(element("p", "No matching articles.", "au-muted"));
    };
    search.addEventListener("input", draw);
    section.addEventListener("change", draw);
    status.addEventListener("change", draw);
    sidebar.append(search, section, status, list);
    draw();
    body.replaceChildren();
    if (!current) {
      body.append(empty("Start the workspace library", app.canEdit ? "Write an article to collect knowledge your team uses." : "The workspace has no articles yet."));
      return;
    }
    const data = articleDefinition(current.data);
    body.append(heading(current.title, statuses[data.status], data.category + (current.updatedAt ? " · Updated " + dateLabel(current.updatedAt) : "")));
    if (app.canEdit) body.append(tabRow([["read", "Read"], ["edit", "Edit"]], mode, next => {
      if (next === mode || !cancelChanges(dirty)) return;
      mode = next;
      dirty = false;
      draft = null;
      render();
    }));
    if (mode === "edit") {
      edit(current, data);
    } else {
      if (data.summary) body.append(element("p", data.summary, "au-summary"));
      if (data.tags.length) {
        const tags = element("div", "", "au-tags");
        tags.append(...data.tags.map(tag => element("span", tag, "au-badge")));
        body.append(tags);
      }
      body.append(data.content ? markdown(data.content) : empty("There’s no text in this article yet."));
      const copy = element("div");
      const controls = toolbar(action(app, "Download Markdown", () => download(
        "# " + current.title + "\n\n" + (data.summary ? data.summary + "\n\n" : "") + data.content + "\n",
        "text/markdown;charset=utf-8", fileTitle(current.title) + ".md")));
      if (app.link) controls.append(action(app, "Copy workspace link", () => copyItemLink(app, "knowledge", current.id, copy)));
      if (app.canEdit) controls.append(action(app, "Duplicate article", () => newArticle(copyTitle(current.title), data)));
      body.append(controls, copy);
    }
  }

  function edit(record, data) {
    draft ??= {title: record.title, ...structuredClone(data)};
    const stack = element("div", "", "au-stack");
    const title = input(draft.title, {maxLength: 100});
    const summary = textarea(draft.summary, 300, 3);
    const categoryInput = input(draft.category, {maxLength: 75});
    const tags = input(draft.tags.join(", "), {maxLength: 390});
    const content = textarea(draft.content, 36000, 13);
    const status = pick(Object.entries(statuses), draft.status);
    const columns = element("div", "", "au-two");
    columns.append(field("Category", categoryInput), field("Status", status));
    const preview = element("details", "", "au-card");
    preview.append(element("summary", "Preview article"), markdown(draft.content));
    preview.addEventListener("toggle", () => {
      if (preview.open) preview.lastElementChild.replaceWith(markdown(content.value));
    });
    for (const [key, control] of Object.entries({title, summary, category: categoryInput, tags, content, status})) {
      control.addEventListener("input", () => {
        draft[key] = key === "tags" ? control.value.split(",").map(tag => tag.trim()).filter(Boolean) : control.value;
        dirty = true;
      });
    }
    stack.append(field("Title", title), field("Summary", summary), columns, field("Tags", tags, "Separate tags with commas."),
      field("Article text", content, "Use Markdown headings, lists, code blocks, and links."), preview,
      toolbar(action(app, "Save article", async () => {
        const name = draft.title.trim();
        const next = articleDefinition(draft);
        if (!name) throw new Error("Give the article a title.");
        if (next.status === "published" && !next.content) throw new Error("Add text before publishing.");
        const saved = await app.update(record, name, next);
        if (!isActive(app)) return;
        articles = updated(articles, saved);
        draft = null;
        dirty = false;
        app.notice("Article saved.");
        render();
      }, "primary"), action(app, "Delete article", async () => {
        if (!confirm("Delete this article?")) return;
        await app.remove(record);
        if (!isActive(app)) return;
        articles = articles.filter(item => item.id !== record.id);
        selected = articles[0]?.id;
        mode = "read";
        draft = null;
        dirty = false;
        app.notice("Article deleted.");
        render();
      }, "muted")));
    body.append(stack);
  }

  render();
}
