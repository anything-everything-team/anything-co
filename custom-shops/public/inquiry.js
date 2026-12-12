const match=location.hash.match(/^#([a-z0-9-]{3,40})\.(\d{1,2})$/)
const get=id=>document.getElementById(id)
const status=get("status")
const form=document.querySelector("form")
if (match) setup(match[1],Number(match[2])).catch(error=>{status.textContent=error.message})
else status.textContent="Open an inquiry link from its storefront."
async function setup(slug,product) {
  const path="/api/shops/"+slug+"/inquiries"
  get("back").href="/s/"+slug
  const response=await fetch(path+"?product="+product)
  const {item,error}=await response.json()
  if (!response.ok) throw new Error(error)
  get("item").textContent=item
  form.hidden=false
  form.onsubmit=async event=>{
    event.preventDefault()
    event.submitter.disabled=true
    try {
      const result=await fetch(path,{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({item,product,contact:get("contact").value,message:get("message").value})})
      if (!result.ok) throw new Error((await result.json()).error)
      form.hidden=true
      status.textContent="Inquiry sent to the shop owner."
    } catch (error) {status.textContent=error.message}
    finally {event.submitter.disabled=false}
  }
}
