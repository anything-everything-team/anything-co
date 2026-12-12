export const definitions={
 portfolio:{name:"Portfolio Book",lead:"Collect photos and project notes in a printable book.",fields:[["name","Project name"],["detail","Project notes"],["image","Photo URL","url"]]},
 releases:{name:"Release Notes",lead:"Publish a changelog with screenshots and an RSS feed.",fields:[["name","Version or release title"],["date","Release date","date"],["detail","Release notes"],["image","Screenshot URL","url"]]},
 status:{name:"Public Status Pages",lead:"Post updates and keep an incident history people can follow.",fields:[["name","Update title"],["date","Date","date"],["state","State","select",["Investigating","Identified","Monitoring","Resolved","Scheduled"]],["detail","Update details"]]},
 map:{name:"Neighborhood Map",lead:"Share public places, markets, or walking stops on a map.",fields:[["name","Place name"],["lat","Latitude","number"],["lon","Longitude","number"],["detail","Notes or visiting hours"]]}
}
