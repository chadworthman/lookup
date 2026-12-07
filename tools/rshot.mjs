// real-time screenshot: node rshot.mjs <url> <out.png> <waitMs>
const [url,out,wait]=process.argv.slice(2);
const t=await (await fetch("http://127.0.0.1:9333/json/new?"+encodeURIComponent(url),{method:"PUT"})).json();
const ws=new WebSocket(t.webSocketDebuggerUrl);let id=0;const pend={};
const send=(m,p={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method:m,params:p}))});
ws.onmessage=e=>{const d=JSON.parse(e.data);if(d.id&&pend[d.id])pend[d.id](d.result)};
await new Promise(r=>ws.onopen=r);await new Promise(r=>setTimeout(r,+wait||3000));
const r=await send("Page.captureScreenshot",{format:"png"});(await import("fs")).writeFileSync(out,Buffer.from(r.data,"base64"));process.exit(0);
