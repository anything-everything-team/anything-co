export const width=640
export const height=400
export const floor=369
export const dock={x:545,width:74}
const levels=[
  {name:"Training Run",gates:[[174,126],[315,177],[460,225]],hazards:[[240,279,22],[402,100,21]],fuel:100},
  {name:"Moon Run",gates:[[151,145],[290,205],[410,210],[509,251]],hazards:[[223,275,28],[347,106,26],[464,310,26]],fuel:93},
  {name:"Cold Orbit",gates:[[137,128],[246,170],[365,219],[499,215]],hazards:[[186,267,30],[309,124,26],[430,292,28]],fuel:89}
]
export const courses=levels
export function reset(course) {return {x:43,y:100,vx:32,vy:0,fuel:course.fuel,gates:0,phase:"ready",time:0}}
export function step(ship,course,controls,dt) {
  const side=Number(controls.has("right"))-Number(controls.has("left"))
  const thrust=controls.has("up") && ship.fuel>0
  const braking=controls.has("down") && ship.fuel>0
  const drag=braking ? 3.4 : .18
  ship.vx=(ship.vx+side*147*dt)*Math.exp(-drag*dt)
  ship.vy=(ship.vy+(43-(thrust?135:0))*dt)*Math.exp(-(braking?1.75:.08)*dt)
  if(thrust || braking) ship.fuel=Math.max(0,ship.fuel-dt*(thrust ? 11 : 4))
  const previousX=ship.x
  ship.x+=ship.vx*dt
  ship.y+=ship.vy*dt
  ship.time+=dt
  const gate=course.gates[ship.gates]
  if(gate && previousX<gate[0] && ship.x>=gate[0] && Math.abs(ship.y-gate[1])<=43) ship.gates++
  if(ship.x<8 || ship.x>width-8 || ship.y<8 ||
    course.hazards.some(([x,y,r])=>(ship.x-x)**2+(ship.y-y)**2<(r+8)**2)) {
    ship.phase="crashed"
  } else if(ship.y>=floor-8) {
    ship.y=floor-8
    const landing=ship.x>dock.x+7 && ship.x<dock.x+dock.width-7
    ship.phase=landing && ship.gates===course.gates.length && Math.abs(ship.vx)<43 && ship.vy<68 ? "landed" : "crashed"
  }
  return ship.phase
}
