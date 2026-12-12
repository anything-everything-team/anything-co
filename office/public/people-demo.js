const key="ac.office.demo.leave.v1"
const statusFor={approve:"approved",decline:"declined",cancel:"cancelled"}

function dateIn(days) {
  return new Date(Date.now()+days*86400000).toISOString().slice(0,10)
}

function seed(person) {
  return [
    {id:"leave-demo-pending",personId:"leave-demo-morgan",name:"Morgan Lee",startDate:dateIn(6),endDate:dateIn(8),
      category:"Vacation",note:"The Friday client handoff is already scheduled.",status:"pending"},
    {id:"leave-demo-approved",personId:"leave-demo-riley",name:"Riley Patel",startDate:dateIn(3),endDate:dateIn(4),
      category:"Personal",note:"",status:"approved"},
    {id:"leave-demo-mine",personId:person.id,name:person.name,startDate:dateIn(13),endDate:dateIn(13),
      category:"Personal",note:"",status:"pending"}
  ]
}

export function leaveDemo(person) {
  function read() {
    try{
      const records=JSON.parse(localStorage.getItem(key))
      if(Array.isArray(records))return records
    }catch{}
    return seed(person)
  }
  const save=records=>localStorage.setItem(key,JSON.stringify(records))
  return {
    async load(){
      const rows=read()
      const byDate=(a,b)=>a.startDate.localeCompare(b.startDate)
      return {mine:rows.filter(row=>row.personId===person.id),review:rows.filter(row=>row.status==="pending").sort(byDate),
        team:rows.filter(row=>row.status==="approved").sort(byDate).map(({id,name,startDate,endDate})=>({id,name,startDate,endDate}))}
    },
    async create(data){
      const rows=read()
      if(data.startDate>data.endDate)throw new Error("The last day must be on or after the first day.")
      if(rows.some(row=>row.personId===person.id&&["pending","approved"].includes(row.status)
        &&row.startDate<=data.endDate&&row.endDate>=data.startDate))
        throw new Error("These dates overlap a pending or approved request.")
      save([{...data,id:crypto.randomUUID(),personId:person.id,name:person.name,status:"pending"},...rows])
    },
    async change(id,action){
      const rows=read(),selected=rows.find(row=>row.id===id)
      const allowed=action==="cancel"
        ? selected?.personId===person.id&&["pending","approved"].includes(selected?.status)
        : selected?.status==="pending"
      if(!allowed)throw Object.assign(new Error("This request changed or is unavailable. Refresh the list."),{status:409})
      selected.status=statusFor[action]
      save(rows)
    }
  }
}
