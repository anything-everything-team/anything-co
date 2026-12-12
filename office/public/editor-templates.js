export const editorTemplates = {
  docs: [
    {
      title: "Meeting notes", description: "Agenda, decisions, and follow-up actions",
      data: { html: "<h1>Meeting notes</h1><p>Date · Attendees</p><h2>Agenda</h2><ul><li>What needs discussion?</li></ul><h2>Decisions</h2><p>Record each decision and its context.</p><h2>Action items</h2><ul><li>Action · Owner · Due date</li></ul>" }
    },
    {
      title: "Project brief", description: "Goals, milestones, and open questions",
      data: { html: "<h1>Project brief</h1><h2>Overview</h2><p>Describe the problem and who it affects.</p><h2>Success criteria</h2><ul><li>What outcome will show that the project worked?</li></ul><h2>Milestones</h2><p>Milestone · Owner · Target date</p><h2>Open questions</h2><ul><li>What needs a decision?</li></ul>" }
    }
  ],
  sheets: [
    {
      title: "Project budget", description: "Plan costs and calculate the difference",
      data: { rows: 15, columns: 5, cells: {
        A1: "Expense", B1: "Planned", C1: "Actual", D1: "Remaining", E1: "Notes",
        A2: "Supplies", A3: "Services", A4: "Equipment", A5: "Travel", A6: "Other",
        D2: "=B2-C2", D3: "=B3-C3", D4: "=B4-C4", D5: "=B5-C5", D6: "=B6-C6",
        A7: "Total", B7: "=SUM(B2:B6)", C7: "=SUM(C2:C6)", D7: "=B7-C7"
      } }
    },
    {
      title: "Simple timesheet", description: "Track daily hours and weekly totals",
      data: { rows: 15, columns: 5, cells: {
        A1: "Day", B1: "Project", C1: "Hours", D1: "Rate", E1: "Amount",
        A2: "Monday", A3: "Tuesday", A4: "Wednesday", A5: "Thursday", A6: "Friday",
        E2: "=C2*D2", E3: "=C3*D3", E4: "=C4*D4", E5: "=C5*D5", E6: "=C6*D6",
        A7: "Total", C7: "=SUM(C2:C6)", E7: "=SUM(E2:E6)"
      } }
    }
  ],
  slides: [
    {
      title: "Project update", description: "Present progress, risks, and next steps",
      data: { theme: "cloud", slides: [
        { heading: "Project update", body: "Team · Date", layout: "cover", notes: "Introduce the project and what this update covers." },
        { heading: "Progress", body: "Completed work\nCurrent milestone\nRecent results", layout: "bullets" },
        { heading: "Risks and decisions", body: "Open questions\nDecisions we need", layout: "bullets" },
        { heading: "Next steps", body: "Next milestone\nOwners and dates", layout: "bullets" }
      ] }
    },
    {
      title: "Pitch deck", description: "Explain a problem and propose a solution",
      data: { theme: "midnight", slides: [
        { heading: "Your idea", body: "One sentence that describes what you’re building", layout: "cover" },
        { heading: "The problem", body: "Who experiences it\nWhat they do today", layout: "bullets" },
        { heading: "The solution", body: "How it works\nWhy people would use it", layout: "bullets" },
        { heading: "What we need", body: "Timeline\nResources\nNext decision", layout: "bullets" }
      ] }
    }
  ]
}
