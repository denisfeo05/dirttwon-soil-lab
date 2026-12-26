import test from 'node:test'
import assert from 'node:assert/strict'
import {detailStride,interpolateVertex,tileSample} from './terrain-mesh.js'

const size=201
const fine={row:0,col:0,stride:.5,edges:[.5,.5,.5,1]}

test('half-grid visual heights preserve samples and stay within the bounds of their cell',()=>{
  const field=Float32Array.from({length:size*size},(_,i)=>Math.sin(i%size*.19)*Math.cos(Math.floor(i/size)*.17))
  for(let z=1;z<20;z++)for(let x=1;x<20;x++){
    const i=z*size+x
    assert.equal(tileSample(fine,x,z,field,size),field[i])
    const corners=[field[i],field[i+1],field[i+size],field[i+size+1]]
    const middle=tileSample(fine,x+.5,z+.5,field,size)
    assert.ok(middle>=Math.min(...corners)&&middle<=Math.max(...corners))
  }
})

test('refinement follows the other tile boundary, including the water surface',()=>{
  const field=Float32Array.from({length:size*size},(_,i)=>Math.cos(i%size*.31+Math.floor(i/size)*.19))
  for(const stride of [.5,1,2,4]){
    const right={row:0,col:1,stride,edges:[stride,stride,stride,stride]}
    const left={...fine,edges:[.5,.5,.5,stride]}
    for(let z=0;z<=100;z+=.5){
      const start=z-z%stride,t=(z-start)/stride
      for(const smooth of [true,false]){
        const from=tileSample(right,0,start,field,size,smooth)
        const end=t?tileSample(right,0,start+stride,field,size,smooth):from
        assert.ok(Math.abs(tileSample(left,100,z,field,size,smooth)-(from*(1-t)+end*t))<1e-10)
      }
    }
  }
})

test('only tiles close to the work area refine, with hysteresis at their boundary',()=>{
  const tile={x:10,z:10,stride:1}
  assert.equal(detailStride(tile,{x:4,z:0},20,.20),.5)
  assert.equal(detailStride(tile,{x:-7,z:0},20,.20),1)
  assert.equal(detailStride({...tile,stride:.5},{x:-7,z:0},20,.20),.5)
  assert.equal(detailStride(tile,{x:4,z:0},20,.05),1)
})

test('inserted vertices interpolate integer material samples in either direction',()=>{
  const array=new Uint8Array([0,0,20,0,0,0,220,0,240])
  const attrs=[{array,itemSize:1}]
  interpolateVertex(attrs,0,1,3)
  interpolateVertex(attrs,1,0,3)
  interpolateVertex(attrs,1,1,3)
  assert.equal(array[1],10)
  assert.equal(array[3],110)
  assert.equal(array[4],120)
})
