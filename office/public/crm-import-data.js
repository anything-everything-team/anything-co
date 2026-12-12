export const importLimit=80
export const importByteLimit=140000

const aliases={
  name:["name","full name","contact name"],
  first:["first name","given name"],
  middle:["middle name","additional name"],
  last:["last name","family name","surname"],
  email:["email","e-mail","email address","e-mail 1 - value","email 1 - value","e-mail 1 – value"],
  phone:["phone","phone number","phone 1 - value","phone 1 – value"],
  jobTitle:["job title","position","organization title","organization 1 - title"],
  company:["company","company name","organization","organization name","organization 1 - name"],
  industry:["industry"],
  website:["website","website url","url"],
  notes:["notes","note"]
}
const normalized=value=>(typeof value==="string"?value:"").normalize("NFKC").trim().replace(/\s+/gu," ").toLowerCase()

export function importTemplate(type){
  return type==="contacts"
    ? 'Name,Email,Phone,Job title,Company,Notes\r\nExample Contact,contact@example.com,,Designer,,\r\n'
    : 'Name,Industry,Website,Phone,Notes\r\nExample Studio,Design,https://example.com,,\r\n'
}

function parseCsv(csv){
  if(typeof csv!=="string"||new TextEncoder().encode(csv).length>importByteLimit)
    throw new Error("Use a CSV file up to 140 KB.")
  const input=csv.replace(/^\uFEFF/,"").replace(/\r\n?/g,"\n")
  const rows=[]
  let fields=[],value="",quoted=false,closed=false,line=1,start=1
  const push=()=>{
    fields.push(value)
    value=""
    closed=false
  }
  const end=()=>{
    push()
    if(fields.some(field=>field.trim())) rows.push({line:start,fields})
    if(rows.length>importLimit+1) throw new Error(`Use up to ${importLimit} data rows at a time.`)
    fields=[]
  }
  for(let i=0;i<input.length;i++){
    const char=input[i]
    if(quoted){
      if(char==='"'&&input[i+1]==='"') {value+='"';i++}
      else if(char==='"') {quoted=false;closed=true}
      else {value+=char;if(char==="\n")line++}
      continue
    }
    if(char===",") push()
    else if(char==="\n") {end();line++;start=line}
    else if(closed) throw new Error(`Check the closing quote on line ${line}.`)
    else if(char==='"'){
      if(value) throw new Error(`Check the quotes on line ${line}.`)
      quoted=true
    }else value+=char
  }
  if(quoted) throw new Error(`Close the quoted field starting on line ${start}.`)
  if(fields.length||value||closed) end()
  return rows
}

export function planCrmImport(type,csv,contacts,companies,approved=null){
  if(!["contacts","companies"].includes(type)) throw new Error("Choose contacts or companies.")
  const [header,...rows]=parseCsv(csv)
  if(!header||!rows.length) throw new Error("Add a header and at least one data row.")
  const isContact=type==="contacts"
  const labels=header.fields.map(normalized)
  const columns=Object.fromEntries(Object.entries(aliases).map(([field,names])=>[field,labels.findIndex(label=>names.includes(label))]))
  if(!isContact&&columns.name<0) columns.name=columns.company
  if(columns.name<0&&(!isContact||columns.first<0&&columns.last<0)) throw new Error("Include a Name column in the CSV.")

  const companiesByName=new Map()
  for(const company of companies){
    const key=normalized(company.title)
    companiesByName.set(key,companiesByName.has(key)?null:company.id)
  }
  const contactsByEmail=new Set()
  const namesWithEmail=new Set()
  const namesWithoutEmail=new Set()
  for(const contact of contacts){
    const email=normalized(contact.data?.email)
    const name=normalized(contact.title)
    if(email){contactsByEmail.add(email);namesWithEmail.add(name)}
    else namesWithoutEmail.add(name)
  }
  return rows.map(({line,fields})=>{
    const cell=field=>(fields[columns[field]]??"").trim()
    const title=cell("name")||(isContact?[cell("first"),cell("middle"),cell("last")].filter(Boolean).join(" "):"")
    const name=normalized(title)
    const skip=reason=>({line,title,reason})
    if(approved&&!approved.has(line)) return skip("Row was skipped in the preview.")
    if(fields.slice(labels.length).some(field=>field.trim())) return skip("Too many columns. Quote fields that contain commas.")
    if(!name||title.length>120||/[\u0000-\u001f]/u.test(title)) return skip("Enter a name of up to 120 characters on one line.")
    const phone=cell("phone"),notes=cell("notes")
    if(phone.length>60||notes.length>2000) return skip("Limit phone numbers to 60 characters and notes to 2,000.")

    if(isContact){
      const email=normalized(cell("email")),jobTitle=cell("jobTitle"),company=normalized(cell("company"))
      if(email&&(email.length>160||!/^[^\s@]+@[^\s@]+$/u.test(email))) return skip("Enter a valid email address.")
      if(jobTitle.length>90) return skip("Limit the job title to 90 characters.")
      if(contactsByEmail.has(email)||namesWithoutEmail.has(name)||!email&&namesWithEmail.has(name)) return skip("Possible duplicate contact.")
      const companyId=companiesByName.get(company)
      if(company&&!companyId) return skip(companiesByName.has(company)?"More than one company matches this name.":"Import or add this company first.")
      if(email){contactsByEmail.add(email);namesWithEmail.add(name)}
      else namesWithoutEmail.add(name)
      return {line,title,data:{email,phone,jobTitle,companyId:companyId??"",notes}}
    }

    const website=cell("website"),industry=cell("industry")
    if(companiesByName.has(name)) return skip("Possible duplicate company.")
    if(industry.length>100) return skip("Limit the industry to 100 characters.")
    if(website){
      const url=URL.canParse(website)?new URL(website):null
      if(website.length>500||!url||!["https:","http:"].includes(url.protocol)||url.username||url.password)
        return skip("Enter a complete HTTP or HTTPS website address.")
    }
    companiesByName.set(name,null)
    return {line,title,data:{phone,website,industry,notes}}
  })
}
