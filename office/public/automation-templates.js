export const formTemplates = [
  {
    title: "Work request",
    description: "Capture the request, deadline, and priority.",
    data: {description: "Tell the team what you need and when you need it.", fields: [
      {label: "Request title", kind: "text", required: true},
      {label: "What needs to be done?", kind: "paragraph", required: true},
      {label: "Needed by", kind: "date", required: false},
      {label: "Priority", kind: "select", required: true, choices: ["Low", "Normal", "High"]}
    ]}
  },
  {
    title: "Meeting feedback",
    description: "Collect a rating and ideas for the next meeting.",
    data: {description: "Share feedback so we can make the next meeting more useful.", fields: [
      {label: "Which meeting are you reviewing?", kind: "text", required: true},
      {label: "How useful was it?", kind: "select", required: true, choices: ["Very useful", "Somewhat useful", "Needs improvement"]},
      {label: "What should we change?", kind: "paragraph", required: false}
    ]}
  },
  {
    title: "Event RSVP",
    description: "Collect attendance and questions for an event.",
    data: {description: "Please tell the organizer whether you can attend.", fields: [
      {label: "Your name", kind: "text", required: true},
      {label: "Will you attend?", kind: "select", required: true, choices: ["Yes", "No", "Unsure"]},
      {label: "Questions for the organizer", kind: "paragraph", required: false}
    ]}
  }
];

export const workflowTemplates = [
  {
    title: "Form follow-up task",
    description: "Create a task when a response arrives. Choose a workspace form in the builder.",
    data: {trigger: {kind: "form"}, action: {kind: "task", title: "Review incoming request",
      description: "Open the form responses and decide what needs to happen next."}}
  },
  {
    title: "Manual review task",
    description: "Start a review task when you run the workflow.",
    data: {trigger: {kind: "manual"}, action: {kind: "task", title: "Review current work",
      description: "Check the latest work, record findings, and assign any follow-up."}}
  },
  {
    title: "Meeting notes draft",
    description: "Create a knowledge article for decisions and follow-up.",
    data: {trigger: {kind: "manual"}, action: {kind: "article", title: "Meeting notes",
      description: "## Decisions\n\n## Follow-up actions\n\n## Open questions"}}
  }
];

export const articleTemplates = [
  {
    title: "Team onboarding",
    description: "Give a new teammate a first-week guide.",
    data: {category: "Onboarding", tags: ["onboarding"], content: "## First day\n\n## Accounts and access\n\n## First-week tasks\n\n## Who to contact"}
  },
  {
    title: "Operating procedure",
    description: "Document a repeatable process and how to check it.",
    data: {category: "Procedures", tags: ["procedure"], content: "## Purpose\n\n## Before you begin\n\n## Steps\n\n## Verify the result"}
  },
  {
    title: "Incident review",
    description: "Record what happened and follow-up work.",
    data: {category: "Reviews", tags: ["incident-review"], content: "## Summary and impact\n\n## Timeline\n\n## Contributing factors\n\n## Follow-up actions"}
  }
];
