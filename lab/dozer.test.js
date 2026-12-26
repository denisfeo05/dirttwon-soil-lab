import test from 'node:test'
import assert from 'node:assert/strict'
import {Euler,Vector3} from 'three'
import {armLength,beltTravel,bladePose,centres,drivePhase,frameAngle,grouserZ,jointHeight,
  lipOffset,maxTip,maxYaw,pitch,pivotY,pivotZ,radius,reach,shoeCount,shoePhase,shoePressure,teeth,trackPose} from '../src/dozer-geometry.js'
import {TrackStamps,trackFrame,trackHeading} from './track-stamps.js'

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} vs ${b}`)

test('both tracks loop without a jump and stamp a ridge at every grouser',()=>{
  for(const s of [-1,1])for(const distance of [-14.6,0,.03,2,57.3]){
    const travel=beltTravel(distance,.47,s)
    let bottom=0,drive=0
    for(let i=0;i<shoeCount;i++){
      const d=i*pitch-travel
      const pose=trackPose(d,{}),next=trackPose(d+pitch,{}),lap=trackPose(d+shoeCount*pitch,{})
      near(lap.z,pose.z);near(lap.y,pose.y)
      const spacing=Math.hypot(next.z-pose.z,next.y-pose.y)
      assert.ok(Math.abs(spacing-pitch)<.002)
      if(pose.y<.116&&Math.abs(pose.z)<1.55){
        const v=-pose.z+grouserZ
        near(shoePressure(v,travel),1)
        near(shoePressure(v+pitch/2,travel),0)
        bottom++
      }
      const [z,y]=centres[1]
      if(Math.abs(Math.hypot(pose.y-y,pose.z-z)-radius)<1e-9){
        // The pad centre is half a tooth from each adjacent sprocket tooth.
        const tooth=-travel/radius+Math.PI/teeth-drivePhase
        near(Math.cos((pose.angle-tooth)*teeth),-1)
        drive++
      }
    }
    assert.ok(bottom>=15&&drive>=2)
  }
})

test('a saved track tooth keeps its phase across local tile origins',()=>{
  const marks=new TrackStamps(1001),out=new Float64Array(4)
  const index=1001*408+575,angle=2.14,longitudinal=-.55,travel=57.3
  const phase=shoePhase(longitudinal,travel),heading=trackHeading(angle)
  assert.equal(marks.get(index),0)
  marks.set(index,heading,phase)
  const stamp=marks.get(index)
  marks.set(index,trackHeading(angle+.8),phase+.4,false)
  assert.equal(marks.get(index),stamp)

  for(const [x,z] of [[2.5,-1.7],[-2.5,-1.7],[10,3.8],[-10,3.8]]){
    trackFrame(stamp,x,z,out)
    const [dx,dz,cos,sin]=out,base=(x*dx+z*dz)*2*Math.PI/pitch
    assert.ok(Math.abs((1+cos*Math.cos(base)+sin*Math.sin(base))/2-
      shoePressure(longitudinal,travel))<.007)
    const after=base+Math.PI
    assert.ok(Math.abs((1+cos*Math.cos(after)+sin*Math.sin(after))/2-
      shoePressure(longitudinal-pitch/2,travel))<.007)
  }
  marks.set(index,0,0)
  assert.equal(marks.get(index),0)
})

test('rigid frame and cutting edge match the terrain projection through full travel',()=>{
  for(const lift of [-.32,-.045,.17,.49,.93])for(const angle of [-maxYaw,0,maxYaw])
    for(const tip of [-maxTip,0,maxTip]){
      const p={lift,angle,tip,x:4,y:.31,z:-2.5,a:1.324,pitch:.18,roll:-.11}
      const pivot=new Vector3(0,0,-armLength).applyEuler(new Euler(frameAngle(lift),0,0))
      pivot.add(new Vector3(0,pivotY,pivotZ))
      near(pivot.z,-reach(lift));near(pivot.y,lift+jointHeight)
      const pose=bladePose(p)
      for(const u of [-1.48,0,1.48]){
        const edge=new Vector3(u,-jointHeight,-lipOffset)
          .applyEuler(new Euler(0,angle,tip,'YXZ')).add(pivot)
          .applyEuler(new Euler(p.pitch,p.a,p.roll,'YXZ')).add(new Vector3(p.x,p.y,p.z))
        near(edge.x,pose.x+u*pose.span*Math.cos(pose.angle))
        near(edge.z,pose.z-u*pose.span*Math.sin(pose.angle))
        near(edge.y,pose.base+u*pose.span*pose.slope)
      }
    }
})
