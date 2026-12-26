import {build} from 'vite'
import {readFile,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('../',import.meta.url))
const [bundle]=await build({root,configFile:false,publicDir:false,
  resolve:{alias:[{find:/^three$/,replacement:'three/webgpu'}]},
  build:{write:false,lib:{entry:'lab/main.js',name:'SoilLab',formats:['iife']},minify:'esbuild'}})
const js=bundle.output.find(i=>i.type==='chunk').code
const css=bundle.output.find(i=>i.fileName.endsWith('.css')).source
const html=await readFile(root+'lab/index.html','utf8')
await writeFile(root+'Полигон.html',html.replace('</head>',()=>'<style>'+css+'</style></head>')
  .replace('<script type="module" src="./main.js"></script>',()=>'<script>'+js.replaceAll('</script','<\\/script')+'</script>'))
