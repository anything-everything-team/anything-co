import {seeded} from "./common.js"
export const size=6
export const adjacent=(a,b)=>Math.abs(a%size-b%size)+Math.abs(Math.floor(a/size)-Math.floor(b/size))===1
export const index=(x,y)=>y*size+x
const trails=[
  [30,31,25,24,18,12,13,14,20,19],[0,1,7,6,12,13,14,8,9,10,16,15,21,27,26,25,24],
  [5,11,10,4,3,9,15,14,20,21,22,16,17,23,29,35,34,33,32,26,25,31,30],
  [0,6,12,18,24,30,31,25,19,13,7,1,2,8,14,20,26,32,33,27,21,15,9,3,4,10,16,22,28,34]
]
export function routePuzzle(route,walls=[]) {
  const checkpoints=[.27,.52,.77].map(portion=>Math.floor((route.length-1)*portion))
    .filter((position,i,positions)=>position>0 && position<route.length-1 && positions.indexOf(position)===i)
    .map(position=>route[position])
  return {start:route[0],finish:route.at(-1),checkpoints,walls}
}
export function makePuzzle(key,level=0) {
  const rng=seeded(key)
  const flip=rng()<.5
  const turns=Math.floor(rng()*4)
  function transform(n) {
    let x=n%size,y=Math.floor(n/size)
    if (flip) x=size-1-x
    for(let turn=0;turn<turns;turn++) [x,y]=[size-1-y,x]
    return index(x,y)
  }
  const route=trails[level].map(transform)
  const walls=[]
  for(let n=0;n<size*size;n++) if(!route.includes(n) && rng()<.64) walls.push(n)
  return {...routePuzzle(route,walls),route}
}
export function encode(puzzle) {
  return btoa(JSON.stringify([puzzle.start,puzzle.finish,puzzle.checkpoints,puzzle.walls])).replace(/=+$/,"").replaceAll("+","-").replaceAll("/","_")
}
export function decode(encoded) {
  if (!/^[\w-]{1,300}$/.test(encoded)) return null
  try {
    const [start,finish,checkpoints,walls]=JSON.parse(atob(encoded.replaceAll("-","+").replaceAll("_","/")))
    if (!Array.isArray(checkpoints) || !Array.isArray(walls) || checkpoints.length<1 || checkpoints.length>6) return null
    const tiles=[start,finish,...checkpoints,...walls]
    if (tiles.some(tile=>!Number.isInteger(tile) || tile<0 || tile>=36) || new Set(tiles).size!==tiles.length) return null
    return {start,finish,checkpoints,walls}
  } catch { return null }
}
