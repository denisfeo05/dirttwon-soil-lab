import {soilIds} from './soil-materials.js'

export const worldHalf = 100
export const worldSpacing = .2
export const worldLimit = worldHalf - 4.7
export const yard = {x: -37, z: 57, name: 'База'}
export const quarry = {x: -62, z: -45, name: 'Карьер'}
export const ridge = {x: 43, z: -39, name: 'Гребень'}
export const valley = {x: 60, z: 36, name: 'Лощина'}
export const landmarks = [yard, quarry, ridge, valley]

function mound(x, z, centre, sx, sz) {
  return Math.exp(-(((x-centre.x)/sx)**2 + ((z-centre.z)/sz)**2))
}

export function worldSoil(x,z) {
  const edge=.06*Math.sin(x*.31+z*.26)+.04*Math.cos(x*.17-z*.37)
  if(mound(x,z,quarry,24,20)>.48+edge)return soilIds.sand
  const ravineX=46+10*Math.sin(z*.038)
  if(z>4&&Math.abs(x-ravineX)<9+edge*15&&z<78)return soilIds.clay
  return soilIds.earth
}

export function worldHeight(x, z) {
  const ridgeHeight = 11 * mound(x,z,ridge,35,32)
  const quarryBowl = -3.4 * mound(x,z,quarry,21,17)
  const quarryStock = 2.8 * mound(x,z,{x:-58,z:-54},6,7)
  const ravineX = 46 + 10*Math.sin(z*.038)
  const ravine = -4.5*Math.exp(-(((x-ravineX)/11)**2 + ((z-35)/57)**2))
  const hills = 1.15*Math.sin(x*.042+z*.035) + 1.5*Math.cos(x*.023-z*.06)
  const knolls = .45*Math.sin(x*.18+z*.17)*Math.cos(z*.085) + .21*Math.sin(x*.36-z*.28)
  const field = 1.5 + ridgeHeight + quarryBowl + quarryStock + ravine + hills + knolls
  const pad = mound(x,z,yard,16,13)
  return field*(1-pad) + (1.25+.022*(yard.z-z))*pad
}

// Maps the terrain types to colour without altering the soil simulation.
export function worldCover(x, z, elevation) {
  const bare = Math.max(mound(x,z,yard,17,14),mound(x,z,quarry,25,19))
  const meadow = .7 + .25*Math.sin(x*.083+z*.064)
  return Math.max(0, Math.min(1, (1-bare)*meadow + Math.max(0,-elevation)*.09))
}
