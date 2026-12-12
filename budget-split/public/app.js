const get = id => document.getElementById(id)
const form = document.querySelector("form")
const people = get("people")
const transfers = get("transfers")
const totals = get("totals")
const copy = get("copy")
let rows = 0
let summary = ""
function clearResult() {
  transfers.replaceChildren()
  totals.textContent = "Calculate again to see the current split."
  copy.disabled = true
}
function addRow() {
  if (people.children.length >= 30) return
  const group = document.createElement("fieldset")
  group.className = "record"
  const number = ++rows
  const legend = Object.assign(document.createElement("legend"), {textContent:`Person ${number}`})
  const name = Object.assign(document.createElement("input"), {id:`name-${number}`, maxLength:70, required:true})
  const amount = Object.assign(document.createElement("input"), {id:`amount-${number}`, type:"number", min:"0", max:"9999999",step:"0.01",value:"0",required:true})
  const nameLabel = Object.assign(document.createElement("label"), {htmlFor:name.id,textContent:"Name"})
  const amountLabel = Object.assign(document.createElement("label"), {htmlFor:amount.id,textContent:"Amount paid"})
  const remove = Object.assign(document.createElement("button"), {type:"button",textContent:"Remove",onclick:() => {
    if (people.children.length <= 2) { get("status").textContent = "Keep at least two people."; return }
    group.remove()
    clearResult()
  }})
  group.append(legend,nameLabel,name,amountLabel,amount,remove)
  people.append(group)
}
get("add").onclick = () => { addRow(); clearResult() }
form.addEventListener("input", clearResult)
form.addEventListener("submit", event => {
  event.preventDefault()
  const entries = Array.from(people.children, group => {
    const [name, amount] = group.querySelectorAll("input")
    return {name:name.value.trim(), paid:Math.round(Number(amount.value) * 100)}
  })
  if (entries.some(row => !row.name) || new Set(entries.map(row => row.name.toLowerCase())).size !== entries.length) {
    get("status").textContent = "Enter a different name for each person."
    return
  }
  get("status").textContent = ""
  const total = entries.reduce((sum,row) => sum + row.paid,0)
  const share = Math.floor(total / entries.length)
  const extra = total % entries.length
  const debts = []
  const credits = []
  entries.forEach((entry,index) => {
    const balance = entry.paid - share - Number(index < extra)
    if (balance < 0) debts.push({name:entry.name, amount:-balance})
    if (balance > 0) credits.push({name:entry.name, amount:balance})
  })
  const money = amount => new Intl.NumberFormat(undefined,{style:"currency",currency:get("currency").value}).format(amount / 100)
  totals.textContent = `Total ${money(total)} · ${money(share)}${extra ? `–${money(share + 1)}` : ""} per person`
  const messages = []
  let debtor = 0
  let creditor = 0
  while (debtor < debts.length && creditor < credits.length) {
    const from = debts[debtor]
    const to = credits[creditor]
    const amount = Math.min(from.amount,to.amount)
    messages.push(`${from.name} pays ${to.name} ${money(amount)}.`)
    from.amount -= amount
    to.amount -= amount
    if (!from.amount) debtor++
    if (!to.amount) creditor++
  }
  if (!messages.length) messages.push("Everyone is settled.")
  transfers.replaceChildren(...messages.map(message => Object.assign(document.createElement("li"), {className:"record",textContent:message})))
  summary = [totals.textContent,...messages].join("\n")
  copy.disabled = false
})
copy.onclick = async () => {
  try { await navigator.clipboard.writeText(summary); get("status").textContent = "Summary copied." }
  catch { get("status").textContent = "Select the summary to copy it manually." }
}
addRow()
addRow()

anythingShare({
  title:"Shared budget split",button:get("share"),status:get("status"),
  makeSnapshot:() => ({
    note:summary.split("\n")[0],
    rows:copy.disabled ? [] : Array.from(transfers.children,entry => ({title:entry.textContent,details:[]}))
  })
})
