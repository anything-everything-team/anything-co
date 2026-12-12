const IDENTIFIER = /^[A-Za-z_][A-Za-z_0-9.]*/
const NUMBER = /^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/i
const REFERENCE = /^\$?([A-Za-z]{1,3})\$?([1-9]\d{0,3})/
const PRECEDENCE = { "=": 1, "<>": 1, "<": 1, ">": 1, "<=": 1, ">=": 1, "&": 2, "+": 3, "-": 3, "*": 4, "/": 4, "^": 5 }

class Calculation extends Error {}
const fail = message => { throw new Calculation(message) }
const finite = value => Number.isFinite(value) ? value : fail("#NUM!")

function tokenize(source) {
  const tokens = []
  for (let index = 0; index < source.length;) {
    const part = source.slice(index)
    if (/^\s/.test(part)) { index++; continue }
    if (part[0] === '"') {
      const literal = /^"((?:[^"]|"")*)"/.exec(part)
      if (!literal) fail("#ERROR!")
      tokens.push({ type: "literal", value: literal[1].replaceAll('""', '"') })
      index += literal[0].length
      continue
    }
    const number = NUMBER.exec(part)
    if (number) {
      tokens.push({ type: "literal", value: finite(Number(number[0])) })
      index += number[0].length
      continue
    }
    const reference = REFERENCE.exec(part)
    if (reference && !/[\w.(]/.test(part[reference[0].length] ?? "")) {
      tokens.push({ type: "reference", value: reference[1].toUpperCase() + reference[2] })
      index += reference[0].length
      continue
    }
    const word = IDENTIFIER.exec(part)
    if (word) {
      tokens.push({ type: "word", value: word[0].toUpperCase() })
      index += word[0].length
      continue
    }
    const symbol = /^(?:<>|<=|>=|[-+*/^%&,():=<>])/.exec(part)
    if (!symbol) fail("#ERROR!")
    tokens.push({ type: symbol[0] })
    index += symbol[0].length
  }
  tokens.push({ type: "end" })
  return tokens
}

function parse(source) {
  if (source.length > 500) fail("#ERROR!")
  const tokens = tokenize(source)
  let index = 0
  const peek = () => tokens[index].type
  const take = kind => {
    const next = tokens[index++]
    if (kind && next?.type !== kind) fail("#ERROR!")
    return next
  }

  function primary() {
    const token = take()
    if (token.type === "literal") return token
    if (token.type === "(") {
      const inner = expression(1)
      take(")")
      return inner
    }
    if (token.type === "+" || token.type === "-") {
      return { type: "sign", sign: token.type, value: expression(5) }
    }
    if (token.type === "reference") {
      if (peek() !== ":") return token
      take(":")
      return { type: "range", from: token.value, to: take("reference").value }
    }
    if (token.type === "word") {
      if (peek() !== "(") {
        if (token.value === "TRUE" || token.value === "FALSE") return { type: "literal", value: token.value === "TRUE" }
        fail("#NAME?")
      }
      take("(")
      const args = []
      if (peek() !== ")") {
        args.push(expression(1))
        while (peek() === ",") {
          take(",")
          args.push(expression(1))
        }
      }
      take(")")
      return { type: "call", name: token.value, args }
    }
    fail("#ERROR!")
  }

  function expression(minimum) {
    let left = primary()
    while (peek() === "%") {
      take("%")
      left = { type: "percent", value: left }
    }
    while ((PRECEDENCE[peek()] ?? 0) >= minimum) {
      const operator = take().type
      const right = expression(PRECEDENCE[operator] + (operator === "^" ? 0 : 1))
      left = { type: "operation", operator, left, right }
    }
    return left
  }

  const tree = expression(1)
  take("end")
  return tree
}

export function columnName(index) {
  let label = ""
  for (let column = index + 1; column > 0; column = Math.floor((column - 1) / 26)) {
    label = String.fromCharCode(65 + (column - 1) % 26) + label
  }
  return label
}

function coordinates(reference) {
  const [, letters, row] = REFERENCE.exec(reference)
  const column = [...letters].reduce((value, letter) => value * 26 + letter.charCodeAt(0) - 64, 0)
  return [column - 1, Number(row) - 1]
}

function number(value) {
  if (value === null || value === "") return 0
  if (typeof value === "boolean") return Number(value)
  if (typeof value === "number") return value
  if (typeof value === "string" && NUMBER.exec(value.trim())?.[0] === value.trim()) return finite(Number(value))
  if (typeof value === "string" && /^-/.test(value.trim()) && NUMBER.exec(value.trim().slice(1))?.[0] === value.trim().slice(1)) return finite(Number(value))
  return fail("#VALUE!")
}

const display = value => value === null ? "" : typeof value === "boolean" ? String(value).toUpperCase() : String(value)

function operation(operator, left, right) {
  if (Array.isArray(left) || Array.isArray(right)) fail("#VALUE!")
  if (operator === "&") return display(left) + display(right)
  if (PRECEDENCE[operator] === 1) {
    const comparable = (a, b) => typeof a === "string" || typeof b === "string"
      ? display(a).toLowerCase().localeCompare(display(b).toLowerCase())
      : number(a) - number(b)
    const result = comparable(left, right)
    return { "=": result === 0, "<>": result !== 0, "<": result < 0, ">": result > 0, "<=": result <= 0, ">=": result >= 0 }[operator]
  }
  const a = number(left), b = number(right)
  if (operator === "/" && b === 0) fail("#DIV/0!")
  return finite(operator === "+" ? a + b : operator === "-" ? a - b : operator === "*" ? a * b : operator === "/" ? a / b : a ** b)
}

