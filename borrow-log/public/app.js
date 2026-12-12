const get = id => document.getElementById(id)
const form = document.querySelector("form")
const status = get("status")
const filter = get("filter")
const storageKey = "anything-co.borrow-log"
let loans = []
try { loans = JSON.parse(localStorage.getItem(storageKey) ?? "[]") }
catch { status.textContent = "The saved loan log could not be read." }
function save(next) {
  try { localStorage.setItem(storageKey, JSON.stringify(next)) }
  catch { status.textContent = "The browser could not save your loans."; return false }
  loans = next
  render()
  return true
}
function render() {
  const shown = loans.filter(loan => filter.value === "all" || loan.returned === (filter.value === "returned"))
  const list = get("loans")
  list.replaceChildren()
  get("empty").hidden = Boolean(shown.length)
  const today = new Date().toLocaleDateString("sv-SE")
  for (const loan of shown) {
    const row = document.createElement("li")
    row.className = "record"
    const title = Object.assign(document.createElement("strong"), {textContent:loan.item})
    const details = Object.assign(document.createElement("p"), {textContent:`${loan.direction} · ${loan.person}`})
    const date = Object.assign(document.createElement("p"), {textContent: loan.returned ? "Returned" :
      loan.due ? `${loan.due < today ? "Overdue" : "Due"} · ${loan.due}` : "No return date"})
    const toggle = Object.assign(document.createElement("button"), {textContent:loan.returned ? "Reopen" : "Mark returned",
      onclick:() => save(loans.map(row => row.id === loan.id ? {...row, returned:!row.returned} : row))})
    const remove = Object.assign(document.createElement("button"), {textContent:"Delete",
      onclick:() => { if (confirm("Delete this loan?")) save(loans.filter(row => row.id !== loan.id)) }})
    row.append(title,details,date,toggle,remove)
    list.append(row)
  }
}
form.addEventListener("submit", event => {
  event.preventDefault()
  const fields = Object.fromEntries(["item","person","direction","due"].map(id => [id,get(id).value.trim()]))
  if (!fields.item || !fields.person) { status.textContent = "Enter an item and a person."; return }
  if (save([{id:crypto.randomUUID(), returned:false, ...fields}, ...loans])) {
    form.reset()
    filter.value = "open"
    render()
    status.textContent = "Loan saved."
  }
})
filter.addEventListener("change", render)
render()

anythingShare({
  title:"Shared borrow log",button:get("share"),status,
  makeSnapshot:() => ({
    rows:loans.filter(loan => filter.value === "all" || loan.returned === (filter.value === "returned")).map(loan => ({
      title:loan.item,details:[loan.direction + " · " + loan.person, loan.returned ? "Returned" : loan.due ? "Due " + loan.due : "Still out"]
    })),
    note:"This shows the loans included by the sender."
  })
})
