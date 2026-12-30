import {build} from 'esbuild';import fs from 'fs';import zlib from 'zlib';import path from 'path';
const r=await build({entryPoints:['site/main.js'],bundle:true,minify:true,format:'iife',target:'es2022',write:false,legalComments:'eof',plugins:[{name:'t',setup(b){b.onResolve({filter:/^\.\/transport\.js$/},()=>({path:path.resolve('web/transport.js')}))}}]});
const F={};for(const f of fs.readdirSync('site/models')){const b=fs.readFileSync('site/models/'+f);if(f.endsWith('.png'))F[f]=b.toString('base64');else F[f.replace('.json','')]=zlib.gzipSync(Buffer.from(JSON.parse(b)[0].glb,'base64'),{level:9}).toString('base64')}
let h=fs.readFileSync('site/index.html','utf8');const i=h.indexOf('<script type="importmap">'),j=h.indexOf('</body>');
h=h.slice(0,i)+'<script>window.__files='+JSON.stringify(F)+'</script>\n<script>'+r.outputFiles[0].text.replace(/<\/script/gi,'<\\/script')+'</script>\n'+h.slice(j);
h=h.replace(/\n<meta name="claude:search"[^\n]*/,'\n<meta name="description" content="Game đối kháng 3D chơi trên trình duyệt, mười hai tướng, biến hình, chơi online bằng mã phòng.">');
if(!/charset/.test(h.slice(0,200)))throw 1;fs.writeFileSync('../index.html',h);console.log((h.length/1048576).toFixed(2),'MB');
