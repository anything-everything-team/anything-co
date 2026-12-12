export const seasonFor=date=>date.slice(0,7)
export const seasonKey=(season,stage)=>"season."+season+"."+stage
export const seasonNames=["Spring channels","Night signals","Cloud paths"]
export function validSeason(value,current){
 return typeof value==="string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value) && value<=current
}
