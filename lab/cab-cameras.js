import * as T from 'three/webgpu'

// Offscreen passes are limited to the seated view. Hide all three displays
// while capturing so none of them can sample an active render target.
export function cabCameras(renderer,scene,dozer,sun){
  const feeds=[]
  function add(display,width,height,fov,x,y,z,pitch,yaw){
    const target=new T.RenderTarget(width,height)
    // Render targets use a top-left origin in both backends here.
    const uv=display.geometry.attributes.uv
    for(let i=0;i<uv.count;i++)uv.setY(i,1-uv.getY(i))
    const camera=new T.PerspectiveCamera(fov,width/height,.075,160)
    camera.position.set(x,y,z)
    camera.rotation.set(pitch,yaw,0,'YXZ')
    dozer.add(camera)
    const material=new T.MeshBasicMaterial({map:target.texture})
    feeds.push({display,target,camera,material,original:display.material})
  }
  dozer.userData.mirrors.forEach((mirror,i)=>{
    const side=i?1:-1
    add(mirror,144,256,61,side*1.56,3.126,-.278,-.32,Math.PI+side*.24)
  })
  add(dozer.userData.monitor,384,216,63,0,4.14,-2.36,-1.035,0)
  let last=-Infinity,active=false,cursor=0
  return (inside,now,interval)=>{
    if(active!==inside){
      for(const f of feeds)f.display.material=inside?f.material:f.original
      active=inside;last=-Infinity
    }
    if(!inside||now-last<interval)return
    // Fill all displays on entry, then stagger the passes across frames.
    const count=last===-Infinity?feeds.length:1
    last=now
    const saved=renderer.getRenderTarget(),auto=sun.shadow.autoUpdate
    sun.shadow.autoUpdate=false
    for(const f of feeds)f.display.visible=false
    try{
      for(let i=0;i<count;i++){
        const {target,camera}=feeds[cursor]
        cursor=(cursor+1)%feeds.length
        renderer.setRenderTarget(target)
        renderer.render(scene,camera)
      }
    }finally{
      sun.shadow.autoUpdate=auto
      renderer.setRenderTarget(saved)
      for(const f of feeds)f.display.visible=true
    }
  }
}