function getCall(name, args, inspect) {
  if (name === "IF") {
    if (args.length < 2 || args.length > 3) fail("#VALUE!")
    return inspect(args[0]) ? inspect(args[1]) : args.length === 3 ? inspect(args[2]) : false
  }
  const values = args.flatMap(inspect)
  const numbers = values.filter(value => typeof value === "number")
  const sum = () => finite(numbers.reduce((total, value) => total + value, 0))
  if (name === "SUM") return sum()
  if (name === "AVERAGE") return numbers.length ? finite(sum() / numbers.length) : fail("#DIV/0!")
  if (name === "MIN") return numbers.length ? Math.min(...numbers) : 0
  if (name === "MAX") return numbers.length ? Math.max(...numbers) : 0
  if (name === "COUNT") return numbers.length
  if (name === "COUNTA") return values.filter(value => value !== null && value !== "").length
  if (name === "AND" || name === "OR") return name === "AND" ? values.every(Boolean) : values.some(Boolean)
  if (name === "NOT" && values.length === 1) return !values[0]
  if (name === "ABS" && values.length === 1) return Math.abs(number(values[0]))
  if (name === "ROUND" && values.length >= 1 && values.length <= 2) {
    const places = values.length === 2 ? number(values[1]) : 0
    if (!Number.isInteger(places) || Math.abs(places) > 12) fail("#NUM!")
    const multiplier = 10 ** places
    return finite(Math.round(number(values[0]) * multiplier) / multiplier)
  }
  return fail("#NAME?")
}

export function sheetCalculator(cells, rows, columns) {
  const cache = new Map()
  const visiting = new Set()

  function locate(reference) {
    const [column, row] = coordinates(reference)
    if (row >= rows || column >= columns) fail("#REF!")
    return [column, row]
  }

  function calculate(reference) {
    locate(reference)
    if (cache.has(reference)) {
      const prior = cache.get(reference)
      if (prior.error) fail(prior.error)
      return prior.value
    }
    if (visiting.has(reference)) fail("#CYCLE!")
    if (visiting.size >= 100) fail("#NUM!")
    visiting.add(reference)
    try {
      const raw = cells[reference] ?? ""
      const numeric = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw.trim())
      const value = raw.startsWith("=") ? inspect(parse(raw.slice(1))) : raw.startsWith("'") ? raw.slice(1) : numeric ? finite(Number(raw)) : raw || null
      if (Array.isArray(value)) fail("#VALUE!")
      cache.set(reference, { value })
      return value
    } catch (error) {
      const code = error instanceof Calculation ? error.message : "#ERROR!"
      cache.set(reference, { error: code })
      return fail(code)
    } finally {
      visiting.delete(reference)
    }
  }

  function inspect(tree) {
    if (tree.type === "literal") return tree.value
    if (tree.type === "reference") return calculate(tree.value)
    if (tree.type === "range") {
      const [a, b] = [locate(tree.from), locate(tree.to)]
      const values = []
      for (let row = Math.min(a[1], b[1]); row <= Math.max(a[1], b[1]); row++) {
        for (let column = Math.min(a[0], b[0]); column <= Math.max(a[0], b[0]); column++) {
          values.push(calculate(columnName(column) + (row + 1)))
        }
      }
      return values
    }
    if (tree.type === "sign") return number(inspect(tree.value)) * (tree.sign === "-" ? -1 : 1)
    if (tree.type === "percent") return number(inspect(tree.value)) / 100
    if (tree.type === "operation") return operation(tree.operator, inspect(tree.left), inspect(tree.right))
    if (tree.type === "call") return getCall(tree.name, tree.args, inspect)
    return fail("#ERROR!")
  }

  return reference => {
    try { return { text: display(calculate(reference)), error: false } }
    catch (error) { return { text: error instanceof Calculation ? error.message : "#ERROR!", error: true } }
  }
}

export function readDelimited(text, delimiter = ",") {
  const rows = []
  let row = [], value = "", quoted = false, closed = false
  const push = () => { row.push(value); value = ""; closed = false }
  const next = () => { push(); rows.push(row); row = [] }
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { value += '"'; i++ }
      else if (char === '"') { quoted = false; closed = true }
      else value += char
    } else if (char === delimiter) push()
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i++
      next()
    } else if (char === '"' && value === "" && !closed) quoted = true
    else if (!closed) value += char
    else throw new Error("A quoted field is followed by unexpected text.")
  }
  if (quoted) throw new Error("A quoted field is missing its closing quote.")
  if (row.length || value || closed || !rows.length) next()
  return rows
}

export function writeCsv(rows) {
  return rows.map(row => row.map(value => {
    let text = String(value ?? "")
    if (/^[\s\uFEFF]*[=+\-@]/.test(text) && !/^[+-]?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(text)) text = "'" + text
    return '"' + text.replaceAll('"', '""') + '"'
  }).join(",")).join("\r\n")
}
