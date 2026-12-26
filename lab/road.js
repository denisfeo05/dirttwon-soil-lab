import {clamp} from './soil.js'
import {asphaltDepth,asphaltPacking,basePacking,gravelDepth,gravelPacking} from './pavement.js'

export const roadWidth = 3.2
export const heightTolerance = .13
export const gradeLimit = .18
export const crossfallLimit = .16
const lateralOffsets = [-1.6, -1.2, -.8, -.4, 0, .4, .8, 1.2, 1.6]
const step = .4
export const minRoadLength = 8

// Build the same smooth bend in a coordinate system aligned with the two
// endpoints. Project and bound the intermediate point to avoid a hairpin.
export function planRoute(start, finish, via, heightAt) {
  const chord = Math.hypot(finish.x-start.x, finish.z-start.z)
  if (chord < minRoadLength) return null
  const fx = (finish.x-start.x)/chord, fz = (finish.z-start.z)/chord
  const rightX = -fz, rightZ = fx
  const along = via ? clamp((via.x-start.x)*fx+(via.z-start.z)*fz,.25*chord,.75*chord) : chord/2
  const offset = via ? clamp((via.x-start.x)*rightX+(via.z-start.z)*rightZ,-chord*.25,chord*.25) : 0
  const bend = via ? {x:start.x+fx*along+rightX*offset,z:start.z+fz*along+rightZ*offset} : null
  const count = Math.ceil(chord/step)
  const stations = []
  let length = 0
  for (let i=0; i<=count; i++) {
    const forward = chord*i/count
    const span = forward <= along ? along : along-chord
    const t = 1+(forward-along)/span
    const lateral = offset*t*t*(3-2*t)
    const derivative = offset*6*t*(1-t)/span
    const x = start.x+fx*forward+rightX*lateral, z = start.z+fz*forward+rightZ*lateral
    const normal = Math.hypot(1,derivative)
    const prev = stations[i-1]
    if (prev) length += Math.hypot(x-prev.x,z-prev.z)
    stations.push({x,z,nx:(rightX-fx*derivative)/normal,nz:(rightZ-fz*derivative)/normal,distance:length})
  }
  const startHeight = start.height ?? heightAt(start.x,start.z)
  const finishHeight = finish.height ?? heightAt(finish.x,finish.z)
  for (const station of stations) {
    station.target = startHeight+(finishHeight-startHeight)*station.distance/length
    station.samples = lateralOffsets.map(offset => ({
      x:station.x+station.nx*offset,z:station.z+station.nz*offset
    }))
  }
  return {
    start:{...start,height:startHeight},finish:{...finish,height:finishHeight},bend,length,stations,
    grade:Math.abs(finishHeight-startHeight)/length
  }
}

export function inspectRoad(plan, heightAt) {
  const sections = []
  let good = 0, cut = 0, fill = 0
  let previous
  for (const station of plan.stations) {
    const heights = station.samples.map(({x, z}) => heightAt(x, z))
    const distance = previous ? station.distance - previous.distance : 0
    const spacing = roadWidth / (heights.length - 1)
    const cells = heights.map((height, index) => {
      const error = height - station.target
      const area = spacing * distance
      const edgeWeight = index === 0 || index === heights.length - 1 ? .5 : 1
      if (error > 0) cut += error * area * edgeWeight
      else fill -= error * area * edgeWeight
      if (Math.abs(error) > heightTolerance) return error > 0 ? 'cut' : 'fill'
      if (index && Math.abs(height - heights[index - 1]) > crossfallLimit * spacing) return 'slope'
      if (previous && Math.abs(height - previous.heights[index]) > gradeLimit * distance) return 'slope'
      return 'ready'
    })
    const ready = cells.every(cell => cell === 'ready')
    const section = {heights, cells, ready, distance: station.distance}
    if (ready && (!previous || previous.ready)) good += distance
    sections.push(section)
    previous = section
  }
  return {sections, progress: good / plan.length, done: sections.every(s => s.ready), cut, fill}
}

export function inspectSurface(plan, heightAt, sectionAt, stage='earth') {
  const report=inspectRoad(plan,(x,z)=>sectionAt(x,z).base)
  let length=0,previous
  for(let n=0;n<plan.stations.length;n++){
    const station=plan.stations[n],section=report.sections[n]
    section.cells=section.cells.map((status,i)=>{
      if(stage==='earth'||status!=='ready')return status
      const {x,z}=station.samples[i]
      const cell=sectionAt(x,z)
      if(cell.basePack+1e-6<basePacking)return 'pack'
      if(stage==='base')return 'ready'
      if(cell.gravel+1e-6<gravelDepth)return 'gravel'
      if(cell.gravelPack+1e-6<gravelPacking)return 'pack'
      const gravelTop=cell.base+cell.gravel
      if(Math.abs(gravelTop-station.target-gravelDepth)>.08)return 'level'
      if(stage==='gravel')return cell.cover>.005?'debris':'ready'
      if(cell.asphalt+1e-6<asphaltDepth)return 'asphalt'
      if(cell.asphaltPack+1e-6<asphaltPacking)return 'pack'
      if(Math.abs(gravelTop+cell.asphalt-station.target-gravelDepth-asphaltDepth)>.06)return 'level'
      return cell.cover>.005?'debris':'ready'
    })
    section.heights=station.samples.map(({x,z})=>heightAt(x,z))
    section.ready=section.cells.every(status=>status==='ready')
    if(section.ready&&previous?.ready)length+=station.distance-previous.distance
    previous=section
  }
  report.progress=length/plan.length
  report.done=report.sections.every(s=>s.ready)
  return report
}
