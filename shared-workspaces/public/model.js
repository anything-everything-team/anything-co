export const types = {
  calendar:{label:"Club calendar",fields:[["title","Event"],["date","Date","date"],["time","Time","time"],["place","Location"]]},
  loans:{label:"Borrow log",fields:[["title","Item"],["person","Person"],["date","Due date","date"],["state","Status","choice",["Borrowed","Lent","Returned"]]]},
  budget:{label:"Budget split",fields:[["title","Person"],["amount","Amount paid","money"]]}
}
