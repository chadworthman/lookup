const t=await (await fetch("http://127.0.0.1:9333/json/new?"+encodeURIComponent(process.argv[2]),{method:"PUT"})).json();
const ws=new WebSocket(t.webSocketDebuggerUrl);let id=0;const pend={};
const send=(m,p={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method:m,params:p}))});
ws.onmessage=e=>{const d=JSON.parse(e.data);if(d.id&&pend[d.id])pend[d.id](d.result)};
await new Promise(r=>ws.onopen=r);await new Promise(r=>setTimeout(r,+process.argv[4]||3500));
const r=await send("Runtime.evaluate",{expression:process.argv[3],returnByValue:true});console.log(JSON.stringify(r.result.value??r));process.exit(0);
